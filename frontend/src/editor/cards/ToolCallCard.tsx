import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, CircleAlert, LoaderCircle } from 'lucide-react'
import type { ToolStep } from '../types'
import './AgentInteractionCards.css'

/** The steps an agent took in one reply, like a coding agent's tool calls. */
export default function ToolCallCard({ steps, live }: { steps: ToolStep[]; live: boolean }) {
  const [open, setOpen] = useState<boolean | null>(null)
  if (!steps.length) return null
  const running = steps.some(step => step.state === 'running')
  const expanded = open ?? (live || running)
  const label = running ? (steps.find(step => step.state === 'running')?.title || '处理中') + '…'
    : `已完成 ${steps.length} 步`
  return (
    <div className="agent-tool-steps">
      <button type="button" className="agent-tool-steps-toggle" aria-expanded={expanded}
        onClick={() => setOpen(!expanded)}>
        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span>{label}</span>
      </button>
      {expanded && (
        <ol>
          {steps.map(step => (
            <li key={step.id} className={step.state}>
              {step.state === 'running' ? <LoaderCircle size={13} className="spin" />
                : step.state === 'error' ? <CircleAlert size={13} /> : <Check size={13} />}
              <span className="title">{step.title}</span>
              {step.summary && <span className="summary">{step.summary}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
