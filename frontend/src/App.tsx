import { lazy, Suspense, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { snapshot, type Snapshot } from './client'
import Jobs from './jobs/Jobs'
import RadarPage from './radar/Radar'
import Library from './Library'
import Settings from './Settings'
import Sidebar from './Sidebar'
import type { Job } from './shared'
const Editor = lazy(() => import('./editor/Editor'))
const Interview = lazy(() => import('./interviews/Interview'))

const activeKey = 'open-career-selected-resume'
function go(path: string) {
  location.hash = path
}
function route() {
  return location.hash.slice(1) || 'search'
}

export default function App() {
  const [page, change] = useState(route)
  const [active, set] = useState<Snapshot | null>(null)
  const [target, choose] = useState<Job | null>(null)
  const [error, notify] = useState('')
  const [view, id] = page.split('/')
  useEffect(() => {
    function navigate() {
      notify('')
      change(route())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  async function select(sid: string) {
    if (!sid) {
      set(null)
      localStorage.removeItem(activeKey)
      return
    }
    try {
      const current = await snapshot(sid)
      localStorage.setItem(activeKey, sid)
      set(current)
      return current
    } catch (e) {
      set(null)
      notify((e as Error).message)
    }
  }
  useEffect(() => {
    const current = view === 'edit' || view === 'practice' ? id : localStorage.getItem(activeKey)
    if (current) void select(current)
  }, [page])
  async function practice(sid: string) {
    const current = await select(sid)
    if (!current) return
    if (!current.job) {
      notify('这份简历还没有目标岗位。请在岗位详情点「定制简历」，选择这份简历后开始面试。')
      return
    }
    go('practice/' + sid)
  }
  const tab = view === 'practice' ? 'history' : view === 'edit' || view === 'prepare' ? 'library' : view
  const content = () => {
    if (view === 'edit' && id) return <Editor sessionId={id} key={id} onInterview={() => practice(id)} />
    if (view === 'history' || view === 'practice') {
      if (view === 'practice' && active?.id !== id) return <p className="oc-wrap">正在加载简历…</p>
      return (
        <Interview
          key={page}
          job={active?.job || null}
          resumeText={active?.text || ''}
          resumeTitle={active?.title || ''}
          onBack={() => go(view === 'practice' ? 'edit/' + id : 'library')}
        />
      )
    }
    if (view === 'settings') return <Settings />
    if (view === 'library' || (view === 'prepare' && target))
      return (
        <Library
          key={page + (active?.id || '')}
          job={view === 'prepare' ? target : null}
          active={active}
          edit={(sid) => go('edit/' + sid)}
          select={select}
          interview={practice}
          settings={() => go('settings')}
          back={() => history.back()}
        />
      )
    const jobs = {
      resumeText: active?.text || '',
      onChoose: (job: Job) => {
        choose(job)
        go('prepare')
      },
    }
    if (view === 'radar') return <RadarPage onChoose={jobs.onChoose} active={active} selected={Number(id) || 0} />
    return <Jobs {...jobs} mode={view === 'saved' || view === 'applications' ? view : 'search'} />
  }
  return (
    <div className="oc-shell">
      <Sidebar tab={tab} />
      <main className="oc-content">
        {error && (
          <div className="oc-error" role="alert">
            {error}
            <button className="oc-link" aria-label="关闭提示" onClick={() => notify('')}>
              <X size={16} />
            </button>
          </div>
        )}
        <Suspense fallback={<p className="oc-wrap">正在载入…</p>}>{content()}</Suspense>
      </main>
    </div>
  )
}
