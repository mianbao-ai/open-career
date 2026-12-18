import { useState } from 'react'
import { Check, FileDiff, X } from 'lucide-react'
import type { ChangeProposal, ResumeTemplateId } from '../types'
import { proposalTextOverrides, proposalToCompareCard } from './proposalAdapter'
import './AgentInteractionCards.css'

type Props = {
  proposal: ChangeProposal
  templateId?: ResumeTemplateId
  disabled: boolean
  onAccept: (p: ChangeProposal, edits?: Record<string, string | string[]>) => Promise<void>
  onReject: (p: ChangeProposal) => Promise<void>
}

export default function ProposalReviewCard({ proposal, templateId, disabled, onAccept, onReject }: Props) {
  const card = proposalToCompareCard(proposal, templateId)
  const [excluded, setExcluded] = useState<string[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const selected = { ...proposal, patches: proposal.patches.filter(p => !excluded.includes(p.id)) }
  const done = proposal.status !== 'pending'
  const locked = done || disabled || saving
  async function submit(accept: boolean) {
    setSaving(true)
    setError('')
    try {
      if (accept) await onAccept(selected, proposalTextOverrides(selected, draft))
      else await onReject(proposal)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存失败')
    } finally { setSaving(false) }
  }
  return <article className="agent-action-card">
    <div className="agent-action-card-heading">
      <FileDiff size={16}/>
      <div className="agent-action-card-heading-copy"><h3 title={card.title}>{card.title}</h3></div>
      <span className="agent-action-card-status">{card.statusLabel}</span>
    </div>
    <p className="agent-action-card-hint">{card.rationale}</p>
    {card.changes.map(change => (
      <div key={change.id} className="agent-compare-stack">
        <label className="agent-compare-label">
          {!done && <input type="checkbox" checked={!excluded.includes(change.id)} disabled={locked}
            onChange={event => setExcluded(event.target.checked ? excluded.filter(id => id !== change.id) : [...excluded, change.id])} />}
          {change.label}
        </label>
        <div className="agent-compare-block original"><span>原文</span><p>{change.before}</p></div>
        <div className="agent-compare-block suggested"><span>建议</span><p>{change.proposed}</p></div>
        {!done && change.editKind && <label className="agent-compare-own">
          <span>我的版本 <small>留空则采用建议{change.editKind === 'lines' && '，每行一条'}</small></span>
          <textarea value={draft[change.id] || ''} placeholder={change.draftValue}
            disabled={locked || excluded.includes(change.id)}
            onChange={e => setDraft({...draft, [change.id]: e.target.value})}/>
        </label>}
      </div>
    ))}
    {card.risk && <p className="agent-action-card-risk">{card.risk}</p>}
    {error && <p className="agent-action-card-error" role="alert">{error}</p>}
    {!done && <div className="agent-action-card-actions">
      <button className="primary" disabled={locked || !selected.patches.length} onClick={() => void submit(true)}><Check size={14}/>采纳所选 {selected.patches.length} 项</button>
      <button className="quiet" disabled={locked} onClick={() => void submit(false)}><X size={14}/>不修改</button>
    </div>}
  </article>
}
