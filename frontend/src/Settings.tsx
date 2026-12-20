import { useEffect, useState } from 'react'
import { Compass, Save, ShieldCheck, Mic, AudioLines, MessagesSquare, Download, CheckCircle2 } from 'lucide-react'
import { api } from './client'
import ModelField from './ModelField'

type Values = Record<string, string | boolean>
type VoiceModel = {
  id: string
  kind: 'stt' | 'tts'
  name: string
  language: string
  size: number
  status: 'missing' | 'downloading' | 'ready' | 'error'
  progress: number
  error: string
}

function useVoiceModels() {
  const [models, setModels] = useState<VoiceModel[]>([])
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let stale = false
    let timer: number
    async function load() {
      try {
        const list = await api<VoiceModel[]>('voice/models')
        if (stale) return
        setModels(list)
        setError('')
        if (list.some((item) => item.status === 'downloading')) timer = window.setTimeout(load, 1000)
      } catch {
        if (!stale) setError('无法获取本机模型状态')
      }
    }
    void load()
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [revision])
  return { models, error, reload: () => refresh((v) => v + 1) }
}

function ModelDownload({ model, reload }: { model: VoiceModel; reload: () => void }) {
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  async function install() {
    setStarting(true)
    setError('')
    try {
      await api('voice/models/' + encodeURIComponent(model.id) + '/install', {})
      reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setStarting(false)
    }
  }
  const downloading = model.status === 'downloading'
  const ready = model.status === 'ready'
  const failure = error || (model.status === 'error' && model.error)
  return (
    <div className="oc-local-model">
      <strong>{model.name}</strong>
      <p>
        {model.language} · 约 {Math.round(model.size / 1e6)} MB
      </p>
      {ready ? (
        <strong role="status">
          <CheckCircle2 size={16} /> 已安装，可离线使用
        </strong>
      ) : downloading ? (
        <>
          <progress aria-label={model.name + ' 下载进度'} value={model.progress} max={100} />
          <small>
            {model.progress >= 100 ? '正在校验和安装…' : '正在下载 ' + Math.floor(model.progress) + '%'}
          </small>
        </>
      ) : (
        <>
          {failure && <p role="alert">{failure}</p>}
          <button className="oc-btn" disabled={starting} onClick={install}>
            <Download size={16} />
            {starting ? '正在连接…' : failure ? '重试下载' : '下载模型'}
          </button>
        </>
      )}
    </div>
  )
}
const normalized = (v: string | boolean) =>
  String(v || '')
    .trim()
    .replace(/\/+$/, '')
