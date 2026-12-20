import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Gauge,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react'
import './stage.css'

export type StageProps = {
  messages: { role: 'user' | 'bot'; text: string; interim?: boolean }[]
  phase: 'connecting' | 'idle' | 'speaking' | 'listening' | 'thinking' | 'transcribing' | 'text'
  error: string
  busy: boolean
  muted: boolean
  index: number
  count: number
  levels: () => number[]
  onBack: () => void
  onMic: () => void
  onNext: () => void
  onEnd: () => void
  onRetry: () => void
  onRate: (speed: number) => void
  onReplay: () => void
  draft: string
  onDraft: (s: string) => void
  onSend: () => void
}

function Clock() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = window.setInterval(() => setSeconds(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    <span className="iv-clock" role="timer">
      {pad(Math.floor(seconds / 60))}:{pad(seconds % 60)}
    </span>
  )
}

function Bars({ levels, phase }: Pick<StageProps, 'levels' | 'phase'>) {
  const bars = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const nodes = Array.from(bars.current!.querySelectorAll('i'))
    if (phase !== 'speaking' && phase !== 'listening') {
      nodes.forEach((n) => n.style.removeProperty('height'))
      return
    }
    let frame: number
    function paint() {
      const signal = levels()
      nodes.forEach((n, i) => {
        n.style.height = 18 + Math.max(0, Math.min(1, signal[i] || 0)) * 54 + '%'
      })
      frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [levels, phase])
  return (
    <div className="iv-bars" ref={bars} data-phase={phase} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  )
}

export function PreparingRoom({ onBack }: Pick<StageProps, 'onBack'>) {
  return (
    <div className="iv-stage" aria-label="正在准备面试" role="region">
      <header className="iv-top">
        <button onClick={onBack}>
          <ArrowLeft size={16} />
          返回选择
        </button>
      </header>
      <div className="iv-center">
        <Bars phase="connecting" levels={() => []} />
        <div role="status">正在准备面试问题…</div>
      </div>
    </div>
  )
}

// Camera frames never leave the local video element.
function useCamera() {
  const video = useRef<HTMLVideoElement>(null)
  const [enabled, setEnabled] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!enabled) return
    const node = video.current!
    let stream: MediaStream | undefined
    let cancelled = false
    function stop() {
      setEnabled(false)
      setError('摄像头不可用，请检查设备或浏览器权限。')
    }
    async function start() {
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        })
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop())
          return
        }
        stream = media
        const [track] = media.getVideoTracks()
        if (!track) return stop()
        track.addEventListener('ended', stop)
        node.srcObject = media
      } catch {
        if (!cancelled) stop()
      }
    }
    void start()
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => {
        t.removeEventListener('ended', stop)
        t.stop()
      })
      node.srcObject = null
    }
  }, [enabled])
  function toggle() {
    setError('')
    setEnabled((v) => !v)
  }
  return { video, enabled, toggle, error }
}

function CameraPreview({ video, enabled, toggle, error }: ReturnType<typeof useCamera>) {
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(
    null,
  )
  const [position, setPosition] = useState<{ left: number; top: number } | undefined>()
  useEffect(() => {
    function reset() {
      drag.current = null
      setPosition(undefined)
    }
    window.addEventListener('resize', reset)
    return () => window.removeEventListener('resize', reset)
  }, [])
  return (
    <div
      className="iv-camera"
      title="拖动调整位置"
      style={position}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        const { left, top } = e.currentTarget.getBoundingClientRect()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left, top, moved: false }
      }}
      onPointerMove={(e) => {
        const start = drag.current
        if (!start || start.id !== e.pointerId) return
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y
        if (!start.moved && Math.hypot(dx, dy) < 5) return
        start.moved = true
        const { width, height } = e.currentTarget.getBoundingClientRect()
        setPosition({
          left: Math.max(8, Math.min(innerWidth - width - 8, start.left + dx)),
          top: Math.max(8, Math.min(innerHeight - height - 8, start.top + dy)),
        })
      }}
      onPointerUp={(e) => {
        const start = drag.current
        if (start?.id !== e.pointerId) return
        drag.current = null
        if (!start.moved && !enabled) toggle()
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <video muted autoPlay playsInline ref={video} hidden={!enabled} />
      {!enabled && (
        <button
          aria-label="开启本地预览"
          onClick={(e) => {
            if (e.detail === 0) toggle()
          }}
        >
          <Camera size={28} />
          {error || '开启摄像头'}
        </button>
      )}
    </div>
  )
}

