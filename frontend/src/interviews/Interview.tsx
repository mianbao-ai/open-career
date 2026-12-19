import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  SkipForward,
  Trash2,
  Volume2,
} from 'lucide-react'
import type { Job } from '../shared'
import { request, Voice } from './audio'
import './interview.css'

type Props = { job: Job | null; resumeText: string; resumeTitle: string; onBack: () => void }
type RecordInfo = {
  id: string
  updated: string
  title: string
  company: string
  resume_title: string
  finished: boolean
  count: number
  index: number
}
type Session = RecordInfo & {
  version: number
  fallback?: boolean
  questions: string[]
  report: string
  ai: boolean
  reviewed?: boolean
  resume: string
  jd: string
  language?: string
  generator: string
  turns: { index: number; role: string; text: string }[]
}
const line = (s: Session) =>
  s.turns.find((t) => t.index === s.index && t.role === 'interviewer')?.text || s.questions[s.index]

export default function Interview({ job, resumeText, resumeTitle, onBack }: Props) {
  const [records, setRecords] = useState<RecordInfo[]>([])
  const [language, setLanguage] = useState('zh')
  const [englishVoice, setEnglishVoice] = useState(false)
  const [count, setCount] = useState(5)
  const [ai, setAi] = useState(false)
  const [current, setCurrent] = useState<Session | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fail = (e: Error) => setError(e.message)
  const refresh = () => request('').then(setRecords).catch(fail)
  useEffect(() => {
    void refresh()
    void fetch('/api/settings')
      .then((r) => r.json())
      .then((cfg) => {
        if (cfg.stt_engine === 'parakeet-v2' || cfg.tts_engine === 'piper') {
          setEnglishVoice(true)
          setLanguage('en')
        }
        if (cfg.consent && cfg.base && cfg.model) setAi(true)
      })
      .catch(() => setAi(false))
  }, [])
  async function start() {
    if (!job) return
    setBusy(true)
    setError('')
    try {
      setCurrent(
        await request('', {
          count,
          language,
          ai,
          job_id: job.id,
          company: job.company,
          title: job.title,
          jd: job.description,
          resume: resumeText,
          resume_title: resumeTitle,
        }),
      )
    } catch (e) {
      fail(e as Error)
    } finally {
      setBusy(false)
    }
  }
  if (current)
    return (
      <Practice
        initial={current}
        close={() => {
          setCurrent(null)
          void refresh()
        }}
      />
    )
  return (
    <div className="oc-interview">
      <div className="iv-row">
        <button onClick={onBack}>
          <ArrowLeft />
          返回
        </button>
        <h2>快速面试</h2>
      </div>
      {job && (
        <section>
          <small>目标岗位 · {job.company}</small>
          <h2>{job.title}</h2>
          <p>简历 · {resumeTitle || '当前简历'}</p>
          <details>
            <summary>核对岗位要求和简历</summary>
            <p>{job.description}</p>
            <hr />
            <p>{resumeText}</p>
          </details>
          <div className="iv-row">
            <label>
              面试题数{' '}
              <select value={count} onChange={(e) => setCount(+e.target.value)}>
                {[3, 5, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} 题
                  </option>
                ))}
              </select>
            </label>
            <label>
              面试语言{' '}
              <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="zh">中文</option>
                <option value="en">英语</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} /> 使用 AI
              出题、追问和复盘
            </label>
          </div>
          <p>
            {ai ? '岗位、简历与回答会送至设置中的对话模型。' : '使用本机规则出题和复盘。'}
            开始后可随时开启双向语音或用文字回答。
          </p>
          {englishVoice && language === 'zh' && (
            <p>当前有仅支持英语的语音模型。中文语音面试建议使用 SenseVoice 和 MeloTTS。</p>
          )}
          {(!resumeText.trim() || !job.description.trim()) && <p>请先补充岗位描述和简历内容。</p>}
          <button
            className="iv-main"
            disabled={busy || !resumeText.trim() || !job.description.trim()}
            onClick={start}
          >
            {busy ? '正在准备问题…' : '开始面试'}
            <ChevronRight />
          </button>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      <h3>练习记录</h3>
      {!records.length && <p>完成岗位选择和简历编辑后，从简历工作台开始面试。</p>}
      {records.map((r) => (
        <section className="iv-record" key={r.id}>
          <div>
            <strong>
              {r.company} · {r.title}
            </strong>
            <p>
              {new Date(r.updated).toLocaleString()} · {r.resume_title} ·{' '}
              {r.finished ? '已结束' : '第 ' + (r.index + 1) + ' 题'}
            </p>
          </div>
          <button
            onClick={() =>
              request('/' + r.id)
                .then(setCurrent)
                .catch(fail)
            }
          >
            {r.finished ? '查看报告' : '继续练习'}
          </button>
          <button
            aria-label="删除记录"
            onClick={() => {
              if (confirm('删除本次面试记录和快照？'))
                void request('/' + r.id, undefined, 'DELETE')
                  .then(refresh)
                  .catch(fail)
            }}
          >
            <Trash2 />
          </button>
        </section>
      ))}
    </div>
  )
}

