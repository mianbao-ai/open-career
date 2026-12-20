import { useEffect, useRef, useState } from 'react'
import type { AgentMessage, ChangeProposal, ResumeDocument, ResumeGoal, ResumePatch, ResumeSkillId } from './types'

type Session = { resume_document: ResumeDocument; messages: AgentMessage[] }
type Version = { resume_document: ResumeDocument }
type Overrides = Record<string, string | string[]>

function body(data: unknown, method = 'POST'): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
}

async function request(path: string, options?: RequestInit) {
  const response = await fetch(path, options)
  if (!response.ok) {
    const info = await response.json().catch(() => null)
    throw new Error(typeof info?.detail === 'string' ? info.detail : '请求失败，请重试 (' + response.status + ')')
  }
  return response
}

function errorText(reason: unknown) {
  return reason instanceof Error ? reason.message : '操作失败，请重试'
}

const editable = ['basics', 'templateId', 'sectionOrder', 'education', 'projects', 'experiences',
  'research', 'awards', 'skills', 'selfEvaluation', 'languages', 'courses', 'strengths',
  'volunteering', 'interests', 'industryExpertise', 'custom', 'formatting'] as const

function diff(current: ResumeDocument, target: ResumeDocument): ResumePatch[] {
  return editable.filter(key => JSON.stringify(current[key]) !== JSON.stringify(target[key]))
    .map(key => ({ id: 'history-' + key, path: '/' + key, before: current[key],
      ...(target[key] === undefined ? { op: 'remove' as const } :
        current[key] === undefined ? { op: 'add' as const, value: target[key] } :
          { op: 'replace' as const, after: target[key] }) }))
}

