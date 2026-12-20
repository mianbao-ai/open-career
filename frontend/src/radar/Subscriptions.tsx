import { useState, type FormEvent } from 'react'
import { Pause, Pencil, Play, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { api, type Snapshot } from '../client'
import { Modal } from '../jobs/Tools'
import { subscriptions, type RadarRule } from './types'

type FormProps = {
  rule?: RadarRule
  sources: Record<string, string>
  saved: (created?: boolean) => void
  active: Snapshot | null
}

export function Subscribe({ rule, sources, saved, active }: FormProps) {
  const [q, setQuery] = useState(rule?.q || '')
  const [source, setSource] = useState(rule?.source || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const skills = [...new Set(active?.projects?.flatMap((item) => item.skills) || [])].slice(0, 5)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name =
      String(data.get('name')).trim() ||
      [data.get('city'), q.trim(), data.get('kind'), sources[source]].filter(Boolean).join(' · ').slice(0, 60)
    if (!name) return setError('请填写求职方向、城市、招聘类型或选择公开来源')
    setBusy(true)
    setError('')
    try {
      await api(
        rule ? `${subscriptions}/${rule.id}` : subscriptions,
        { ...Object.fromEntries(data), name, hours: Number(data.get('hours')) },
        rule ? 'PUT' : 'POST',
      )
      saved(!rule)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="jr-form radar-form" onSubmit={submit}>
      <label className="jr-wide">
        求职方向
        <input
          name="q"
          maxLength={160}
          value={q}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="如 Python 后端，空格分隔的词需全部匹配"
        />
      </label>
      {!rule && skills.length > 0 && (
        <div className="jr-wide jr-actions radar-suggestions">
          项目技能
          {skills.map((skill) => (
            <button
              type="button"
              key={skill}
              aria-pressed={q.split(/\s+/).includes(skill)}
              onClick={() => {
                const values = new Set(q.split(/\s+/).filter(Boolean))
                if (!values.delete(skill)) values.add(skill)
                setQuery([...values].join(' '))
              }}
            >
              {skill}
            </button>
          ))}
        </div>
      )}
      <label>
        工作城市
        <input name="city" maxLength={60} defaultValue={rule?.city} placeholder="不限城市" />
      </label>
      <label>
        招聘类型
        <select name="kind" defaultValue={rule?.kind}>
          <option value="">全部类型</option>
          {['校招', '实习', '社招'].map((kind) => (
            <option key={kind}>{kind}</option>
          ))}
        </select>
      </label>
      <details className="jr-wide" open={!!rule}>
        <summary>高级设置</summary>
        <div className="jr-form">
          <label className="jr-wide">
            订阅名称
            <input name="name" maxLength={60} defaultValue={rule?.name} placeholder="根据求职方向自动命名" />
          </label>
          <label>
            扫描来源
            <select name="source" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">本地岗位库</option>
              <optgroup label="联网更新公开来源">
                {Object.entries(sources).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label>
            扫描频率
            <select name="hours" defaultValue={rule?.hours ?? 24}>
              {[1, 6, 12, 24].map((hours) => (
                <option key={hours} value={hours}>
                  每 {hours} 小时
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
      <div className="jr-wide jr-row radar-submit">
        <small>
          {source ? '联网更新所选来源' : '仅扫描本地岗位库'}
          {source === 'cn_index' && ' · 首次下载可能超过 150 MB'}
          {rule && ' · 修改筛选条件会重建匹配记录'}
        </small>
        <button className="jr-primary" disabled={busy}>
          {rule ? '保存修改' : '订阅并扫描'}
        </button>
      </div>
      {error && (
        <div className="jr-wide" role="alert">
          {error}
        </div>
      )}
    </form>
  )
}

function time(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function Subscriptions({
  rules,
  close,
  startNew,
  ...props
}: FormProps & {
  rules: RadarRule[]
  close: () => void
  startNew: boolean
}) {
  const [view, setView] = useState<'list' | 'new' | 'edit' | 'delete'>(startNew ? 'new' : 'list')
  const [id, select] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const current = rules.find((rule) => rule.id === id)
  const title = { list: '管理订阅', new: '新建订阅', edit: '编辑订阅', delete: '删除订阅' }[view]
  async function action(rule: RadarRule, suffix: string, method = 'POST') {
    setError('')
    setBusy(true)
    try {
      await api(`${subscriptions}/${rule.id}${suffix}`, undefined, method)
      props.saved()
      setView('list')
      if (method === 'DELETE' && rules.length === 1) close()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={title} close={close}>
      {view === 'list' ? (
        <>
          {rules.map((rule) => (
            <section key={rule.id} className="radar-rule">
              <div>
                <strong>{rule.name}</strong>
                <small>
                  {[
                    rule.q,
                    rule.city,
                    rule.kind,
                    rule.source ? props.sources[rule.source] || rule.source : '本地岗位库',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                <small>
                  每 {rule.hours} 小时 ·{' '}
                  {rule.pending ? '扫描中…' : !rule.enabled ? '已暂停' : `下次 ${time(rule.next_run)}`}
                </small>
                {rule.last_run && (
                  <small>
                    上次 {time(rule.last_run)} · {rule.error ? '扫描失败' : `新增 ${rule.last_new} 个`}
                  </small>
                )}
                {rule.error && <small role="alert">{rule.error}。已保留上次结果。</small>}
              </div>
              <div className="jr-actions">
                <button
                  title="立即扫描"
                  aria-label="立即扫描"
                  disabled={busy || !!rule.pending}
                  onClick={() => action(rule, '/scan')}
                >
                  <RefreshCw size={16} />
                </button>
                <button
                  disabled={busy}
                  title={rule.enabled ? '暂停' : '启用'}
                  aria-label={rule.enabled ? '暂停' : '启用'}
                  onClick={() => action(rule, `?enabled=${!rule.enabled}`, 'PATCH')}
                >
                  {rule.enabled ? <Pause size={16} /> : <Play size={16} />}
                </button>
                <button
                  title="编辑订阅"
                  aria-label="编辑订阅"
                  disabled={busy}
                  onClick={() => {
                    select(rule.id)
                    setView('edit')
                  }}
                >
                  <Pencil size={16} />
                </button>
                <button
                  title="删除订阅"
                  aria-label="删除订阅"
                  disabled={busy}
                  onClick={() => {
                    select(rule.id)
                    setView('delete')
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </section>
          ))}
          <div className="jr-row radar-submit">
            <small>定时扫描需要本地服务运行</small>
            <button className="jr-primary" onClick={() => setView('new')}>
              <Plus size={16} />
              新建订阅
            </button>
          </div>
        </>
      ) : view === 'delete' && current ? (
        <>
          <p>删除「{current.name}」和匹配记录？岗位、收藏和投递记录会保留。</p>
          <div className="jr-actions">
            <button onClick={() => setView('list')}>取消</button>
            <button disabled={busy} className="jr-primary" onClick={() => action(current, '', 'DELETE')}>
              确认删除
            </button>
          </div>
        </>
      ) : view === 'new' || current ? (
        <Subscribe
          {...props}
          rule={view === 'edit' ? current : undefined}
          saved={(created) => {
            props.saved(created)
            close()
          }}
        />
      ) : (
        <p>订阅已删除</p>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
