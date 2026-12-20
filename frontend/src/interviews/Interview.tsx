import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Mic, RotateCcw, Trash2 } from 'lucide-react'
import Stage, { PreparingRoom, type StageProps } from './Stage'
import type { Job } from '../shared'
import { request, Voice, type Transcript } from './audio'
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

function opening(s: Session) {
  if (s.index || s.turns.length) return line(s)
  const intro =
    s.language === 'en'
      ? `Welcome to the interview. We have ${s.questions.length} questions today. Let's begin. `
      : `你好，欢迎参加今天的面试。今天一共有${s.questions.length}道题，我们从第一题开始。`
  return intro + line(s)
}

export default function Interview({ job, resumeText, resumeTitle, onBack }: Props) {
  const [records, setRecords] = useState<RecordInfo[]>([])
  const [language, setLanguage] = useState('zh')
  const [englishVoice, setEnglishVoice] = useState(false)
  const [count, setCount] = useState(5)
  const [ai, setAi] = useState(false)
  const [textOnly, setTextOnly] = useState(false)
  const [voiceReady, setVoiceReady] = useState<boolean | null>(null)
  const attempt = useRef(0)
  const context = useRef<AudioContext | null>(null)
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
        setVoiceReady(!!(cfg.consent && cfg.stt_ready && cfg.tts_ready))
        if (cfg.stt_engine === 'parakeet-v2' || cfg.tts_engine === 'piper') {
          setEnglishVoice(true)
          setLanguage('en')
        }
        if (cfg.consent && cfg.base && cfg.model) setAi(true)
      })
      .catch(() => setVoiceReady(false))
    return () => {
      if (context.current && context.current.state !== 'closed') void context.current.close()
    }
  }, [])
  async function enter(load: () => Promise<Session>, text = false) {
    const token = ++attempt.current
    setTextOnly(text)
    context.current = null
    if (!text && window.AudioContext) {
      // Unlock playback in the click gesture, before waiting for the question plan.
      try {
        context.current = new AudioContext({ sampleRate: 16000 })
        void context.current.resume().catch(() => {})
      } catch {
        // The room can still offer retry and text answers.
      }
    }
    setBusy(true)
    setError('')
    try {
      const next = await load()
      if (token !== attempt.current) void refresh()
      else setCurrent(next)
    } catch (e) {
      if (token !== attempt.current) return
      if (context.current && context.current.state !== 'closed') void context.current.close()
      setError((e as Error).message)
    } finally {
      if (token === attempt.current) setBusy(false)
    }
  }

  function start(text = false) {
    if (!job) return
    void enter(
      () =>
        request('', {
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
      text,
    )
  }
  if (busy && !textOnly)
    return (
      <PreparingRoom
        onBack={() => {
          attempt.current++
          setBusy(false)
          if (context.current && context.current.state !== 'closed') void context.current.close()
        }}
      />
    )
  if (current)
    return (
      <Practice
        initial={current}
        textOnly={textOnly}
        unlocked={context.current}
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
            开始后将自动连接麦克风，摄像头默认关闭，仅用于本地预览。
          </p>
          {englishVoice && language === 'zh' && (
            <p>当前有仅支持英语的语音模型。中文语音面试建议使用 SenseVoice 和 MeloTTS。</p>
          )}
          {(!resumeText.trim() || !job.description.trim()) && <p>请先补充岗位描述和简历内容。</p>}
          {voiceReady === false && (
            <p>
              语音面试需要在<a href="#settings">模型设置</a>配置识别和合成，并确认数据使用。
            </p>
          )}
          <div className="iv-row">
            <button
              className="iv-main"
              disabled={busy || !voiceReady || !resumeText.trim() || !job.description.trim()}
              onClick={() => start()}
            >
              <Mic size={17} />
              {busy && !textOnly ? '正在准备问题…' : '开始语音面试'}
            </button>
            <button
              disabled={busy || !resumeText.trim() || !job.description.trim()}
              onClick={() => start(true)}
            >
              {busy && textOnly ? '正在准备问题…' : '文字练习'}
            </button>
          </div>
        </section>
      )}
      {!job && (
        <p>
          在<a href="#library">我的简历</a>选择带有目标岗位的简历，即可进入语音面试。
        </p>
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
            disabled={busy}
            onClick={() => void enter(() => request('/' + r.id), !!r.finished || !voiceReady)}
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

type PracticeProps = { initial: Session; close: () => void; textOnly: boolean; unlocked: AudioContext | null }

function Practice({ initial, close, textOnly, unlocked }: PracticeProps) {
  const [s, update] = useState(initial)
  const first = !textOnly && !initial.index && !initial.turns.length ? opening(initial) : initial.questions[0]
  const [draft, edit] = useState('')
  const [phase, show] = useState<StageProps['phase']>(textOnly ? 'text' : 'connecting')
  const [partial, preview] = useState('')
  const [error, warn] = useState('')
  const [muted, mute] = useState(false)
  const [busy, lock] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const voice = useRef<Voice | null>(null)
  const session = useRef(initial)
  const epoch = useRef(0)
  const deciding = useRef(0)
  const speed = useRef(1)
  const queue = useRef(Promise.resolve())
  const path = '/' + s.id

  function stop() {
    voice.current?.close()
    voice.current = null
    preview('')
  }

  // A cancelled mount must not request a second microphone in React StrictMode.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!initial.finished && !textOnly) void connect(unlocked)
    }, 0)
    return () => {
      clearTimeout(timer)
      epoch.current++
      voice.current?.close()
      voice.current = null
    }
  }, [])

  function fail(message: string) {
    warn(message)
    preview('')
    show(voice.current ? 'idle' : 'text')
  }

  async function connect(ctx: AudioContext | null = null) {
    stop()
    show('connecting')
    warn('')
    mute(false)
    let audio: Voice | undefined
    try {
      const context = ctx ?? new AudioContext({ sampleRate: 16000 })
      void context.resume().catch(() => {})
      audio = new Voice(context, {
        interrupt,
        answer: (result) => send('answer', '', result),
        partial: preview,
        playing: (active) => show(active ? 'speaking' : 'idle'),
        error: fail,
        lost: (message) => {
          if (voice.current !== audio) return
          stop()
          fail(message)
        },
      })
      voice.current = audio
      const cfg = await fetch('/api/settings').then((r) => r.json())
      if (voice.current !== audio) return
      if (!cfg.consent || !cfg.stt_ready || !cfg.tts_ready)
        throw new Error('请在模型设置中启用语音识别和合成。')
      if (cfg.tts_engine === 'piper' && session.current.language !== 'en')
        throw new Error('中文面试请切换至 MeloTTS。')
      await audio.open(initial.id)
      if (voice.current !== audio) return
      audio.rate(speed.current)
      show('idle')
      audio.speak(opening(session.current))
    } catch (e) {
      if (audio && voice.current !== audio) return
      stop()
      const err = e as Error
      fail(
        err.name === 'NotAllowedError'
          ? '请允许访问麦克风，或使用文字回答。'
          : err.name === 'NotFoundError'
            ? '未找到麦克风，可使用文字回答。'
            : err.message,
      )
    }
  }

  async function report() {
    setReviewing(true)
    try {
      apply(await request(path + '/review', {}))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setReviewing(false)
    }
  }
  function apply(next: Session) {
    session.current = next
    update(next)
  }

  function render(next: Session) {
    apply(next)
    preview('')
    show(voice.current ? 'idle' : 'text')
    if (next.finished) {
      stop()
      if (next.ai && next.turns.some((t) => t.role === 'candidate')) void report()
    } else voice.current?.speak(line(next))
  }

  function interrupt() {
    epoch.current++
    warn('')
    preview('')
    show('listening')
    // Invalidate an in-flight model decision without losing the earlier answer.
    if (!deciding.current) return
    const index = session.current.index
    queue.current = queue.current
      .then(async () => {
        if (index === session.current.index) apply(await request(path + '/turn', { index, action: 'commit' }))
      })
      .catch((e: Error) => fail(e.message))
  }

  async function decide(next: Session, turn: number) {
    deciding.current = turn
    if (voice.current) show('thinking')
    try {
      const result = await request(path + '/decide?version=' + next.version, {})
      if (epoch.current === turn) render(result)
    } catch (e) {
      if (epoch.current === turn) fail((e as Error).message)
    } finally {
      if (deciding.current === turn) deciding.current = 0
    }
  }

  function send(action: 'next' | 'answer' | 'finish' | 'commit', text: string, clip?: Transcript) {
    const turn = ++epoch.current
    const index = session.current.index
    const manual = action !== 'answer' || !!text
    const audio = voice.current
    if (manual) {
      lock(true)
      if (audio) audio.paused = true
    }
    audio?.stop()
    warn('')
    if (clip) show('transcribing')
    queue.current = queue.current
      .then(async () => {
        if (index !== session.current.index || session.current.finished) return
        if (clip) {
          const result = await clip
          if (result.error && !text.trim()) throw Error(result.error)
          text = [text, result.text].filter(Boolean).join('\n')
        }
        const next: Session = await request(path + '/turn', { index, text, action })
        if (manual) edit('')
        if (action === 'commit') {
          close()
          return
        }
        if (next.finished || next.index !== index) render(next)
        else {
          apply(next)
          if (turn === epoch.current) {
            preview('')
            void decide(next, turn)
          }
        }
      })
      .catch(async (e: Error) => {
        fail(e.message)
        const latest = await request(path).catch(() => null)
        if (latest) {
          apply(latest)
          if (latest.finished) stop()
        }
      })
      .finally(() => {
        if (manual) {
          if (audio) audio.paused = false
          lock(false)
        }
      })
  }

  if (!s.finished) {
    const messages: StageProps['messages'] = []
    for (let i = 0; i <= s.index; i++) {
      messages.push({ role: 'bot', text: i === 0 ? first : s.questions[i] })
      for (const t of s.turns.filter((t) => t.index === i))
        messages.push({ role: t.role === 'candidate' ? 'user' : 'bot', text: t.text })
    }
    if (partial) messages.push({ role: 'user', text: partial, interim: true })
    const manual = (action: 'answer' | 'next' | 'finish' | 'commit') => {
      if (!busy) send(action, draft, voice.current?.flush())
    }
    return (
      <Stage
        messages={messages}
        phase={phase}
        error={error}
        busy={busy}
        muted={muted}
        index={s.index}
        count={s.questions.length}
        draft={draft}
        onDraft={edit}
        onBack={() => {
          if (busy) return
          if (phase === 'connecting') close()
          else manual('commit')
        }}
        onSend={() => manual('answer')}
        onNext={() => manual('next')}
        onEnd={() => manual('finish')}
        levels={() => voice.current?.levels() ?? [0, 0, 0, 0, 0]}
        onRate={(n) => {
          speed.current = n
          voice.current?.rate(n)
        }}
        onRetry={() => void connect()}
        onMic={() => {
          voice.current?.mute(!muted)
          mute(!muted)
        }}
        onReplay={() => voice.current?.speak(line(session.current))}
      />
    )
  }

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
      {s.ai && s.generator === 'local' && <p role="alert">AI 出题未成功，已使用本机规则出题。</p>}
      <section>
        <small>{s.reviewed ? 'AI 复盘' : '本机统计'}</small>
        <h2>面试报告</h2>
        <p>{s.report}</p>
        {reviewing && <p role="status">正在生成复盘…</p>}
        {s.ai && !s.reviewed && !reviewing && s.turns.length > 0 && (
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
          {!s.turns.some((t) => t.index === i && t.role === 'candidate') && <p>未作答</p>}
          {s.turns
            .filter((t) => t.index === i)
            .map((t, j) => (
              <p key={j}>
                {t.role === 'candidate' ? '我' : '追问'} · {t.text}
              </p>
            ))}
        </section>
      ))}
      <details>
        <summary>本次面试快照 · {s.resume_title}</summary>
        <p>{s.jd}</p>
        <hr />
        <p>{s.resume}</p>
      </details>
    </div>
  )
}