const buildResumePrintSnapshot = () => {
  const source = document.querySelector<HTMLElement>('[data-resume-print-root="true"]');
  if (!source) return null;

  const clone = source.cloneNode(true) as HTMLElement;
  // Custom properties live on the preview stack, outside the exported subtree.
  const computed = getComputedStyle(source);
  [
    '--resume-page-width', '--resume-page-height',
    '--resume-page-padding-top', '--resume-page-padding-right',
    '--resume-page-padding-bottom', '--resume-page-padding-left',
    '--resume-body-size', '--resume-body-line-height', '--resume-content-line-height',
  ].forEach((property) => {
    const value = computed.getPropertyValue(property);
    if (value) clone.style.setProperty(property, value);
  });
  clone.classList.remove('overflowing');
  // Pagination is measured in the preview, so keep the measured break points
  // when printing instead of letting Chromium reflow the whole document.
  clone.querySelectorAll<HTMLElement>('.resume-page-break').forEach((element) => {
    element.style.height = '0';
    element.style.margin = '0';
    element.style.padding = '0';
    element.style.breakBefore = 'page';
    element.style.pageBreakBefore = 'always';
  });
  clone.querySelectorAll('.selected').forEach((element) => element.classList.remove('selected'));
  clone.querySelectorAll<HTMLElement>('.resume-editable-text.empty').forEach((element) => {
    element.textContent = '';
  });

  const sourceEditors = Array.from(source.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'));
  const cloneEditors = Array.from(clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'));
  cloneEditors.forEach((editor, index) => {
    const replacement = document.createElement('span');
    replacement.textContent = sourceEditors[index]?.value || '';
    editor.replaceWith(replacement);
  });

  clone.querySelectorAll([
    '.resume-photo:not(.has-photo)',
    '.resume-photo-input',
    '.resume-photo-overlay',
    '.resume-photo-upload-label',
    '.resume-photo-remove',
    '.resume-photo-error',
    '.resume-entry-toolbar',
    '.resume-entry-add-line',
    '.resume-entry-draft',
    '.resume-new-section-divider',
    '.resume-add-row',
    '.resume-row-action',
    '.resume-new-bullet-input',
    '.resume-contact-add',
    '.resume-contact-actions',
    '.resume-contact-remove',
    '.resume-contact-item.is-empty',
  ].join(',')).forEach((element) => element.remove());

  const css = Array.from(document.styleSheets).flatMap((sheet) => {
    try {
      return Array.from(sheet.cssRules, (rule) => rule.cssText);
    } catch {
      return [];
    }
  }).join('\n');

  if (clone.outerHTML.length > 500_000 || css.length > 750_000) return null;
  return { html: clone.outerHTML, css };
};

export function useSession(id: string) {
  const base = '/api/resume-agent/sessions/' + encodeURIComponent(id)
  const [doc, setDoc] = useState<ResumeDocument | null>(null)
  const current = useRef<ResumeDocument | null>(null)
  const [messages, setMessages] = useState<AgentMessage[]>([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(0)
  const [streaming, setStreaming] = useState(false)
  const stream = useRef<AbortController>()
  const queue = useRef(Promise.resolve())
  const undo = useRef<ResumeDocument[]>([])
  const redo = useRef<ResumeDocument[]>([])

  function commit(next: ResumeDocument) {
    current.current = next
    setDoc(next)
  }

  useEffect(() => {
    const abort = new AbortController()
    request(base, { signal: abort.signal }).then(response => response.json())
      .then((session: Session) => {
        if (abort.signal.aborted) return
        commit(session.resume_document)
        setMessages(session.messages)
      }).catch(reason => { if (!abort.signal.aborted) setError(errorText(reason)) })
    return () => { abort.abort(); stream.current?.abort() }
  }, [base])

  // Blur, template changes and proposal acceptance can happen within one frame.
  // Resolve the version immediately before each write, in the same order as the UI.
  function write(change: (before: ResumeDocument) => Promise<Version>, mode: 'edit' | 'undo' | 'redo' | 'goal' = 'edit') {
    setPending(n => n + 1)
    setError('')
    const task = queue.current.catch(() => {}).then(async () => {
      const before = current.current
      if (!before) throw new Error('简历尚未加载')
      const result = await change(before)
      if (mode === 'goal') {
        undo.current = []
        redo.current = []
      } else if (mode === 'undo') {
        undo.current.pop()
        redo.current.push(before)
      } else {
        if (mode === 'redo') redo.current.pop()
        else redo.current = []
        undo.current = [...undo.current.slice(-29), before]
      }
      commit(result.resume_document)
    }).finally(() => setPending(n => n - 1))
    queue.current = task
    task.catch(reason => setError(errorText(reason)))
    return task
  }

  const patch = async (before: ResumeDocument, patches: ResumePatch[]) =>
    (await request(base + '/document', body({ base_version: before.version, patches }, 'PATCH'))).json()

  function updateDocument(patches: ResumePatch[]) {
    return patches.length ? write(before => patch(before, patches)) : Promise.resolve()
  }

  function restore(mode: 'undo' | 'redo') {
    const stack = mode === 'undo' ? undo.current : redo.current
    if (stack.length && !pending) return write(before => patch(before, diff(before, stack[stack.length - 1])), mode)
  }

  function updateGoal(goal: ResumeGoal) {
    return write(async () => {
      const result: Session = await (await request(base + '/goal', body(goal, 'PUT'))).json()
      setMessages(prev => prev.concat(result.messages))
      return result
    }, 'goal')
  }

  function replaceProposal(updated: ChangeProposal) {
    setMessages(prev => prev.map(message => ({
      ...message, proposals: message.proposals?.map(p => p.id === updated.id ? updated : p),
    })))
  }

  const proposalUrl = (p: ChangeProposal) => base + '/proposals/' + encodeURIComponent(p.id)

  function applyProposal(proposal: ChangeProposal, overrides?: Overrides) {
    return write(async before => {
      const payload = { patch_ids: proposal.patches.map(p => p.id), overrides, base_version: before.version }
      const result = await (await request(proposalUrl(proposal) + '/apply', body(payload))).json()
      replaceProposal(result.applied_proposal)
      return result
    })
  }

  async function rejectProposal(proposal: ChangeProposal) {
    const result = await (await request(proposalUrl(proposal) + '/reject', { method: 'POST' })).json()
    replaceProposal(result.proposal)
  }

  async function sendMessage(message: string, options: { skillId?: ResumeSkillId; pageCount?: number } = {}) {
    if (stream.current || !message.trim()) return
    const controller = new AbortController()
    stream.current = controller
    setStreaming(true)
    setError('')
    const created_at = new Date().toISOString()
    const responseId = created_at + '-response'
    const update = (fn: (m: AgentMessage) => AgentMessage) =>
      setMessages(prev => prev.map(m => m.id === responseId ? fn(m) : m))
    try {
      await queue.current
      setMessages(prev => [...prev,
        { id: created_at, role: 'user', content: message.replace(/^\[直接优化模式\]/, ''), created_at },
        { id: responseId, role: 'assistant', content: '', created_at },
      ])
      const response = await request(base + '/chat/stream', {
        ...body({ message, skill_id: options.skillId, page_count: options.pageCount }),
        signal: controller.signal,
      })
      if (!response.body) throw new Error('未收到回复')
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      let finished = false
      while (!finished) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += value
        const chunks = buffer.split(/\r?\n\r?\n/)
        buffer = chunks.pop() || ''
        for (const chunk of chunks) {
          const event = chunk.match(/^event:\s*(.+)$/m)?.[1]
          const data = JSON.parse(chunk.match(/^data:\s*(.+)$/m)?.[1] || '{}')
          if (event === 'error') throw new Error(data.message || '模型请求失败')
          if (event === 'message_delta') update(m => ({ ...m, content: m.content + (data.content || '') }))
          if (event === 'proposal') update(m => ({ ...m, proposals: [...(m.proposals || []), data] }))
          if (event === 'question') update(m => ({ ...m, questions: data.questions }))
          if (event === 'tool_start') update(m => ({ ...m, tools: [...(m.tools || []),
            { id: data.id, name: data.name, title: data.title, state: 'running' }] }))
          if (event === 'tool_end') update(m => ({ ...m, tools: m.tools?.map(t => t.id === data.id
            ? { ...t, state: data.ok ? 'done' : 'error', summary: data.summary } : t) }))
          if (event === 'done') finished = true
        }
      }
      if (!finished) throw new Error('回复中断，请重试')
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(errorText(reason))
        update(m => ({ ...m, content: m.content || '未能完成本次请求。' }))
      }
      throw reason
    } finally {
      controller.abort()
      stream.current = undefined
      setStreaming(false)
    }
  }

  async function download(format: 'pdf' | 'docx') {
    await queue.current
    const snapshot = format === 'pdf' ? buildResumePrintSnapshot() : null
    const response = await request(base + '/export/' + format, snapshot ? body(snapshot) : { method: 'POST' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await response.blob())
    link.download = (current.current?.basics.name || '简历') + '-' + (current.current?.goal?.target_role || '求职') + '.' + format
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return {
    resumeDocument: doc, messages, isLoading: !doc && !error, error, setError, isStreaming: streaming,
    isSavingDocument: !!pending, canUndo: !!undo.current.length, canRedo: !!redo.current.length,
    updateDocument, restore, updateGoal, applyProposal, rejectProposal, sendMessage, download,
    flush: () => queue.current,
  }
}
