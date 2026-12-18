import { useEffect, useState } from 'react'
import { Save, ShieldCheck, Mic, AudioLines, MessagesSquare } from 'lucide-react'
import { api } from './client'

type Values = Record<string, string | boolean>
const labels: Record<string, string> = { base: '服务地址', model: '模型名称', key: 'API 密钥', voice: '音色' }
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
export default function Settings() {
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
    set({ ...values, [k]: v, ...(k.endsWith('base') ? { consent: false } : {}) })
  }
  async function save() {
    lock(true)
    try {
      const body: Values = {}
      const clear: string[] = []
      for (const [key, value] of Object.entries(values)) {
        if (key.endsWith('_set')) continue
        if (key.endsWith('_clear')) {
          if (value) clear.push(key.slice(0, -6))
          continue
        }
        body[key] = value
      }
      saved(await api<Values>('settings', { ...body, clear }, 'PUT'))
      notify('模型设置已保存到本机')
    } catch (e) {
      notify((e as Error).message)
    } finally {
      lock(false)
    }
  }
  return (
    <section className="oc-wrap">
      <h1>模型设置</h1>
      <p>每项服务都可以独立配置，支持 OpenAI 兼容接口。地址填到 /v1，本地服务无需鉴权时可留空密钥。</p>
      <div className="oc-grid">
        {services.map(({ p, icon: Icon, name, hint, url, model }) => {
          const stored = Boolean(initial[p + 'key_set']),
            changed = initial[p + 'base'] !== values[p + 'base']
          return (
            <article className="oc-box" key={name}>
              <Icon color="#116b58" />
              <h2>{name}</h2>
              <p>{hint}</p>
              {Object.entries({
                base: url,
                model,
                key: stored && !changed ? '已设置，留空保留' : '请输入密钥',
                ...(p === 'tts_' ? { voice: 'alloy' } : {}),
              }).map(([field, placeholder]) => (
                <label className="oc-control" key={field}>
                  {labels[field]}
                  <input
                    type={field === 'key' ? 'password' : 'text'}
                    autoComplete="off"
                    value={String(values[p + field] || '')}
                    placeholder={placeholder}
                    onChange={(e) => update(p + field, e.target.value)}
                  />
                </label>
              ))}
              {stored &&
                (changed ? (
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
            </article>
          )
        })}
      </div>
      <article className="oc-box oc-consent">
        <h2>
          <ShieldCheck size={20} /> 数据使用
        </h2>
        <p>
          密钥和求职记录保存在本机。启用后，对话服务可接收所选
          JD、简历、对话和面试回答，识别服务接收麦克风音频，合成服务接收朗读文本。搜索与手动编辑在本机完成。
        </p>
        <label>
          <input
            type="checkbox"
            checked={!!values.consent}
            onChange={(e) => update('consent', e.target.checked)}
          />{' '}
          我同意将上述数据发送给所配置的服务并启用 AI
        </label>
        <div className="oc-row">
          <button className="oc-primary" onClick={save} disabled={busy || !Object.keys(initial).length}>
            <Save size={16} />
            保存设置
          </button>
          <span role="status">{msg}</span>
        </div>
      </article>
    </section>
  )
}
