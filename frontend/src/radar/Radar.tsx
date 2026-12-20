import { useEffect, useRef, useState } from 'react'
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Inbox,
  MailOpen,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import { api, type Snapshot } from '../client'
import type { Job } from '../shared'
import Detail from '../jobs/Detail'
import { request, type Catalog } from '../jobs/client'
import { Subscribe, Subscriptions } from './Subscriptions'
import { subscriptions, type InboxPage, type RadarRule } from './types'
import './radar.css'

type Props = { active: Snapshot | null; selected: number; onChoose: (job: Job) => void }
const views = { all: '全部机会', unread: '未读', dismissed: '已忽略' }
type Filters = { view: keyof typeof views; page: number; match: boolean }
const limit = 20

export default function RadarPage({ active, selected, onChoose }: Props) {
  const [rules, setRules] = useState<RadarRule[]>()
  const [catalog, setCatalog] = useState<Catalog>()
  const [modal, setModal] = useState<'new' | 'list' | null>(null)
  const [version, refresh] = useState(0)
  const [inboxKey, resetInbox] = useState(0)
  const [error, setError] = useState('')
  const rule = rules?.find((item) => item.id === selected)
  const reload = () => refresh((v) => v + 1)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer = 0
    async function check() {
      let delay = 30000
      try {
        const [data, info] = await Promise.all([
          api<RadarRule[]>(subscriptions, undefined, 'GET', signal),
          request<Catalog>('sources', undefined, 'GET', signal),
        ])
        if (signal.aborted) return
        setCatalog(info)
        setRules(data)
        setError('')
        if (data.some((r) => r.pending)) delay = 1000
      } catch (e) {
        if (!signal.aborted) setError((e as Error).message)
      }
      if (!signal.aborted) timer = window.setTimeout(check, delay)
    }
    check()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [version])

  function saved(created = false) {
    if (created) {
      location.hash = 'radar'
      history.replaceState({ ...history.state, radar: null }, '')
      resetInbox((v) => v + 1)
    }
    reload()
  }
  const form = { sources: catalog?.sources ?? {}, active, saved }
  const pending = rules?.some((r) => r.pending)
  const failed = rules?.filter((r) => r.error && !r.pending).length
  return (
    <div className="jr radar-page">
      <div className="jr-row jr-heading">
        <h1>岗位雷达</h1>
        {!!rules?.length && (
          <div className="jr-actions">
            <button onClick={() => setModal('list')}>
              <SlidersHorizontal size={16} />
              管理订阅
            </button>
            <button className="jr-primary" onClick={() => setModal('new')}>
              <Plus size={16} />
              新建订阅
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={reload}>重试</button>
        </p>
      )}
      {!rules && !error && <p>正在加载机会…</p>}
      {rules?.length === 0 && (
        <section className="radar-setup">
          <h2>你在找什么样的工作？</h2>
          <Subscribe {...form} />
        </section>
      )}
      {!!rules?.length && catalog && (
        <>
          <div className="jr-row radar-scope">
            <select
              aria-label="筛选订阅"
              value={rule?.id ?? 0}
              onChange={(e) => {
                location.hash = e.target.value === '0' ? 'radar' : `radar/${e.target.value}`
              }}
            >
              <option value={0}>全部订阅 ({rules.length})</option>
              {rules.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {!item.enabled ? ' · 已暂停' : ''}
                </option>
              ))}
            </select>
            <small aria-live="polite">
              {pending
                ? '扫描中…'
                : failed
                  ? `${failed} 个订阅更新失败，已保留上次结果`
                  : rules.every((r) => !r.enabled)
                    ? '全部订阅已暂停'
                    : ''}
            </small>
          </div>
          <Opportunities
            key={`${rule?.id || 0}:${inboxKey}`}
            active={active}
            catalog={catalog}
            rules={rules}
            rule={rule}
            reload={reload}
            onChoose={onChoose}
          />
          {modal && (
            <Subscriptions {...form} rules={rules} startNew={modal === 'new'} close={() => setModal(null)} />
          )}
        </>
      )}
    </div>
  )
}

