import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bookmark,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  MapPin,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { request, type Catalog, type Position, type Props, type Results } from './client'
import { ImportForm, Modal, Sources } from './Tools'
import './jobs.css'

const empty = { q: '', city: '', kind: '', source: '', stage: '', body: false, dated: false, page: 1 }
const labels = { search: '岗位发现', saved: '我的收藏', applications: '投递管理' }
const pageSize = 20

// The browser back button should restore the exact search used for the draft.
// Keep only query options and the public listing ID, never the JD or resume.
type ReturnPoint = {
  mode: Props['mode']
  filters: typeof empty
  match: boolean
  selected: string
  mobile: boolean
}

export default function Jobs(props: Props) {
  return <Board key={props.mode} {...props} />
}

function Board({ mode, onChoose, resumeText }: Props) {
  const point: ReturnPoint | undefined = history.state?.jobs?.mode === mode ? history.state.jobs : undefined
  const [filters, setFilters] = useState(point?.filters ?? empty)
  const [modal, setModal] = useState<'import' | 'sources' | null>(null)
  const [catalog, setCatalog] = useState<Catalog>()
  const [results, setResults] = useState<Results>()
  const [match, setMatch] = useState(point?.match ?? false)
  const [selected, setSelected] = useState(point?.selected ?? '')
  const [mobile, setMobile] = useState(point?.mobile ?? false)
  const [version, refresh] = useState(0)
  const [syncId, watch] = useState(0)
  const [message, notify] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const previewId = selected || results?.items[0]?.id
  const resume = match ? resumeText.slice(0, 100000) : ''
  const pages = Math.ceil((results?.total || 0) / pageSize)
  function change(patch: Partial<typeof filters>) {
    if (point) history.replaceState({ ...history.state, jobs: undefined }, '')
    setSelected('')
    setFilters((prev) => ({ ...prev, page: 1, ...patch }))
    list.current?.scrollTo(0, 0)
  }
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => notify(''), 4500)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    let timer = 0,
      active = true,
      last = ''
    async function check() {
      try {
        const data = await request<Catalog>('sources')
        if (!active) return
        setCatalog(data)
        if ((last && last !== data.running) || (!data.busy && syncId)) refresh((v) => v + 1)
        if (data.busy) {
          last = data.running || 'starting'
          timer = window.setTimeout(check, 2500)
        } else if (last || syncId) {
          notify('更新结束，可在数据源查看各渠道结果')
        }
      } catch (e) {
        if (active) setError((e as Error).message)
      }
    }
    check()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [syncId])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const timer = window.setTimeout(async () => {
      try {
        const data = await request<Results>(
          'search',
          { ...filters, resume, mode, limit: pageSize },
          'POST',
          controller.signal,
        )
        if (controller.signal.aborted) return
        setError('')
        setResults(data)
        if (!data.items.length && filters.page > 1)
          change({ page: Math.max(1, Math.ceil(data.total / pageSize)) })
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 220)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [mode, filters, version, resume])

  function imported(pos?: Position, count?: number) {
    setModal(null)
    change(empty)
    if (pos) {
      setMobile(true)
      setSelected(pos.id)
    } else notify('已导入 ' + count + ' 条岗位，可在岗位发现中筛选「手动导入」')
    refresh((v) => v + 1)
  }
  const filtering =
    filters.q.trim() ||
    filters.city.trim() ||
    filters.kind ||
    filters.stage ||
    filters.source ||
    filters.dated ||
    filters.body
  const prompt =
    mode === 'saved'
      ? '收藏感兴趣的岗位，就能在这里继续查看。'
      : mode === 'applications'
        ? '在岗位详情中加入投递，跟踪每个岗位的进展。'
        : '从公开渠道获取岗位，或直接粘贴一份 JD 开始定制简历。'
  const sourcesButton = (
    <button disabled={!catalog} onClick={() => setModal('sources')}>
      <Database size={16} />
      {catalog?.busy ? '更新中…' : '数据源'}
    </button>
  )
  const importButton = (
    <button className="jr-primary" onClick={() => setModal('import')}>
      <Plus size={16} />
      导入岗位
    </button>
  )
  return (
    <div className="jr">
      <div className="jr-row jr-heading">
        <h1>{labels[mode]}</h1>
        <div className="jr-actions">
          {sourcesButton}
          {importButton}
        </div>
      </div>
      <div className="jr-query">
        <label className="jr-key">
          <Search size={18} />
          <input
            type="search"
            aria-label="搜索岗位"
            value={filters.q}
            placeholder="搜索岗位、公司、JD 关键词"
            maxLength={160}
            onChange={(e) => change({ q: e.target.value })}
          />
        </label>
        <label>
          <MapPin size={16} />
          <input
            aria-label="城市"
            placeholder="城市"
            value={filters.city}
            maxLength={60}
            onChange={(e) => change({ city: e.target.value })}
          />
        </label>
        <select aria-label="招聘类型" value={filters.kind} onChange={(e) => change({ kind: e.target.value })}>
          <option value="">全部类型</option>
          {['校招', '实习', '社招'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select aria-label="来源" value={filters.source} onChange={(e) => change({ source: e.target.value })}>
          <option value="">全部来源</option>
          <option value="manual">手动导入</option>
          {Object.entries(catalog?.sources || {}).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="jr-row jr-filters">
        <div className="jr-actions">
          <strong aria-live="polite">
            {loading && !results ? '搜索中…' : (results?.total || 0).toLocaleString() + ' 个岗位'}
          </strong>
          {mode === 'applications' && (
            <select
              aria-label="筛选进度"
              value={filters.stage}
              onChange={(e) => change({ stage: e.target.value })}
            >
              <option value="">全部进度</option>
              {catalog?.stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
          <label>
            <input
              type="checkbox"
              checked={filters.body}
              onChange={(e) => change({ body: e.target.checked })}
            />{' '}
            有正文
          </label>
          <label>
            <input
              type="checkbox"
              checked={filters.dated}
              onChange={(e) => change({ dated: e.target.checked })}
            />{' '}
            有截止日期
          </label>
          <button className="jr-link" onClick={() => change(empty)}>
            清除筛选
          </button>
        </div>
        <select
          aria-label="结果排序"
          value={resume ? 'match' : 'time'}
          onChange={(e) => {
            setMatch(e.target.value === 'match')
            change({})
          }}
        >
          <option value="time">{mode === 'applications' ? '最近跟进' : '最新优先'}</option>
          <option value="match" disabled={!resumeText.trim()}>
            {resumeText.trim() ? '简历关键词匹配' : '添加简历后可匹配'}
          </option>
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <div role="status">{message}</div>}
      {resume && results && (
        <p>
          {results.skills.length
            ? '按简历与岗位重合的技能词数量排序，仅供检索参考。'
            : '当前简历未识别到技能词，已按时间排序。'}
        </p>
      )}
      {results &&
        (!results.items.length && !previewId ? (
          <div className="jr-blank">
            <BriefcaseBusiness size={36} strokeWidth={1.5} />
            <h2>{filtering ? '没有匹配的岗位' : '还没有岗位'}</h2>
            <p>{filtering ? '试试减少关键词或清除筛选。' : prompt}</p>
            {mode === 'search' && !results.count && (
              <div className="jr-actions">
                <button className="jr-primary" disabled={!catalog} onClick={() => setModal('sources')}>
                  <Database size={16} />
                  选择公开来源
                </button>
                <button onClick={() => setModal('import')}>
                  粘贴 JD
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="jr-grid">
            <div className="jr-pane jr-list" ref={list} aria-busy={loading}>
              {results.items.map((row) => (
                <button
                  key={row.id}
                  className="jr-item"
                  aria-pressed={row.id === previewId}
                  onClick={() => {
                    setSelected(row.id)
                    setMobile(true)
                  }}
                >
                  <span className="jr-row">
                    <strong>{row.title}</strong>
                    {!!row.saved && <Bookmark size={15} fill="currentColor" />}
                  </span>
                  <span>{[row.company, row.department].filter(Boolean).join(' · ')}</span>
                  <span className="jr-tags">
                    {[row.stage, row.kind, row.city, row.degree, row.salary].filter(Boolean).map((x, i) => (
                      <span key={i}>{x}</span>
                    ))}
                  </span>
                  {resume && !!row.matched.length && (
                    <span className="jr-match">
                      匹配 {row.matched.length} 项 · {row.matched.slice(0, 4).join(' / ')}
                    </span>
                  )}
                  {row.deadline && <small>{row.deadline} 截止</small>}
                </button>
              ))}
              {pages > 1 && (
                <div className="jr-row jr-pages">
                  <button disabled={filters.page === 1} onClick={() => change({ page: filters.page - 1 })}>
                    <ChevronLeft size={15} />
                    上一页
                  </button>
                  {filters.page} / {pages}
                  <button disabled={filters.page >= pages} onClick={() => change({ page: filters.page + 1 })}>
                    下一页
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
            {previewId && (
              <Detail
                key={previewId}
                id={previewId}
                mobile={mobile}
                close={() => setMobile(false)}
                skills={results.skills}
                onChoose={(job) => {
                  const jobs: ReturnPoint = { mode, filters, match, selected: job.id, mobile }
                  history.replaceState({ ...history.state, jobs }, '')
                  onChoose(job)
                }}
                catalog={catalog}
                changed={(remove) => {
                  refresh((v) => v + 1)
                  if (remove) {
                    setSelected('')
                    setMobile(false)
                  }
                }}
                mode={mode}
              />
            )}
          </div>
        ))}
      {modal && (
        <Modal title={modal === 'import' ? '导入岗位' : '更新数据源'} close={() => setModal(null)}>
          {modal === 'import' ? (
            <ImportForm done={imported} />
          ) : (
            catalog && <Sources info={catalog} changed={() => watch((x) => x + 1)} />
          )}
        </Modal>
      )}
    </div>
  )
}

type DetailProps = Pick<Props, 'onChoose' | 'mode'> & {
  id: string
  mobile: boolean
  close: () => void
  skills: string[]
  catalog?: Catalog
  changed: (remove: boolean) => void
}

function Detail({ id, mobile, close, skills, onChoose, catalog, changed, mode }: DetailProps) {
  const [job, setJob] = useState<Position>()
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    request<Position>(id)
      .then((j) => {
        if (active) {
          setJob(j)
          setNotes(j.notes)
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [id])
  async function update(patch?: object) {
    setBusy(true)
    setError('')
    try {
      const next = patch
        ? await request<Position>(id, patch, 'PATCH')
        : await request<Position>(id + '/read', {})
      setJob(next)
      changed((mode === 'saved' && !next.saved) || (mode === 'applications' && !next.stage))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const overlap = job?.keywords.split(' ').filter((t) => skills.includes(t)) || []
  const missing = job?.keywords.split(' ').filter((t) => t && !skills.includes(t)) || []
  const source = job?.source || ''
  const canRead = !job?.detailed && (source.startsWith('soe_') || ['campus', 'intern'].includes(source))
  return (
    <article className={'jr-pane jr-detail' + (mobile ? ' jr-open' : '')}>
      <button className="jr-back" onClick={close}>
        <X size={16} /> 返回列表
      </button>
      {error && <p role="alert">{error}</p>}
      {!job ? (
        !error && '加载中…'
      ) : (
        <>
          <div className="jr-row">
            <h2>{job.title}</h2>
            <button aria-pressed={!!job.saved} disabled={busy} onClick={() => update({ saved: !job.saved })}>
              <Bookmark size={16} fill={job.saved ? 'currentColor' : 'none'} />
              {job.saved ? '已收藏' : '收藏'}
            </button>
          </div>
          <p>
            {[job.company, job.department, job.city, job.kind, job.degree, job.salary]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="jr-actions">
            <button className="jr-primary" onClick={() => onChoose(job)}>
              定制简历
              <ArrowRight size={16} />
            </button>
            {job.url && (
              <a href={job.url} rel="noreferrer" target="_blank">
                岗位原文 <ExternalLink size={14} />
              </a>
            )}
            {!job.stage ? (
              <button disabled={busy} onClick={() => update({ stage: '待投递' })}>
                加入投递
              </button>
            ) : (
              <select
                value={job.stage}
                disabled={busy}
                aria-label="投递进度"
                onChange={(e) => update({ stage: e.target.value })}
              >
                {catalog?.stages.map((x) => (
                  <option key={x}>{x}</option>
                ))}
                <option value="">移出投递</option>
              </select>
            )}
          </div>
          {job.stage && (
            <div className="jr-tracking">
              <textarea
                aria-label="投递备注"
                rows={2}
                placeholder="记录投递渠道、笔试时间或下一步计划"
                value={notes}
                maxLength={5000}
                onChange={(e) => setNotes(e.target.value)}
              />
              <button disabled={busy || notes === job.notes} onClick={() => update({ notes })}>
                {notes === job.notes ? '备注已保存' : '保存备注'}
              </button>
            </div>
          )}
          {skills.length > 0 && (
            <p className="jr-match">
              {overlap.length ? '匹配技能 · ' + overlap.join('、') : '未检测到相同技能词'}
            </p>
          )}
          {skills.length > 0 && missing.length > 0 && (
            <small>岗位提到、简历未检出的技能词 · {missing.join('、')}</small>
          )}
          <hr />
          <div className="jr-row">
            <h3>岗位描述</h3>
            {canRead && (
              <button disabled={busy} onClick={() => update()}>
                {busy ? '处理中…' : '读取原文'}
              </button>
            )}
          </div>
          <small>
            {[
              catalog?.sources[source] || '手动导入',
              job.published ? job.published + ' 发布' : job.updated.slice(0, 10) + ' 更新',
              job.deadline && job.deadline + ' 截止',
              !job.active && '已不在来源列表',
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
          <div className="jr-body">
            {job.description || '暂无正文，请阅读原文并通过「导入岗位」补充 JD。'}
          </div>
        </>
      )}
    </article>
  )
}
