import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BriefcaseBusiness, FileUser, Headphones, Radar, Search, X, type LucideIcon } from 'lucide-react'
import './onboarding.css'

const steps: { key: string; title: string; text: string; icon: LucideIcon }[] = [
  {
    key: 'library',
    title: '我的简历',
    text: '你的所有简历都在这里。可以为不同岗位复制出定制版本，在编辑器里让 AI 顾问诊断和修改。',
    icon: FileUser,
  },
  {
    key: 'search',
    title: '岗位发现',
    text: '搜索公开渠道的岗位，或者直接粘贴一份 JD。选中简历后可以按关键词匹配度排序。',
    icon: Search,
  },
  {
    key: 'radar',
    title: '岗位雷达',
    text: '订阅你关心的关键词和城市，系统会定时扫描新岗位，统一收进一个收件箱。',
    icon: Radar,
  },
  {
    key: 'history',
    title: '快速面试',
    text: '针对目标岗位做语音模拟面试，支持实时字幕和随时打断。第一次使用时会提示你配置语音。',
    icon: Headphones,
  },
  {
    key: 'applications',
    title: '投递管理',
    text: '记录每个岗位投到了哪一步，面试、笔试、Offer 一目了然。',
    icon: BriefcaseBusiness,
  },
]

const gap = 14
const width = 320

function anchor(key: string) {
  const el = document.querySelector<HTMLElement>(`.oc-rail nav a[href="#${key}"]`)
  const rect = el?.getBoundingClientRect()
  return rect && rect.width > 0 ? rect : null
}

export default function Tour({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const next = useRef<HTMLButtonElement>(null)
  const step = steps[index]
  const last = index === steps.length - 1

  useLayoutEffect(() => {
    const measure = () => setRect(anchor(step.key))
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [step.key])

  useEffect(() => {
    next.current?.focus()
  }, [index])

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, steps.length - 1))
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [onClose])

  const Icon = step.icon
  const top = rect ? Math.max(16, Math.min(rect.top - 24, window.innerHeight - 260)) : undefined
  const style = rect ? { top, left: rect.right + gap, width } : undefined

  return (
    <div className="oc-tour" role="dialog" aria-modal="true" aria-labelledby="oc-tour-title">
      {rect ? (
        <div
          className="oc-tour-spot"
          style={{
            top: rect.top - 4,
            left: rect.left - 4,
            width: rect.width + 8,
            height: rect.height + 8,
          }}
        />
      ) : (
        <div className="oc-tour-dim" onClick={onClose} />
      )}
      <div className={'oc-tour-card' + (rect ? '' : ' oc-tour-center')} style={style}>
        <div className="oc-tour-top">
          <span className="oc-tour-icon">
            <Icon size={18} />
          </span>
          <span className="oc-tour-count">
            {index + 1} / {steps.length}
          </span>
          <button className="oc-tour-close" aria-label="关闭使用指引" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <h2 id="oc-tour-title">{step.title}</h2>
        <p>{step.text}</p>
        <div className="oc-tour-dots" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s.key} data-active={i === index} />
          ))}
        </div>
        <div className="oc-tour-actions">
          {!last && (
            <button className="oc-link" onClick={onClose}>
              跳过
            </button>
          )}
          <span className="oc-grow" />
          {index > 0 && (
            <button className="oc-btn" onClick={() => setIndex(index - 1)}>
              上一步
            </button>
          )}
          <button ref={next} className="oc-primary" onClick={() => (last ? onClose() : setIndex(index + 1))}>
            {last ? '开始使用' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  )
}