function Opportunities({
  active,
  catalog,
  rules,
  rule,
  reload,
  onChoose,
}: Omit<Props, 'selected'> & {
  catalog: Catalog
  rules: RadarRule[]
  rule?: RadarRule
  reload: () => void
}) {
  const previous = history.state?.radar?.scope === (rule?.id ?? 0) ? history.state.radar : null
  const [filters, setFilters] = useState<Filters>(previous?.filters ?? { view: 'all', page: 1, match: true })
  const [selected, select] = useState<string>(previous?.selected ?? '')
  const [mobile, open] = useState<boolean>(previous?.mobile ?? false)
  const [results, setResults] = useState<InboxPage>()
  const [version, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const scope = rule ? [rule] : rules
  const revision = JSON.stringify(scope.map((r) => [r.id, r.batch, r.name, r.unread, r.last_run]))
  const { view, page, match } = filters
  const dismissed = view === 'dismissed'
  const resume = match ? (active?.text.slice(0, 100000) ?? '') : ''
  const row = results?.items.find((item) => item.id === selected) ?? results?.items[0]
  const projects = active?.projects?.filter((p) => p.skills.some((s) => row?.matched.includes(s))) ?? []

  function change(patch: Partial<Filters>) {
    const next = { ...filters, page: 1, ...patch }
    if (next.view === view && next.page === page && next.match === match) return
    setResults(undefined)
    setError('')
    setFilters(next)
    select('')
    open(false)
    list.current?.scrollTo(0, 0)
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    api<InboxPage>(
      'radar/inbox',
      { radar_id: rule?.id, unread: view === 'unread', dismissed, page, limit, resume },
      'POST',
      signal,
    )
      .then((data) => {
        if (signal.aborted) return
        if (!data.items.length && page > 1)
          return change({ page: Math.max(1, Math.ceil(data.total / limit)) })
        setResults(data)
        setError('')
      })
      .catch((e) => {
        if (!signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [revision, version, rule?.id, view, dismissed, resume, page])

  async function feedback(action: 'read' | 'all' | 'dismiss' | 'restore') {
    if (busy || !row) return
    setBusy(true)
    setError('')
    try {
      if (action === 'all') {
        await api(subscriptions + '/read', Object.fromEntries(scope.map((r) => [r.id, r.batch])))
      } else {
        const suffix = action === 'read' ? '' : `?dismissed=${action === 'dismiss'}`
        await api(`${subscriptions}/opportunities/${row.id}${suffix}`, undefined, 'PATCH')
      }
      if (action === 'dismiss' || action === 'restore' || view === 'unread') {
        open(false)
        select('')
      }
      refresh((v) => v + 1)
      reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="jr-row radar-toolbar">
        <div className="radar-tabs" role="group" aria-label="机会视图">
          {(Object.keys(views) as (keyof typeof views)[]).map((key) => (
            <button key={key} aria-pressed={view === key} onClick={() => change({ view: key })}>
              {views[key]}
              {!dismissed && results && key !== 'dismissed' && (
                <span>{key === 'all' ? results.all : results.unread}</span>
              )}
            </button>
          ))}
        </div>
        <div className="jr-actions">
          {!dismissed && (
            <button className="jr-link" disabled={busy || !results?.unread} onClick={() => feedback('all')}>
              <CheckCheck size={16} />
              全部标为已读
            </button>
          )}
          {active?.text && (
            <select
              aria-label="结果排序"
              value={match ? 'match' : 'time'}
              onChange={(e) => change({ match: e.target.value === 'match' })}
            >
              <option value="match">简历匹配优先</option>
              <option value="time">最新发现优先</option>
            </select>
          )}
        </div>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh((v) => v + 1)}>重试</button>
        </p>
      )}
      {!results && !error && <p role="status">正在加载机会…</p>}
      {results &&
        (!row ? (
          <div className="jr-blank">
            <Inbox size={32} />
            <h2>
              {scope.some((r) => r.pending)
                ? '正在扫描…'
                : dismissed
                  ? '没有已忽略的岗位'
                  : view === 'unread'
                    ? '没有未读机会'
                    : '暂无匹配机会'}
            </h2>
            {view !== 'all' ? (
              <button className="jr-link" onClick={() => change({ view: 'all' })}>
                查看全部机会
              </button>
            ) : (
              !results.count && <a href="#search">前往岗位发现导入岗位</a>
            )}
          </div>
        ) : (
          <div className="jr-grid">
            <div className="jr-pane jr-list" ref={list}>
              {results.items.map((item) => (
                <button
                  className="jr-item"
                  key={item.id}
                  aria-pressed={row.id === item.id}
                  onClick={() => {
                    select(item.id)
                    open(true)
                  }}
                >
                  <span className="jr-row">
                    <strong>{item.title}</strong>
                    {!!item.unread && <span className="radar-unread">未读</span>}
                  </span>
                  <span>{[item.company, item.city, item.kind].filter(Boolean).join(' · ')}</span>
                  <span className="jr-tags">
                    {[item.saved ? '已收藏' : '', item.stage, item.salary].filter(Boolean).map((label, i) => (
                      <span key={i}>{label}</span>
                    ))}
                  </span>
                  {item.matched.length > 0 && (
                    <span className="jr-match">匹配技能 · {item.matched.slice(0, 4).join(' / ')}</span>
                  )}
                </button>
              ))}
              {results.total > limit && (
                <div className="jr-row jr-pages">
                  <button disabled={page === 1} onClick={() => change({ page: page - 1 })}>
                    <ChevronLeft size={15} />
                    上一页
                  </button>
                  {page} / {Math.ceil(results.total / limit)}
                  <button disabled={page * limit >= results.total} onClick={() => change({ page: page + 1 })}>
                    下一页
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
            <Detail
              key={row.id}
              id={row.id}
              mode="search"
              skills={results.skills}
              catalog={catalog}
              mobile={mobile}
              close={() => open(false)}
              changed={() => refresh((v) => v + 1)}
              onChoose={(job) => {
                history.replaceState(
                  { ...history.state, radar: { scope: rule?.id ?? 0, filters, selected: job.id, mobile } },
                  '',
                )
                onChoose(job)
              }}
            >
              <section className="radar-reason">
                <small>命中订阅 · {row.subscriptions}</small>
                {projects.slice(0, 3).map((project, i) => (
                  <div key={i}>
                    相关项目 · <strong>{project.name}</strong> ·{' '}
                    {project.skills.filter((s) => row.matched.includes(s)).join('、')}
                  </div>
                ))}
                <div className="jr-actions">
                  {!!row.unread && (
                    <button className="jr-link" disabled={busy} onClick={() => feedback('read')}>
                      <MailOpen size={15} />
                      标为已读
                    </button>
                  )}
                  <button
                    className="jr-link"
                    disabled={busy}
                    onClick={() => feedback(dismissed ? 'restore' : 'dismiss')}
                  >
                    {dismissed ? (
                      <>
                        <RotateCcw size={15} />
                        恢复到收件箱
                      </>
                    ) : (
                      <>
                        <EyeOff size={15} />
                        不感兴趣
                      </>
                    )}
                  </button>
                </div>
              </section>
            </Detail>
          </div>
        ))}
    </>
  )
}
