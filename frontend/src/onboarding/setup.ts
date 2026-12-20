import { api, type Draft } from '../client'

export type Settings = Record<string, string | boolean>
export type Setup = { model: boolean; resume: boolean }

export const skipKey = 'open-career-onboarding-skipped'
export const tourKey = 'open-career-tour'

export function modelReady(settings: Settings) {
  return !!(settings.base && settings.model && settings.consent)
}

export async function loadSetup(): Promise<Setup> {
  const [settings, drafts] = await Promise.all([api<Settings>('settings'), api<Draft[]>('workspace/drafts')])
  return { model: modelReady(settings), resume: drafts.length > 0 }
}
