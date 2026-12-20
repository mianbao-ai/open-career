import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Compass, FileUp, MessagesSquare, Sparkles } from 'lucide-react'
import { api } from '../client'
import ModelField from '../ModelField'
import { modelReady, tourKey, type Settings, type Setup } from './setup'
import ImportProgress, { findSections, type Progress } from './ImportProgress'
import './onboarding.css'

type Props = {
  setup: Setup
  refresh: () => Promise<void>
  edit: (id: string) => void
  skip: () => void
}

const trim = (v: string | boolean | undefined) =>
  String(v || '')
    .trim()
    .replace(/\/+$/, '')

export default function Start({ setup, refresh, edit, skip }: Props) {
  const [saved, keep] = useState<Settings>({})
  const [base, setBase] = useState('')
  const [key, setKey] = useState('')
  const [model, setModel] = useState('')
  const [consent, agree] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, lock] = useState('')
  const [progress, track] = useState<Progress | null>(null)
  const [err, fail] = useState('')

  useEffect(() => {
    api<Settings>('settings')
      .then((data) => {
        keep(data)
        setBase(String(data.base || ''))
        setModel(String(data.model || ''))
        agree(!!data.consent)
      })
      .catch((e) => fail(e.message))
  }, [])

  const savedKey = !!saved.key_set && trim(base) === trim(saved.base)
  const connected = setup.model && !editing

  async function connect() {
    fail('')
    if (!trim(base) || !model.trim()) return fail('请填写服务地址并选择模型。')
    if (!consent) return fail('请先勾选数据使用说明。')
    lock('正在测试连接…')
    try {
      await api('settings/test', {
        base: trim(base),
        key: key.trim(),
        model: model.trim(),
        use_saved_key: savedKey,
      })
      lock('正在保存…')
      const body: Settings = {}
      for (const [k, v] of Object.entries(saved)) if (!k.endsWith('_set') && !k.endsWith('_ready')) body[k] = v
      const next = await api<Settings>(
        'settings',
        {
          ...body,
          base: trim(base),
          key: key.trim(),
          model: model.trim(),
          consent: true,
          clear: [],
        },
        'PUT',
      )
      keep(next)
      setKey('')
      setEditing(false)
      if (!modelReady(next)) throw new Error('保存后仍未启用，请到模型设置页检查。')
      await refresh()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock('')
    }
  }

  async function create(text: string, ai: boolean, title = '') {
    const result = await api<{ id: string }>('workspace/drafts', {
      job_id: '',
      jd: '',
      copy_id: '',
      text,
      title,
      ai,
    })
    localStorage.setItem(tourKey, 'pending')
    await refresh()
    edit(result.id)
  }

  async function upload(file: File) {
    fail('')
    lock('正在读取简历…')
    track({ stage: 0, startedAt: Date.now() })
    try {
      const data = new FormData()
      data.append('file', file)
      const { text } = await api<{ text: string }>('workspace/extract', data)
      if (!text.trim()) throw new Error('没有从文件里读到文字，可以换一个文件，或者选择和 AI 一起写。')
      const title = file.name.replace(/\.[^.]+$/, '')
      const found = { chars: text.trim().length, sections: findSections(text) }
      lock('AI 正在整理你的经历…')
      track({ stage: 1, ...found, startedAt: Date.now() })
      try {
        await create(text, true, title)
      } catch {
        lock('正在创建…')
        track({ stage: 1, ...found, fallback: true, startedAt: Date.now() })
        await create(text, false, title)
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock('')
      track(null)
    }
  }

  async function write() {
    fail('')
    lock('正在打开编辑器…')
    try {
      await create('', false)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock('')
    }
  }

  return (
    <section className="oc-wrap oc-start">
      <span className="oc-start-kicker">
        <Sparkles size={15} /> 欢迎使用 Open Career
      </span>
      <h1>两步开始你的求职准备</h1>
      <p>先连接一个 AI 模型，再准备一份简历。之后岗位匹配、简历修改和模拟面试都会围绕这份简历展开。</p>
      {err && (
        <div role="alert" className="oc-error">
          {err}
        </div>
      )}

      <ol className="oc-steps">
        <li className="oc-box oc-step" data-state={connected ? 'done' : 'active'}>
          <div className="oc-step-head">
            <span className="oc-step-no">{connected ? <CheckCircle2 size={18} /> : 1}</span>
            <div className="oc-grow">
              <h2>连接对话模型</h2>
              {connected ? (
                <small>
                  已连接 · {String(saved.model || model)}
                  <button className="oc-link" onClick={() => setEditing(true)}>
                    修改
                  </button>
                </small>
              ) : (
                <small>支持任意 OpenAI 兼容接口，例如 OpenAI、DeepSeek、通义千问，或本机的 Ollama。</small>
              )}
            </div>
          </div>
          {!connected && (
            <div className="oc-step-body">
              <label className="oc-control">
                服务地址
                <input
                  autoComplete="off"
                  value={base}
                  placeholder="https://api.openai.com/v1"
                  onChange={(e) => {
                    setBase(e.target.value)
                    fail('')
                  }}
                />
              </label>
              <label className="oc-control">
                API Key
                <input
                  type="password"
                  autoComplete="off"
                  value={key}
                  placeholder={savedKey ? '已保存，留空沿用' : '本机模型无需鉴权时可留空'}
                  onChange={(e) => setKey(e.target.value)}
                />
              </label>
              <ModelField
                service="chat"
                base={trim(base)}
                apiKey={key.trim()}
                useSavedKey={savedKey && !key.trim()}
                value={model}
                placeholder="例如 gpt-4o-mini"
                onChange={setModel}
              />
              <label className="oc-consent-line">
                <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} />
                <span>
                  密钥和求职记录只保存在本机。启用后，对话服务会收到你的简历、JD 和对话内容。我同意并启用 AI。
                </span>
              </label>
              <div className="oc-row">
                <button className="oc-primary" disabled={!!busy} onClick={connect}>
                  {busy && !setup.model ? busy : '测试并保存'}
                  <ArrowRight size={16} />
                </button>
                {editing && (
                  <button className="oc-btn" onClick={() => setEditing(false)}>
                    取消
                  </button>
                )}
              </div>
              <small>语音识别和语音合成等你第一次做模拟面试时再配置。</small>
            </div>
          )}
        </li>

        <li className="oc-box oc-step" data-state={connected ? 'active' : 'locked'}>
          <div className="oc-step-head">
            <span className="oc-step-no">2</span>
            <div className="oc-grow">
              <h2>准备第一份简历</h2>
              <small>{connected ? '选一种方式开始，完成后会直接进入简历编辑器。' : '连接模型后就能继续。'}</small>
            </div>
          </div>
          {connected && (
            <div className="oc-choices">
              <label className="oc-choice" aria-disabled={!!busy}>
                <FileUp size={22} />
                <strong>上传已有简历</strong>
                <span>PDF、DOCX 或 TXT，AI 会帮你整理成结构化简历。</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  disabled={!!busy}
                  onChange={(e) => {
                    if (e.target.files?.[0]) void upload(e.target.files[0])
                    e.target.value = ''
                  }}
                />
              </label>
              <button className="oc-choice" disabled={!!busy} onClick={write}>
                <MessagesSquare size={22} />
                <strong>和 AI 一起写</strong>
                <span>还没有简历？AI 顾问会先问清你的目标，再一步步帮你写出来。</span>
              </button>
            </div>
          )}
          {connected && progress && <ImportProgress progress={progress} />}
          {connected && busy && !progress && (
            <p role="status" className="oc-start-status">
              {busy}
            </p>
          )}
        </li>
      </ol>

      <div className="oc-start-skip">
        <button className="oc-link" onClick={skip}>
          <Compass size={14} />
          先看看岗位，稍后再设置
        </button>
      </div>
    </section>
  )
}