function Transcript({ room, close }: { room: StageProps; close: () => void }) {
  const { messages, index, count, phase, onReplay, draft, onDraft, onSend, busy } = room
  const list = useRef<HTMLDivElement>(null)
  const latest = messages[messages.length - 1]?.text
  useEffect(() => {
    const node = list.current!
    node.scrollTop = node.scrollHeight
  }, [messages.length, latest])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close])
  return (
    <aside className="iv-drawer" aria-label="对话记录">
      <div className="iv-drawer-title">
        对话记录{' '}
        <small>
          第 {index + 1} / {count} 题
        </small>
        <button aria-label="关闭对话记录" onClick={close}>
          <X size={17} />
        </button>
      </div>
      {room.error && (
        <div className="iv-drawer-alert" role="alert">
          {room.error}
          <button onClick={room.onRetry} disabled={busy || phase === 'connecting'}>
            重试语音
          </button>
        </div>
      )}
      <div ref={list} className="iv-messages" role="log">
        {messages.map((message, i) => (
          <div key={i} data-role={message.role} className={message.interim ? 'interim' : ''}>
            <small>{message.role === 'user' ? '我' : '面包 AI'}</small>
            <p>{message.text}</p>
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy && draft.trim()) onSend()
        }}
      >
        <textarea
          aria-label="文字回答"
          placeholder="输入回答…"
          value={draft}
          disabled={busy}
          onChange={(e) => onDraft(e.target.value)}
        />
        <div>
          <button
            type="button"
            onClick={onReplay}
            disabled={busy || phase === 'text' || phase === 'connecting'}
          >
            <Volume2 size={16} />
            重读问题
          </button>
          <button type="submit" disabled={busy || !draft.trim()}>
            <Send size={15} />
            发送回答
          </button>
        </div>
      </form>
    </aside>
  )
}

export default function Stage(room: StageProps) {
  const { phase, messages, error, busy, muted, index, count, onRate, onBack, onMic, onRetry, onNext, onEnd } =
    room
  const [drawer, setDrawer] = useState(phase === 'text')
  const [rate, setRate] = useState(1)
  const camera = useCamera()
  const confirm = useRef<HTMLDialogElement>(null)
  const last = index + 1 >= count
  const latest = messages[messages.length - 1]
  const text = phase === 'text'
  const connecting = phase === 'connecting'
  const mic = muted || text ? '开启麦克风' : '关闭麦克风'
  const cam = camera.enabled ? '关闭摄像头' : '开启摄像头'
  const chat = drawer ? '收起对话记录' : '展开对话记录'
  const initialRate = useRef(onRate)
  useEffect(() => {
    initialRate.current(1)
  }, [])
  useEffect(() => {
    if (text) setDrawer(true)
  }, [text])
  return (
    <div className="iv-stage" role="region" aria-label="实时语音面试">
      <header className="iv-top">
        <button onClick={onBack}>
          <ArrowLeft size={16} />
          返回选择
        </button>
        <label>
          <Gauge size={14} />
          <select
            aria-label="调整面试官语速"
            value={rate}
            onChange={(e) => {
              const speed = Number(e.target.value)
              setRate(speed)
              onRate(speed)
            }}
          >
            {[0.9, 1, 1.15, 1.3].map((n) => (
              <option key={n} value={n}>
                {n}x
              </option>
            ))}
          </select>
        </label>
        <Clock />
      </header>
      {error && !drawer && (
        <div className="iv-notice" role="alert">
          {error}
          <button onClick={onRetry} disabled={busy || connecting}>
            重试语音
          </button>
        </div>
      )}
      <div className="iv-center">
        <Bars phase={phase} levels={room.levels} />
        <div role="status">
          {connecting
            ? '正在进入面试…'
            : phase === 'thinking'
              ? '正在思考…'
              : phase === 'transcribing'
                ? '正在转写…'
                : text
                  ? '文字面试'
                  : ''}
        </div>
      </div>
      <div className="iv-caption" aria-live="polite">
        {latest && (
          <>
            <small>{latest.role === 'user' ? '我' : '面包 AI'}</small>
            <p>{latest.text}</p>
          </>
        )}
      </div>
      <CameraPreview {...camera} />
      <div className="iv-pill">
        <button
          aria-label={mic}
          title={mic}
          className={muted || text ? 'mic-off' : ''}
          disabled={connecting}
          onClick={text ? onRetry : onMic}
        >
          {muted || text ? <MicOff /> : <Mic />}
        </button>
        <button
          aria-label={cam}
          title={cam}
          className={camera.enabled ? '' : 'camera-off'}
          onClick={camera.toggle}
        >
          {camera.enabled ? <Camera /> : <CameraOff />}
        </button>
        <button aria-label={chat} title={chat} aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>
          <MessageSquare />
        </button>
        {!last && (
          <button aria-label="下一题" title="下一题" disabled={busy} onClick={onNext}>
            <SkipForward />
          </button>
        )}
        <span />
        <button
          className="iv-end"
          aria-label="结束并生成报告"
          disabled={busy}
          onClick={() => (last ? onEnd() : confirm.current?.showModal())}
        >
          <PhoneOff size={16} />
          <span>结束并生成报告</span>
        </button>
      </div>
      {drawer && <Transcript room={room} close={() => setDrawer(false)} />}
      <dialog ref={confirm} aria-labelledby="iv-confirm-title">
        <h2 id="iv-confirm-title">面试尚未完成</h2>
        <p>现在结束会根据已作答的内容生成报告。</p>
        <div>
          <button onClick={() => confirm.current?.close()}>继续面试</button>
          <button
            className="iv-end"
            disabled={busy}
            onClick={() => {
              confirm.current?.close()
              onEnd()
            }}
          >
            仍然结束
          </button>
        </div>
      </dialog>
    </div>
  )
}
