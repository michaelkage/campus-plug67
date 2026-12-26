import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bug, Download, Trash2, Pause, Play, Search, X, AlertTriangle, CheckCircle2, Activity } from 'lucide-react'
import { clearDebugEvents, exportDebugBundle, getDebuggerStats, installRuntimeDebugger, isDebugPaused, setDebugPaused, subscribeDebugger } from '@/lib/debugger'
import type { DebugEvent } from '@/lib/debugger'

const levelClass: Record<string, string> = { error: 'text-error bg-error/10 border-error/20', warn: 'text-secondary bg-secondary/10 border-secondary/20', success: 'text-primary bg-primary/10 border-primary/20', trace: 'text-primary bg-primary/5 border-primary/10', info: 'text-on-surface bg-[var(--md-on-surface)]/5 border-[var(--md-outline-variant)]' }
const buttonClass = 'w-9 h-9 rounded-sm border border-[var(--md-outline-variant)] bg-[var(--md-on-surface)]/5 text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] hover:border-[var(--md-primary)]/30 flex items-center justify-center transition-colors'
const labelClass = 'text-[9px] font-black uppercase tracking-[.2em] text-[var(--md-on-surface)]/25 mb-1'

export default function RuntimeDebugger() {
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [events, setEvents] = useState<DebugEvent[]>([])
  const [filter, setFilter] = useState('')
  const [level, setLevel] = useState('all')
  const [selected, setSelected] = useState<DebugEvent | null>(null)
  const [paused, setPaused] = useState(isDebugPaused())
  const [position, setPosition] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('cp-debugger-position') || 'null')
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return saved
    } catch {}
    return { x: Math.max(12, window.innerWidth - 64), y: Math.max(12, window.innerHeight - 72) }
  })
  const dragRef = useRef<{ pointerId: number; dx: number; dy: number; moved: boolean } | null>(null)
  const suppressClickRef = useRef(false)
  const moveLauncher = useCallback((event: PointerEvent) => {
    const drag = dragRef.current
    if (!drag || event.pointerId !== drag.pointerId) return
    const x = Math.min(Math.max(8, event.clientX - drag.dx), Math.max(8, window.innerWidth - 52))
    const y = Math.min(Math.max(8, event.clientY - drag.dy), Math.max(8, window.innerHeight - 52))
    if (Math.abs(x - position.x) + Math.abs(y - position.y) > 3) drag.moved = true
    setPosition({ x, y })
  }, [position.x, position.y])
  const finishDrag = useCallback((event: PointerEvent) => {
    if (!dragRef.current || event.pointerId !== dragRef.current.pointerId) return
    suppressClickRef.current = dragRef.current.moved
    dragRef.current = null
    try { localStorage.setItem('cp-debugger-position', JSON.stringify(position)) } catch {}
  }, [position])
  useEffect(() => {
    // Do not instrument fetch, console, storage, or history during normal use.
    // Install diagnostics only after the developer explicitly reveals the tool.
    if (!enabled) return
    installRuntimeDebugger()
    return subscribeDebugger(setEvents)
  }, [enabled])
  useEffect(() => {
    // Debug mode is deliberately never activated by a URL parameter.
    // Strip legacy ?debug=1 links so they cannot surprise users.
    const params = new URLSearchParams(window.location.search)
    if (params.has('debug')) {
      params.delete('debug')
      const query = params.toString()
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`)
    }
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        setEnabled(value => {
          const next = !value
          if (!next) setOpen(false)
          return next
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open])
  useEffect(() => {
    window.addEventListener('pointermove', moveLauncher)
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', finishDrag)
    return () => {
      window.removeEventListener('pointermove', moveLauncher)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', finishDrag)
    }
  }, [moveLauncher, finishDrag])
  useEffect(() => {
    const clamp = () => setPosition(p => ({
      x: Math.min(p.x, Math.max(8, window.innerWidth - 52)),
      y: Math.min(p.y, Math.max(8, window.innerHeight - 52)),
    }))
    window.addEventListener('resize', clamp)
    return () => window.removeEventListener('resize', clamp)
  }, [])
  const stats = useMemo(() => getDebuggerStats(), [events])
  const visible = useMemo(() => events.filter(e => (level === 'all' || e.level === level) && (!filter || `${e.message} ${e.category} ${JSON.stringify(e.data || {})}`.toLowerCase().includes(filter.toLowerCase()))).slice().reverse(), [events, filter, level])
  if (!enabled) return null
  if (!open) return <button
    onPointerDown={event => {
      dragRef.current = { pointerId: event.pointerId, dx: event.clientX - position.x, dy: event.clientY - position.y, moved: false }
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }}
    onClick={() => {
      if (suppressClickRef.current) { suppressClickRef.current = false; return }
      setOpen(true)
    }}
    title="Runtime debugger — drag to move"
    aria-label="Open movable runtime debugger"
    style={{ left: position.x, top: position.y, touchAction: 'none' }}
    className="fixed z-[100] h-11 w-11 cursor-grab rounded-md border border-[var(--md-primary)]/30 bg-[var(--md-surface)]/95 text-[var(--md-primary)] shadow-lg flex items-center justify-center active:cursor-grabbing hover:scale-105 transition-transform"
  ><Bug size={19} />{stats.errors > 0 && <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-error text-[9px] font-black text-on-error flex items-center justify-center">{stats.errors > 99 ? '99+' : stats.errors}</span>}</button>
  return <div className="pointer-events-none fixed inset-0 z-[200] p-2 sm:p-5">
    <section className="pointer-events-auto absolute bottom-2 left-2 right-2 h-[58dvh] max-h-[680px] rounded-md overflow-hidden border border-[var(--md-outline-variant)] bg-[var(--md-surface)] shadow-xl flex flex-col text-[var(--md-on-surface)] sm:bottom-4 sm:left-auto sm:right-4 sm:top-4 sm:h-auto sm:max-h-none sm:w-[min(58vw,900px)]">
      <header className="shrink-0 border-b border-[var(--md-outline-variant)] px-4 py-3 flex flex-wrap items-center gap-3 bg-[var(--md-surface-container-high)]/95">
        <div className="flex items-center gap-2"><div className="w-9 h-9 rounded-md bg-[var(--md-primary)]/10 border border-primary/20 flex items-center justify-center text-[var(--md-primary)]"><Bug size={18} /></div><div><div className="font-black tracking-tight">Runtime Debugger</div><div className="text-[10px] uppercase tracking-widest text-[var(--md-on-surface-variant)]">CampusPlug diagnostic console</div></div></div>
        <div className="flex gap-2 ml-auto text-[11px] font-mono"><span className="px-2 py-1 rounded-sm border border-[var(--md-outline-variant)] bg-[var(--md-on-surface)]/5">{stats.total} events</span><span className="px-2 py-1 rounded-sm border border-error/20 text-error">{stats.errors} errors</span><span className="px-2 py-1 rounded-sm border border-secondary/20 text-secondary">{stats.warnings} warnings</span></div>
        <div className="flex items-center gap-1 w-full sm:w-auto"><button onClick={() => { const v = !paused; setPaused(v); setDebugPaused(v) }} className={buttonClass} title={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button><button onClick={exportDebugBundle} className={buttonClass} title="Export diagnostic bundle"><Download size={15} /></button><button onClick={() => { if (confirm('Clear all debugger events?')) clearDebugEvents() }} className={buttonClass} title="Clear logs"><Trash2 size={15} /></button><button onClick={() => setOpen(false)} className={buttonClass} title="Close"><X size={16} /></button></div>
      </header>
      <div className="shrink-0 border-b border-[var(--md-outline-variant)] px-4 py-3 flex flex-wrap gap-2"><div className="relative flex-1 min-w-[220px]"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]" /><input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search messages, categories, metadata…" className="w-full h-9 rounded-sm border border-[var(--md-outline-variant)] bg-[var(--md-on-surface)]/5 pl-9 pr-3 text-xs outline-none focus:border-[var(--md-primary)]/40" /></div>{['all', 'error', 'warn', 'success', 'info', 'trace'].map(x => <button key={x} onClick={() => setLevel(x)} className={`px-3 h-9 rounded-sm border text-[11px] font-bold capitalize ${level === x ? 'border-[var(--md-primary)]/40 bg-[var(--md-primary)]/10 text-[var(--md-primary)]' : 'border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)]'}`}>{x}</button>)}</div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(320px,40%)] min-h-0 flex-1">
        <div className="min-h-0 overflow-auto divide-y divide-[var(--md-outline-variant)]">{visible.length === 0 ? <div className="h-full flex items-center justify-center text-[var(--md-on-surface)]/25 text-sm"><Activity size={18} className="mr-2" />No matching events</div> : visible.map(e => <button key={e.id} onClick={() => setSelected(e)} className="w-full text-left px-4 py-3 hover:bg-[var(--md-on-surface)]/5 transition-colors grid grid-cols-[80px_62px_1fr_auto] gap-3 items-start font-mono text-[11px]"><span className="text-[var(--md-on-surface)]/25">{new Date(e.ts).toLocaleTimeString()}</span><span className={`px-1.5 py-0.5 rounded border text-center uppercase text-[9px] font-black ${levelClass[e.level] || levelClass.info}`}>{e.level}</span><span className="min-w-0"><span className="block text-[var(--md-on-surface)]/80 truncate">{e.message}</span><span className="block text-[var(--md-on-surface)]/25 truncate mt-0.5">{e.category}{e.traceId ? ` · ${e.traceId}` : ''}</span></span><span className="text-[var(--md-on-surface)]/20">{e.durationMs != null ? `${e.durationMs}ms` : ''}</span></button>)}</div>
        <aside className="border-t lg:border-t-0 lg:border-l border-[var(--md-outline-variant)] min-h-0 overflow-auto bg-[var(--md-surface-container-high)]">{selected ? <div className="p-4 space-y-4"><div className="flex items-start gap-3"><div className={`w-9 h-9 rounded-sm border flex items-center justify-center ${levelClass[selected.level]}`}>{selected.level === 'error' ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />}</div><div className="min-w-0"><div className="font-bold text-sm break-words">{selected.message}</div><div className="text-[10px] text-[var(--md-on-surface-variant)] font-mono mt-1">{selected.ts} · {selected.category}{selected.durationMs != null ? ` · ${selected.durationMs}ms` : ''}</div></div></div>{selected.traceId && <div><div className={labelClass}>Trace</div><code className="text-xs text-[var(--md-primary)] break-all">{selected.traceId}</code></div>}<div><div className={labelClass}>Event data</div><pre className="text-[10px] leading-5 text-[var(--md-on-surface)]/70 whitespace-pre-wrap break-words bg-[var(--md-surface-container)] rounded-md p-3 border border-[var(--md-outline-variant)]">{JSON.stringify(selected.data || {}, null, 2)}</pre></div><button onClick={() => setSelected(null)} className="text-xs text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]">Close details</button></div> : <div className="p-5 text-sm text-[var(--md-on-surface)]/25">Select an event to inspect its sanitized metadata and trace ID.</div>}</aside>
      </div>
      <footer className="shrink-0 border-t border-[var(--md-outline-variant)] px-4 py-2 text-[10px] text-[var(--md-on-surface)]/25 flex flex-wrap gap-4"><span>Persisted locally: last 800 events</span><span>Runtime buffer: 1500 events</span><span>Ctrl/Cmd + Shift + D toggles</span><span className="ml-auto">Auth tokens, cookies and request bodies are never stored</span></footer>
    </section>
  </div>
}
