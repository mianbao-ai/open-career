import { useEffect, useState } from 'react'
import { Check, LoaderCircle } from 'lucide-react'

export type Progress = {
  stage: 0 | 1 | 2
  chars?: number
  sections?: string[]
  fallback?: boolean
  startedAt: number
}

const SECTIONS: [RegExp, string][] = [
  [/教育|学历/, '教育经历'],
  [/实习/, '实习经历'],
  [/工作经[历验]|职业经历/, '工作经历'],
  [/项目/, '项目经历'],
  [/科研|研究经历|论文/, '科研经历'],
  [/技能|技术栈/, '技能'],
  [/获奖|荣誉|奖项/, '获奖'],
  [/证书|资格/, '证书'],
  [/校园|社团|学生工作/, '校园经历'],
  [/志愿/, '志愿经历'],
  [/语言能力|外语/, '语言'],
  [/自我评价|个人简介|个人总结/, '自我评价'],
]

/** Section headings found in the uploaded text: short lines that name a section. */
export function findSections(text: string) {
  const heads = text.split(/\n/).map(line => line.trim()).filter(line => line && line.length <= 14)
  return SECTIONS.filter(([pattern]) => heads.some(line => pattern.test(line))).map(([, name]) => name)
}

function Elapsed({ since }: { since: number }) {
  const [now, tick] = useState(Date.now())
  useEffect(() => {
    const id = window.setInterval(() => tick(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return <span className="oc-progress-time">已用 {Math.max(0, Math.round((now - since) / 1000))} 秒</span>
}

/** What happens while an uploaded resume becomes an editable one, step by step. */
export default function ImportProgress({ progress }: { progress: Progress }) {
  const { stage, chars, sections = [], fallback } = progress
  const steps = [
    { title: '读取文件', detail: chars ? `读到 ${chars.toLocaleString()} 字` : '正在提取文字…' },
    {
      title: fallback ? '本地解析' : 'AI 整理成结构化简历',
      detail: fallback ? 'AI 整理没有成功，改用本地规则解析' : '把每段经历拆成时间、角色和要点',
    },
    { title: '打开编辑器', detail: '' },
  ]
  return (
    <div className="oc-progress" role="status" aria-live="polite">
      <ol>
        {steps.map((step, index) => {
          const state = index < stage ? 'done' : index === stage ? 'running' : 'todo'
          return (
            <li key={step.title} data-state={state}>
              <span className="oc-progress-icon">
                {state === 'done' ? <Check size={14} /> : state === 'running' ? <LoaderCircle size={14} className="oc-spin" /> : null}
              </span>
              <div>
                <strong>{step.title}</strong>
                {state !== 'todo' && step.detail && <small>{step.detail}</small>}
                {index === 0 && stage > 0 && sections.length > 0 && (
                  <div className="oc-progress-chips">
                    {sections.map((name, i) => (
                      <span key={name} style={{ animationDelay: `${i * 120}ms` }}>{name}</span>
                    ))}
                  </div>
                )}
                {index === 1 && state === 'running' && (
                  <>
                    <div className="oc-progress-bar"><i /></div>
                    <Elapsed since={progress.startedAt} />
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
