import type { Job } from '../shared'

export type Summary = Omit<Job, 'description'> & {
  stage: string
  saved: number
  salary: string
  degree: string
  department: string
  matched: string[]
  deadline: string
  published: string
  active: number
  updated: string
}
export type Position = Omit<Summary, 'matched'> & Job & { notes: string; detailed: number; keywords: string }
export type Catalog = {
  stages: string[]
  sources: Record<string, string>
  busy: boolean
  running: string
  logs: { source: string; received: number; finished: string; error: string }[]
}
export type Results = { items: Summary[]; total: number; count: number; skills: string[] }
export type Props = {
  onChoose: (job: Job) => void
  mode: 'search' | 'saved' | 'applications'
  resumeText: string
}

export async function request<T>(
  path: string,
  input?: object,
  method = 'POST',
  signal?: AbortSignal,
): Promise<T> {
  const form = input instanceof FormData
  const res = await fetch('/api/jobs/' + path, {
    method: input ? method : 'GET',
    headers: input && !form ? { 'Content-Type': 'application/json' } : undefined,
    body: form ? input : JSON.stringify(input),
    signal,
  })
  const result = await res.json()
  if (!res.ok) throw new Error(typeof result.detail === 'string' ? result.detail : '请检查输入的长度与格式')
  return result
}
