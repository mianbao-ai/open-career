import type { Job } from './shared'

export type Draft = {
  id: string
  title: string
  role?: string
  canInterview: boolean
  company?: string
  version: number
  updated: string
}
export type Snapshot = {
  id: string
  title: string
  text: string
  job: Job | null
  skills: string[]
  projects: { name: string; skills: string[] }[]
}

export async function api<T>(
  path: string,
  body?: object,
  method = body ? 'POST' : 'GET',
  signal?: AbortSignal,
): Promise<T> {
  const form = body instanceof FormData
  const response = await fetch('/api/' + path, {
    method,
    signal,
    headers: body && !form ? { 'Content-Type': 'application/json' } : {},
    body: form ? body : JSON.stringify(body),
  })
  const data = await response.json().catch(() => {
    throw new Error('服务暂时不可用，请检查本机服务状态。')
  })
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '请检查输入内容和长度。')
  return data
}
export function snapshot(id: string) {
  return api<Snapshot>('workspace/drafts/' + id)
}