function Practice({ initial, close }: { initial: Session; close: () => void }) {
  const [s, update] = useState(initial)
  const [draft, edit] = useState('')
  const [status, show] = useState('')
  const [error, warn] = useState('')
  const [live, activate] = useState(false)
  const [busy, lock] = useState(false)
  const voice = useRef<Voice | null>(null)
  const session = useRef(initial)
  const epoch = useRef(0)
  const deciding = useRef(0)
  const queue = useRef(Promise.resolve())
  const path = '/' + s.id
  const fail = (e: Error) => {
    warn(e.message)
    show('')
  }
  function stop() {
    voice.current?.close()
    voice.current = null
    activate(false)
  }
  useEffect(
    () => () => {
      epoch.current++
      voice.current?.close()
      voice.current = null
    },
    [],
  )

  async function report() {
    show('正在生成复盘…')
    try {
      apply(await request(path + '/review', {}))
    } catch (e) {
      fail(e as Error)
    } finally {
      show('')
    }
  }
  function apply(next: Session) {
    session.current = next
    update(next)
  }
  function render(next: Session) {
    apply(next)
    show('')
    if (next.finished) {
      stop()
      if (next.ai && next.turns.some((t) => t.role === 'candidate')) void report()
    } else {
      void voice.current?.speak(line(next)).catch(fail)
    }
  }
  function interrupt() {
    epoch.current++
    show('正在听…')
    // Only invalidate a server decision if there is one in flight.
    if (!deciding.current) return
    const index = session.current.index
    queue.current = queue.current
      .then(async () => {
        if (session.current.index !== index) return
        apply(await request(path + '/turn', { index, action: 'commit' }))
      })
      .catch(fail)
  }
  async function decide(next: Session, turn: number) {
    deciding.current = turn
    show('面试官正在思考…')
    try {
      const result = await request(path + '/decide?version=' + next.version, {})
      if (epoch.current === turn) render(result)
    } catch (e) {
      if (epoch.current === turn) fail(e as Error)
    } finally {
      if (deciding.current === turn) deciding.current = 0
    }
  }
  function send(action: 'next' | 'answer' | 'finish', text: string, clip?: Blob | null) {
    const turn = ++epoch.current
    const index = session.current.index
    const manual = action !== 'answer' || !clip || !!text
    if (manual) lock(true)
    voice.current?.stop()
    warn('')
    queue.current = queue.current
      .then(async () => {
        if (index !== session.current.index || session.current.finished) return
        if (clip) {
          show('正在转写…')
          const transcript = await request('/transcribe', clip)
          text = [text, transcript.text].filter(Boolean).join('\n')
        }
        const next: Session = await request(path + '/turn', { index, text, action })
        if (manual) edit('')
        if (next.finished || next.index !== index) render(next)
        else {
          apply(next)
          if (turn === epoch.current) void decide(next, turn)
        }
      })
      .catch(async (e) => {
        fail(e)
        const latest = await request(path).catch(() => null)
        if (latest) {
          apply(latest)
          if (latest.finished) stop()
        }
      })
      .finally(() => {
        if (manual) lock(false)
      })
  }
  async function toggle() {
    if (voice.current) {
      stop()
      show('')
      return
    }
    warn('')
    try {
      const audio = new Voice(interrupt, (clip) => send('answer', '', clip))
      voice.current = audio
      activate(true)
      const cfg = await fetch('/api/settings').then((r) => r.json())
      if (voice.current !== audio) return
      if (!cfg.consent) throw new Error('请先在模型设置中确认数据使用并启用 AI。')
      if (cfg.tts_engine === 'piper' && session.current.language !== 'en')
        throw new Error('Piper Lessac 仅支持英语，中文面试请切换至 MeloTTS。')
      if (!cfg.stt_ready || !cfg.tts_ready) {
        const missing = [!cfg.stt_ready && '语音识别', !cfg.tts_ready && '语音合成']
          .filter(Boolean)
          .join('和')
        throw new Error('请在模型设置中为' + missing + '安装本机模型或配置 API。')
      }
      await audio.open()
      if (voice.current === audio) await audio.speak(line(session.current))
    } catch (e) {
      stop()
      warn('语音未开启，请检查麦克风权限和语音服务。' + (e as Error).message)
    }
  }
  const turns = s.turns.filter((t) => t.index === s.index)
  return (
    <div className="oc-interview">
      <div className="iv-row">
        <button onClick={close}>
          <ArrowLeft />
          练习记录
        </button>
        <b>
          {s.company} · {s.title}
        </b>
      </div>
      {error && <p role="alert">{error}</p>}
      {s.ai && s.generator === 'local' && <p role="alert">AI 出题未成功，已用这份 JD 和简历在本机出题。</p>}
      {s.ai && s.fallback && <p role="alert">本轮对话模型未响应，已按本机规则处理。</p>}
      {s.finished ? (
        <>
          <section>
            <small>{s.reviewed ? 'AI 复盘' : '本机统计'}</small>
            <h2>面试报告</h2>
            <p>{s.report}</p>
            {status && <p>{status}</p>}
            {s.ai && !s.reviewed && !status && s.turns.length > 0 && (
              <button onClick={report}>
                <RotateCcw />
                重新生成 AI 复盘
              </button>
            )}
          </section>
          {s.questions.map((q, i) => (
            <section key={i}>
              <b>
                {i + 1}. {q}
              </b>
              {!s.turns.some((t) => t.index === i) && <p>未作答</p>}
              {s.turns
                .filter((t) => t.index === i)
                .map((t, j) => (
                  <p key={j}>
                    {t.role === 'candidate' ? '我' : '追问'} · {t.text}
                  </p>
                ))}
            </section>
          ))}
        </>
      ) : (
        <section>
          <div className="iv-row">
            <small>
              第 {s.index + 1} / {s.questions.length} 题 · {s.generator === 'ai' ? 'AI 出题' : '本机出题'}
            </small>
            <progress max={s.questions.length} value={s.index + 1} />
          </div>
          <h2>{s.questions[s.index]}</h2>
          {turns.map((t, i) => (
            <p key={i}>
              <strong>{t.role === 'candidate' ? '我' : '追问'} · </strong>
              {t.text}
            </p>
          ))}
          <p>
            {live
              ? '说话可打断朗读，停顿约一秒后自动接话。'
              : '开启后，所选引擎会转写麦克风音频并朗读题目。本机语音模型可离线运行。'}
          </p>
          <div className="iv-row">
            <button onClick={toggle}>
              {live ? <MicOff /> : <Mic />}
              {live ? '关闭语音' : '开启双向语音'}
            </button>
            {live && (
              <button onClick={() => voice.current?.speak(line(s)).catch(fail)}>
                <Volume2 />
                重读
              </button>
            )}
            <small aria-live="polite">{status || (live ? '麦克风已开启' : '文字练习')}</small>
          </div>
          <textarea
            disabled={busy}
            value={draft}
            onChange={(e) => edit(e.target.value)}
            placeholder="输入回答，或开启语音直接说…"
          />
          <div className="iv-row">
            <button
              disabled={busy || !draft.trim()}
              onClick={() => send('answer', draft, voice.current?.flush())}
            >
              <Send />
              提交回答
            </button>
            <button
              disabled={busy}
              className="iv-main"
              onClick={() => send('next', draft, voice.current?.flush())}
            >
              <SkipForward />
              {s.index + 1 === s.questions.length ? '完成面试' : '下一题'}
            </button>
            {s.index + 1 < s.questions.length && (
              <button disabled={busy} onClick={() => send('finish', draft, voice.current?.flush())}>
                提前结束
              </button>
            )}
          </div>
          <p>下一题将保存当前回答并跳过追问。空白回答记为未作答。</p>
        </section>
      )}
      <details>
        <summary>本次面试快照 · {s.resume_title}</summary>
        <p>{s.jd}</p>
        <hr />
        <p>{s.resume}</p>
      </details>
    </div>
  )
}
