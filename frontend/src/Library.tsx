import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  Copy,
  FilePlus2,
  FileText,
  Mic,
  PencilLine,
  Trash2,
  Upload,
} from 'lucide-react'
import { api, type Draft, type Snapshot } from './client'
import type { Job } from './shared'

type Props = {
  job: Job | null
  active: Snapshot | null
  edit: (id: string) => void
  select: (id: string) => void
  interview: (id: string) => void
  back: () => void
  settings: () => void
}
type Mode = 'upload' | 'write' | 'copy'
export default function Library({ job, active, edit, select, interview, back, settings }: Props) {
  const [list, setList] = useState<Draft[]>([])
  const [mode, choose] = useState<Mode>(job && active ? 'copy' : 'upload')
  const [jd, setJD] = useState(job?.description || '')
  const [title, name] = useState('')
  const [text, type] = useState('')
  const [copy, setCopy] = useState(active?.id || '')
  const [err, fail] = useState('')
  const [busy, lock] = useState('')
  const [available, enable] = useState(false)
  const [ai, toggle] = useState(false)
  const [fields, fill] = useState<Record<string, string>>({})
  const [form, show] = useState(!!job)
  useEffect(() => {
    api<Draft[]>('workspace/drafts')
      .then((items) => {
        setList(items)
        if (!items.length) show(true)
      })
      .catch((e) => fail(e.message))
    api<{ base: string; model: string; consent: boolean }>('settings')
      .then((v) => {
        enable(!!(v.base && v.model && v.consent))
      })
      .catch((e) => fail(e.message))
  }, [])
  async function upload(file: File) {
    lock('正在提取文字…')
    fail('')
    const data = new FormData()
    data.append('file', file)
    try {
      type((await api<{ text: string }>('workspace/extract', data)).text)
      if (!job && !title) name(file.name.replace(/\.[^.]+$/, ''))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock('')
    }
  }
  async function create() {
    fail('')
    if (job && !jd.trim()) return fail('请补充岗位职责或任职要求。')
    if (mode === 'copy' && !copy) return fail('请先选择一份简历。')
    if (mode === 'upload' && !text.trim()) return fail('请上传简历或粘贴文字。')
    lock(ai && mode !== 'copy' ? '正在整理经历，请稍候…' : '正在创建…')
    try {
      const input =
        mode === 'write'
          ? Object.entries(fields)
              .filter(([, v]) => v.trim())
              .map(([k, v]) => k + '：' + v)
              .join('\n')
          : mode === 'upload'
            ? text
            : ''
      const result = await api<{ id: string }>('workspace/drafts', {
        job_id: job?.id || '',
        jd,
        copy_id: mode === 'copy' ? copy : '',
        text: input,
        title,
        ai: mode !== 'copy' && ai,
      })
      edit(result.id)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock('')
    }
  }
  async function remove(row: Draft) {
    if (!confirm('删除「' + row.title + '」和这份简历的对话？已完成的面试记录将保留。')) return
    try {
      await api('workspace/drafts/' + row.id, undefined, 'DELETE')
      setList(list.filter((r) => r.id !== row.id))
      if (active?.id === row.id) select('')
      if (copy === row.id) setCopy('')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  const items = list.map((r) => (
    <div className={'oc-draft ' + (active?.id === r.id ? 'oc-current' : '')} key={r.id}>
      <FileText size={22} />
      <div className="oc-grow">
        <strong>{r.title}</strong>
        <p>
          {r.role || '通用简历'} · 第 {r.version} 版 · {new Date(r.updated).toLocaleDateString()}
        </p>
      </div>
      <button className="oc-btn" onClick={() => select(r.id)}>
        {active?.id === r.id ? (
          <>
            <Check size={15} />
            匹配中
          </>
        ) : (
          '用于岗位匹配'
        )}
      </button>
      <button className="oc-btn" onClick={() => edit(r.id)}>
        <PencilLine size={15} />
        编辑
      </button>
      {r.canInterview && (
        <button className="oc-btn" onClick={() => interview(r.id)}>
          <Mic size={15} />
          面试
        </button>
      )}
      <button className="oc-btn" onClick={() => remove(r)} aria-label="删除简历">
        <Trash2 size={15} />
      </button>
    </div>
  ))
  return (
    <section className="oc-wrap">
      {job && (
        <button className="oc-link" onClick={back}>
          <ChevronLeft size={16} />
          返回岗位
        </button>
      )}
      <div className="oc-heading">
        <h1>{job ? '定制岗位简历' : '我的简历'}</h1>
        {!job && (
          <button className="oc-primary" onClick={() => show(!form)}>
            <FilePlus2 size={16} />
            {form ? '收起' : '新建简历'}
          </button>
        )}
      </div>
      {!job && <p>选一份简历用于岗位匹配。在岗位详情中可以为不同职位创建独立副本。</p>}
      {err && (
        <div role="alert" className="oc-error">
          {err}
        </div>
      )}
      {form && (
        <div className="oc-layout">
          {job && (
            <aside className="oc-box">
              <BriefcaseBusiness color="var(--accent)" />
              <h2>{job.title}</h2>
              <p>{[job.company, job.city, job.kind].filter(Boolean).join(' · ')}</p>
              <label className="oc-control">
                岗位描述 JD
                <textarea
                  rows={14}
                  value={jd}
                  onChange={(e) => setJD(e.target.value)}
                  placeholder="粘贴岗位职责与要求"
                />
              </label>
              <small>此处修改只用于本次定制。简历和面试会沿用这份 JD。</small>
            </aside>
          )}
          <article className="oc-box oc-grow">
            <h2>{job ? '为这个岗位准备一份简历' : '新建简历'}</h2>
            <div className="oc-row">
              {(
                [
                  ['upload', '上传简历', Upload],
                  ['write', '从零开始', PencilLine],
                  ['copy', '使用已有简历', Copy],
                ] as const
              ).map(
                ([key, label, Icon]) =>
                  (key !== 'copy' || list.length > 0) && (
                    <button
                      key={key}
                      className={key === mode ? 'oc-primary' : 'oc-btn'}
                      onClick={() => {
                        choose(key)
                        fail('')
                      }}
                    >
                      <Icon size={16} />
                      {label}
                    </button>
                  ),
              )}
            </div>
            <label className="oc-control">
              简历名称
              <input
                value={title}
                maxLength={150}
                onChange={(e) => name(e.target.value)}
                placeholder={job ? job.company + ' · ' + job.title : '可选，默认按姓名命名'}
              />
            </label>
            {mode === 'copy' ? (
              <>
                <label className="oc-control">
                  选择原简历
                  <select value={copy} onChange={(e) => setCopy(e.target.value)}>
                    <option value="">请选择</option>
                    {list.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </label>
                <p>将创建独立副本。进入编辑器后可让助手诊断差距，逐项审阅修改建议。</p>
              </>
            ) : mode === 'upload' ? (
              <>
                <label className="oc-file">
                  <Upload size={18} />
                  选择 PDF、DOCX 或 TXT（最多 10 MB）
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md"
                    onChange={(e) => {
                      if (e.target.files?.[0]) upload(e.target.files[0])
                      e.target.value = ''
                    }}
                  />
                </label>
                <label className="oc-control">
                  核对提取结果或直接粘贴
                  <textarea
                    rows={8}
                    value={text}
                    onChange={(e) => type(e.target.value)}
                    placeholder="在这里粘贴已有的简历内容…"
                  />
                </label>
              </>
            ) : (
              <div>
                {['姓名', '教育经历', '工作经历', '项目经历', '技能'].map((k) => (
                  <label className="oc-control" key={k}>
                    {k}
                    <textarea
                      rows={k === '姓名' ? 1 : 2}
                      placeholder={
                        k === '项目经历'
                          ? '你解决了什么问题？用了什么方法？结果如何？'
                          : '可稍后在编辑器中补充'
                      }
                      value={fields[k] || ''}
                      onChange={(e) => fill({ ...fields, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            )}
            {mode !== 'copy' && (
              <div className="oc-row">
                {available ? (
                  <label>
                    <input type="checkbox" checked={ai} onChange={(e) => toggle(e.target.checked)} /> 用 AI 按
                    {job ? '岗位要求和' : ''}已有材料生成简历初稿
                  </label>
                ) : (
                  <small>
                    默认在本机整理文字，可先
                    <button className="oc-link" onClick={settings}>
                      配置 AI
                    </button>
                    使用生成和对话功能。
                  </small>
                )}
              </div>
            )}
            <button className="oc-primary" disabled={!!busy} onClick={create}>
              {busy || '进入简历编辑器'}
              <ArrowRight size={16} />
            </button>
          </article>
        </div>
      )}
      {!job && items.length > 0 && <div className="oc-box">{items}</div>}
    </section>
  )
}
