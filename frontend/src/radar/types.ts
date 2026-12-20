import type { Results, Summary } from '../jobs/client'

export const subscriptions = 'radar/subscriptions'
export type Opportunity = Summary & { unread: number; subscriptions: string }
export type InboxPage = Omit<Results, 'items'> & { items: Opportunity[]; unread: number; all: number }

export type RadarRule = {
  id: number
  name: string
  q: string
  city: string
  kind: string
  source: string
  hours: number
  enabled: number
  pending: number
  last_run: string
  next_run: string
  last_new: number
  batch: number
  unread: number
  error: string
}
