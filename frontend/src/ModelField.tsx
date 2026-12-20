import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, RefreshCw } from 'lucide-react'
import { api } from './client'

type Props = {
  service: 'chat' | 'stt' | 'tts'
  base: string
  apiKey: string
  useSavedKey: boolean
  value: string
  placeholder: string
  onChange: (value: string) => void
}

export default function ModelField({
  service,
  base,
  apiKey,
  useSavedKey,
  value,
  placeholder,
  onChange,
}: Props) {
  const id = useId()
  const [models, setModels] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const [active, setActive] = useState(-1)
  const [request, refresh] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const manual = useRef(false)
  const matches = filter
    ? models.filter((name) => name.toLowerCase().includes(filter.toLowerCase()))
    : models.includes(value)
      ? [value, ...models.filter((name) => name !== value)]
      : models

  useEffect(() => {
    const now = manual.current
    manual.current = false
    let stale = false
    setModels([])
    setActive(-1)
    setFilter('')
    setStatus('')
    setLoading(false)
    if (!base) return
    let local = false
    try {
      const url = new URL(base)
      local = ['localhost', '127.0.0.1', '[::1]', 'host.docker.internal'].includes(url.hostname)
    } catch {
      setStatus('请填写完整的服务地址。')
      return
    }
    if (!now && !local && !apiKey && !useSavedKey) return
    const timer = window.setTimeout(
      async () => {
        setLoading(true)
        try {
          const data = await api<{ models: string[] }>('settings/models', {
            service,
            base,
            key: apiKey,
            use_saved_key: useSavedKey,
          })
          if (stale) return
          setModels(data.models)
          if (!data.models.length) setStatus('没有可用模型，请手动填写。')
          else if (now) input.current?.focus()
        } catch (err) {
          if (!stale) setStatus((err as Error).message)
        } finally {
          if (!stale) setLoading(false)
        }
      },
      now ? 0 : 650,
    )
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [service, base, apiKey, useSavedKey, request])

  function choose(name: string) {
    onChange(name)
    setFilter('')
    setActive(-1)
    setOpen(false)
  }
  const visible = open && matches.length > 0
  useEffect(() => {
    if (visible) document.getElementById(id + '-options')?.scrollIntoView({ block: 'nearest' })
  }, [visible, id])

  return (
    <div className="oc-control oc-model">
      <div className="oc-model-title">
        <label htmlFor={id}>模型名称</label>
        <button
          type="button"
          className="oc-link"
          disabled={!base || loading}
          onClick={() => {
            manual.current = true
            refresh((n) => n + 1)
          }}
        >
          <RefreshCw size={13} />
          {loading ? '获取中…' : models.length ? '刷新列表' : '获取模型'}
        </button>
      </div>
      <div className="oc-combo">
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={visible}
          aria-controls={visible ? id + '-options' : undefined}
          aria-activedescendant={visible && active >= 0 ? id + '-' + active : undefined}
          autoComplete="off"
          placeholder={models.length ? '选择或输入模型名称' : placeholder}
          value={value}
          onFocus={() => {
            setFilter('')
            setOpen(true)
          }}
          onClick={() => {
            setFilter('')
            setOpen(true)
          }}
          onBlur={() => {
            setOpen(false)
            setActive(-1)
          }}
          onChange={(e) => {
            onChange(e.target.value)
            setFilter(e.target.value)
            setActive(-1)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              setActive(-1)
              setOpen(false)
            }
            if (e.key === 'Enter' && visible && active >= 0) choose(matches[active])
            if (['ArrowDown', 'ArrowUp'].includes(e.key) && matches.length) {
              e.preventDefault()
              const next =
                e.key === 'ArrowDown'
                  ? (active + 1) % matches.length
                  : active <= 0
                    ? matches.length - 1
                    : active - 1
              setOpen(true)
              setActive(next)
              requestAnimationFrame(() =>
                document.getElementById(id + '-' + next)?.scrollIntoView({ block: 'nearest' }),
              )
            }
          }}
        />
        {models.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="展开模型列表"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              input.current?.focus()
              setFilter('')
              setOpen(!open)
            }}
          >
            <ChevronDown size={16} />
          </button>
        )}
        {visible && (
          <ul role="listbox" id={id + '-options'} aria-label="可用模型">
            {matches.map((model, i) => (
              <li
                key={model}
                id={id + '-' + i}
                role="option"
                aria-selected={value === model}
                className={active === i ? 'active' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(model)}
              >
                {model}
                {value === model && <Check size={15} />}
              </li>
            ))}
          </ul>
        )}
      </div>
      <small role="status">
        {status || (models.length ? `已获取 ${models.length} 个模型，可搜索或手填` : '支持手动填写模型名称')}
      </small>
    </div>
  )
}
