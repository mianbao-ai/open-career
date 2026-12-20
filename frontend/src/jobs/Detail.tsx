import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Bookmark, ExternalLink, X } from 'lucide-react'
import { request, type Catalog, type Position, type Props } from './client'

type DetailProps = Pick<Props, 'onChoose' | 'mode'> & {
  children?: ReactNode
  id: string
  mobile: boolean
  close: () => void
  skills: string[]
  catalog?: Catalog
  changed: (remove: boolean) => void
}

export default function Detail({
  children,
  id,
  mobile,
  close,
  skills,
  onChoose,
  catalog,
  changed,
  mode,
}: DetailProps) {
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
          {children}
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
