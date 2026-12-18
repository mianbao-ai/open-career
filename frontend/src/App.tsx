import { lazy, Suspense, useEffect, useState } from 'react'
import { Bookmark, BriefcaseBusiness, FileUser, Headphones, Search, Settings2, X } from 'lucide-react'
import { snapshot, type Snapshot } from './client'
import Jobs from './jobs/Jobs'
import Library from './Library'
import Settings from './Settings'
import type { Job } from './shared'
const Editor = lazy(() => import('./editor/Editor'))
const Interview = lazy(() => import('./interviews/Interview'))

const tabs = [
  ['search', '岗位发现', Search],
  ['saved', '我的收藏', Bookmark],
  ['applications', '投递管理', BriefcaseBusiness],
  ['library', '我的简历', FileUser],
  ['history', '快速面试', Headphones],
  ['settings', '模型设置', Settings2],
] as const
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
          job={view === 'practice' ? active?.job || null : null}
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
    return (
      <Jobs
        mode={view === 'saved' || view === 'applications' ? view : 'search'}
        resumeText={active?.text || ''}
        onChoose={(job) => {
          choose(job)
          go('prepare')
        }}
      />
    )
  }
  return (
    <>
      <header className="oc-nav">
        <a href="#search" className="oc-logo">
          <img src="/bread-logo.svg" width={32} alt="" />
          Open Career
        </a>
        <nav>
          {tabs.map(([key, label, Icon]) => (
            <a key={key} href={'#' + key} aria-current={tab === key ? 'page' : undefined}>
              <Icon size={17} />
              {label}
            </a>
          ))}
        </nav>
      </header>
      {error && (
        <div className="oc-error" role="alert">
          {error}
          <button className="oc-link" onClick={() => notify('')}>
            <X size={16} />
          </button>
        </div>
      )}
      <Suspense fallback={<p className="oc-wrap">正在载入…</p>}>{content()}</Suspense>
    </>
  )
}