const services = [
  {
    p: '',
    icon: MessagesSquare,
    name: '对话模型',
    hint: '简历生成、修改建议与面试反馈',
    url: 'http://localhost:11434/v1',
    model: '模型名称',
  },
  {
    p: 'stt_',
    icon: Mic,
    name: '语音识别',
    hint: '将你的回答转成文字',
    url: 'http://localhost:8001/v1',
    model: 'whisper-1',
  },
  {
    p: 'tts_',
    icon: AudioLines,
    name: '语音合成',
    hint: '朗读题目与追问',
    url: 'http://localhost:8002/v1',
    model: 'tts-1',
  },
]
export default function Settings({ onTour }: { onTour: () => void }) {
  const { models, error, reload } = useVoiceModels()
  const [values, set] = useState<Values>({})
  const [initial, reset] = useState<Values>({})
  const [msg, notify] = useState('')
  const [busy, lock] = useState(false)
  function saved(data: Values) {
    set(data)
    reset(data)
  }
  useEffect(() => {
    api<Values>('settings')
      .then(saved)
      .catch((e) => notify(e.message))
  }, [])
  function update(k: string, v: string | boolean) {
    notify('')
    set((prev) => ({
      ...prev,
      [k]: v,
      ...(k.endsWith('base') ? { [k.replace(/base$/, 'key')]: '' } : {}),
      ...(k.endsWith('base') || k.endsWith('_engine') ? { consent: false } : {}),
    }))
  }
  async function save() {
    lock(true)
    try {
      const body: Values = {}
      const clear: string[] = []
      for (const [key, value] of Object.entries(values)) {
        if (key.endsWith('_set') || key.endsWith('_ready')) continue
        if (key.endsWith('_clear')) {
          if (value) clear.push(key.slice(0, -6))
          continue
        }
        body[key] = value
      }
      saved(await api<Values>('settings', { ...body, clear }, 'PUT'))
      notify(values.consent ? '模型设置已保存到本机' : '模型设置已保存到本机，AI 尚未启用')
    } catch (e) {
      notify((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const pending = ['stt', 'tts'].some((kind) => {
    const id = values[kind + '_engine']
    return id && id !== 'api' && !models.some((m) => m.id === id && m.status === 'ready')
  })
  return (
    <section className="oc-wrap">
      <h1>模型设置</h1>
      <p>识别和合成可混用本机模型与 OpenAI 兼容 API。本机模型首次下载需要联网，安装后可离线使用。</p>
      {error && (
        <div className="oc-error" role="alert">
          {error}{' '}
          <button className="oc-link" onClick={reload}>
            重新加载
          </button>
        </div>
      )}
      <div className="oc-grid">
        {services.map(({ p, icon: Icon, name, hint, url, model }) => {
          const stored = Boolean(initial[p + 'key_set']),
            changed = normalized(initial[p + 'base']) !== normalized(values[p + 'base'])
          const clear = !!values[p + 'key_clear']
          const engine = String(values[p + 'engine'] || 'api')
          const choices = models.filter((m) => m.kind + '_' === p)
          const local = choices.find((m) => m.id === engine)
          return (
            <article className="oc-box" key={name}>
              <Icon color="var(--accent)" />
              <h2>{name}</h2>
              <p>{hint}</p>
              {p && (
                <label className="oc-control">
                  引擎
                  <select
                    aria-label={name + '引擎'}
                    value={engine}
                    onChange={(e) => update(p + 'engine', e.target.value)}
                  >
                    <option value="api">OpenAI 兼容 API</option>
                    {engine !== 'api' && !local && <option value={engine}>本机 · {engine}</option>}
                    {choices.map((m) => (
                      <option key={m.id} value={m.id}>
                        本机 · {m.name}
                        {m.language === '仅英语' ? '（仅英语）' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {engine !== 'api' ? (
                local ? (
                  <ModelDownload key={engine} model={local} reload={reload} />
                ) : (
                  <p>等待本机模型信息…</p>
                )
              ) : (
                <>
                  {!p && <small>接口地址填到 /v1，无需鉴权时可留空密钥。</small>}
                  <label className="oc-control">
                    服务地址
                    <input
                      type="text"
                      autoComplete="off"
                      value={String(values[p + 'base'] || '')}
                      placeholder={url}
                      onChange={(e) => update(p + 'base', e.target.value)}
                    />
                  </label>
                  <label className="oc-control">
                    API 密钥
                    <input
                      type="password"
                      autoComplete="off"
                      value={clear ? '' : String(values[p + 'key'] || '')}
                      placeholder={
                        clear ? '保存时移除密钥' : stored && !changed ? '已设置，留空保留' : '请输入密钥'
                      }
                      disabled={clear}
                      onChange={(e) => update(p + 'key', e.target.value)}
                    />
                  </label>
                  {stored &&
                    (changed && !clear ? (
                      <p>更换地址后请重新填写密钥。</p>
                    ) : (
                      <label>
                        <input
                          type="checkbox"
                          checked={!!values[p + 'key_clear']}
                          onChange={(e) => update(p + 'key_clear', e.target.checked)}
                        />{' '}
                        移除已存密钥
                      </label>
                    ))}
                  <ModelField
                    service={p === '' ? 'chat' : p === 'stt_' ? 'stt' : 'tts'}
                    base={normalized(values[p + 'base'])}
                    apiKey={clear ? '' : String(values[p + 'key'] || '').trim()}
                    useSavedKey={stored && !changed && !clear}
                    value={String(values[p + 'model'] || '')}
                    placeholder={model}
                    onChange={(v) => update(p + 'model', v)}
                  />
                  {p === 'tts_' && (
                    <label className="oc-control">
                      音色
                      <input
                        type="text"
                        autoComplete="off"
                        value={String(values.tts_voice || '')}
                        placeholder="alloy"
                        onChange={(e) => update('tts_voice', e.target.value)}
                      />
                    </label>
                  )}
                </>
              )}
            </article>
          )
        })}
      </div>
      <article className="oc-box oc-consent">
        <h2>
          <ShieldCheck size={20} /> 数据使用
        </h2>
        <p>
          密钥和求职记录保存在本机。启用后，对话服务可接收所选 JD、简历、对话和面试回答。
          {values.stt_engine && values.stt_engine !== 'api'
            ? '麦克风音频只在本机识别。'
            : '识别接口会接收麦克风音频。'}
          {values.tts_engine && values.tts_engine !== 'api'
            ? '朗读文本只在本机合成。'
            : '合成接口会接收朗读文本。'}
        </p>
        <label>
          <input
            type="checkbox"
            checked={!!values.consent}
            onChange={(e) => update('consent', e.target.checked)}
          />{' '}
          我同意按上述方式处理数据并启用 AI
        </label>
        <div className="oc-row">
          <button
            className="oc-primary"
            onClick={save}
            disabled={busy || pending || !Object.keys(initial).length}
          >
            <Save size={16} />
            保存设置
          </button>
          <span role="status">{pending ? '请先安装选中的本机模型，或切换到 API。' : msg}</span>
        </div>
      </article>
      <button className="oc-link oc-tour-again" onClick={onTour}>
        <Compass size={15} />
        重新查看使用指引
      </button>
    </section>
  )
}
