import { useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react'
import { FileSpreadsheet, RefreshCw, X } from 'lucide-react'
import { request, type Catalog, type Position } from './client'

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="jr-row">
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          <X size={16} />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function ImportForm({ done }: { done: (pos?: Position, received?: number) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (data.has('file')) {
        const res = await request<{ received: number }>('file', data)
        done(undefined, res.received)
      } else {
        done(await request<Position>('import', Object.fromEntries(data)))
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <form className="jr-form" onSubmit={submit}>
        <label>
          企业名称
          <input required name="company" placeholder="企业或团队" maxLength={150} />
        </label>
        <label>
          岗位名称
          <input required name="title" placeholder="如 前端工程师" maxLength={240} />
        </label>
        <label>
          工作地点
          <input name="city" placeholder="选填" />
        </label>
        <label>
          招聘类型
          <select name="kind">
            {['社招', '校招', '实习'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="jr-wide">
          岗位描述（JD）
          <textarea
            required
            rows={7}
            maxLength={30000}
            name="description"
            placeholder="粘贴职责、任职要求和加分项"
          />
        </label>
        <label className="jr-wide">
          岗位原文链接
          <input type="url" name="url" placeholder="选填 · https://" />
        </label>
        <button className="jr-primary jr-wide" disabled={busy}>
          保存岗位
        </button>
      </form>
      <details>
        <summary>
          <FileSpreadsheet size={16} /> 从 CSV 或 XLSX 批量导入
        </summary>
        <p>首行使用模板中的列名。每行需填企业、岗位和描述或链接。相同链接会更新已有的手动记录。</p>
        <a
          download="岗位模板.csv"
          href={
            'data:text/csv;charset=utf-8,' +
            encodeURIComponent(
              '\uFEFF企业名称,招聘岗位,描述,岗位链接,工作地区,类型,薪资,学历,截止日期,行业\r\n',
            )
          }
        >
          下载 CSV 模板
        </a>
        <form className="jr-row" onSubmit={submit}>
          <input type="file" name="file" required accept=".csv,.xlsx" />
          <button disabled={busy}>导入表格</button>
        </form>
      </details>
      {error && <p role="alert">{error}</p>}
    </>
  )
}

export function Sources({ info, changed }: { info: Catalog; changed: () => void }) {
  const [full, setFull] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function sync(source: string) {
    setError('')
    setBusy(true)
    try {
      await request('sync?' + new URLSearchParams({ source, full: String(full) }), {})
      changed()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p>
        按需获取公开岗位，数据保存在本机。国内企业索引首次下载可能超过 150 MB。原文和在招状态以招聘方为准。
      </p>
      <div className="jr-row">
        <label>
          <input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} />{' '}
          电信与高校读取历史列表
        </label>
        <button className="jr-primary" disabled={busy || info.busy} onClick={() => sync('')}>
          <RefreshCw size={15} /> 更新全部
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {Object.entries(info.sources).map(([key, name]) => {
        const log = info.logs.find((x) => x.source === key)
        const active = info.running === key
        return (
          <div className="jr-row jr-source" key={key}>
            <div>
              <strong>{name}</strong>
              <small>
                {active
                  ? '正在获取…'
                  : !log
                    ? '尚未获取'
                    : log.finished.slice(0, 16).replace('T', ' ') +
                      (log.error ? ' · 保留上次数据' : ' · 读取 ' + log.received.toLocaleString() + ' 条')}
              </small>
              {!active && log?.error && <small role="alert">{log.error}</small>}
            </div>
            <button disabled={busy || info.busy} onClick={() => sync(key)}>
              更新
            </button>
          </div>
        )
      })}
    </>
  )
}
