import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight, Bookmark, BriefcaseBusiness, FileUser, Headphones, Layers, Menu, PanelLeftClose, PanelLeftOpen,
  Radar, Search, Settings2, X, type LucideIcon,
} from 'lucide-react'

const preference = 'open-career-sidebar-collapsed'
const narrow = window.matchMedia('(max-width: 1023px)')
const stages = [
  {
    label: '准备',
    links: [
      ['library', '我的简历', FileUser],
      ['history', '快速面试', Headphones],
    ],
  },
  {
    label: '情报收集',
    links: [
      ['search', '岗位发现', Search],
      ['radar', '岗位雷达', Radar],
      ['saved', '我的收藏', Bookmark],
    ],
  },
  { label: '进度管理', links: [['applications', '投递管理', BriefcaseBusiness]] },
] as const

export default function Sidebar({ tab }: { tab: string }) {
  const [mobile, setMobile] = useState(narrow.matches)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(preference) === 'true')
  const drawer = useRef<HTMLDialogElement>(null)
  const compact = !mobile && collapsed

  useEffect(() => {
    const resize = () => setMobile(narrow.matches)
    const close = () => drawer.current?.close()
    narrow.addEventListener('change', resize)
    window.addEventListener('hashchange', close)
    return () => {
      narrow.removeEventListener('change', resize)
      window.removeEventListener('hashchange', close)
    }
  }, [])

  function toggle() {
    if (mobile) return drawer.current?.close()
    localStorage.setItem(preference, String(!collapsed))
    setCollapsed(!collapsed)
  }

  function link(key: string, label: string, Icon: LucideIcon) {
    return (
      <a
        key={key}
        href={'#' + key}
        aria-label={label}
        aria-current={tab === key ? 'page' : undefined}
        title={compact ? label : undefined}
        onClick={() => drawer.current?.close()}
      >
        <Icon size={18} aria-hidden="true" />
        {!compact && label}
      </a>
    )
  }

  const logo = (
    <a href="#search" className="oc-logo" aria-label="Open Career" onClick={() => drawer.current?.close()}>
      <img src="/bread-logo.svg" width={28} height={28} alt="" />
      {!compact && 'Open Career'}
    </a>
  )
  const action = mobile ? '关闭导航' : compact ? '展开侧边栏' : '折叠侧边栏'
  const ToggleIcon = mobile ? X : compact ? PanelLeftOpen : PanelLeftClose
  const sidebar = (
    <div className="oc-sidebar" data-compact={compact}>
      <div className="oc-sidebar-head">
        {logo}
        <button
          className="oc-nav-toggle"
          aria-label={action}
          title={action}
          aria-expanded={mobile ? undefined : !compact}
          aria-controls="oc-navigation"
          onClick={toggle}
        >
          <ToggleIcon size={18} />
        </button>
      </div>
      <nav id="oc-navigation" aria-label="主导航">
        {stages.map(({ label, links }) => (
          <div key={label} className="oc-nav-group" role="group" aria-label={label}>
            {!compact && <span>{label}</span>}
            {links.map(([key, name, Icon]) => link(key, name, Icon))}
          </div>
        ))}
        <div className="oc-nav-footer">
          <a
            className="oc-pro"
            href="https://mianbaolab.com/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="专业版"
            aria-description="在新标签页打开面包面试官网"
            title="专业版 · 面包面试（在新标签页打开）"
            onClick={() => drawer.current?.close()}
          >
            <Layers size={18} aria-hidden="true" />
            {!compact && <>专业版<ArrowUpRight size={16} aria-hidden="true" /></>}
          </a>
          {link('settings', '模型设置', Settings2)}
        </div>
      </nav>
    </div>
  )

  if (!mobile) return <aside className="oc-rail">{sidebar}</aside>
  return (
    <>
      <header className="oc-topbar">
        <button
          className="oc-nav-toggle"
          aria-label="打开导航"
          aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu size={21} />
        </button>
        {logo}
      </header>
      <dialog
        ref={drawer}
        className="oc-drawer"
        aria-label="导航菜单"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
      >
        {sidebar}
      </dialog>
    </>
  )
}
