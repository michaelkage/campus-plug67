/* eslint-disable no-hardcoded-colors/no-hardcoded-colors */
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useCampusReducedMotion } from '@/hooks/useCampusReducedMotion'
import { useAuth } from '@/contexts/AuthContext'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  Home, ShoppingBag, MessageCircle, WalletCards, Compass, X,
  CalendarDays, Users, Briefcase, Search, GraduationCap,
  Newspaper, ShieldCheck, BriefcaseBusiness, UserRound, Settings, MoreHorizontal, LogOut,
} from 'lucide-react'

const primaryTabs = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/marketplace', icon: ShoppingBag, label: 'Market' },
  { to: '/chat', icon: MessageCircle, label: 'Chat' },
  { to: '/campus-hub', icon: Compass, label: 'Campus' },
  { to: '/wallet', icon: WalletCards, label: 'Wallet' },
]

const moreLinks = [
  { to: '/rentals', icon: CalendarDays, label: 'Rentals', note: 'Find or offer gear' },
  { to: '/study-pools', icon: Users, label: 'Study Pools', note: 'Learn together' },
  { to: '/gigs', icon: Briefcase, label: 'Skills & Gigs', note: 'Find campus talent' },
  { to: '/lost-found', icon: Search, label: 'Lost & Found', note: 'Reunite with your stuff' },
  { to: '/department', icon: GraduationCap, label: 'Department Plug', note: 'Your classes, attendance and resources' },
  { to: '/timetable', icon: CalendarDays, label: 'Timetable', note: 'Class times, attendance and links' },
  { to: '/news', icon: Newspaper, label: 'Campus News', note: 'What is happening' },
  { to: '/opportunities', icon: BriefcaseBusiness, label: 'Opportunities', note: 'Scholarships, fellowships and internships' },
  { to: '/safe-swap', icon: ShieldCheck, label: 'Safe Swap', note: 'Safer exchanges' },
  { to: '/profile', icon: UserRound, label: 'My Profile', note: 'Your campus identity' },
  { to: '/settings', icon: Settings, label: 'Settings', note: 'Make it yours' },
]

export default function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const { user, profile, signOut } = useAuth()
  const queryClient = useQueryClient()
  const { data: directUnread = 0 } = useQuery({
    queryKey: ['mobile-unread-direct', user?.id],
    enabled: !!user?.id,
    queryFn: async () => { const { count, error } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('receiver_id', user.id).eq('read', false); if (error) throw error; return count || 0 },
    refetchInterval: 30_000,
  })
  const { data: groupUnreadRows = [] } = useQuery({
    queryKey: ['mobile-unread-groups', user?.id],
    enabled: !!user?.id,
    queryFn: async () => { const { data, error } = await supabase.rpc('get_my_group_unread_counts'); if (error) throw error; return data || [] },
    refetchInterval: 30_000,
  })
  const unreadTotal = directUnread + groupUnreadRows.reduce((sum, row) => sum + Number(row.unread_count || 0), 0)
  const moreTriggerRef = useRef(null)
  const moreMenuRef = useRef(null)
  const reduceMotion = useCampusReducedMotion()
  const location = useLocation()
  const moreActive = moreLinks.some(item => location.pathname === item.to || location.pathname.startsWith(item.to + '/'))

  useEffect(() => {
    if (!user?.id) return
    const channel = supabase.channel(`mobile-chat-unread:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => void queryClient.invalidateQueries({ queryKey: ['mobile-unread-direct', user.id] }))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_chat_messages' }, () => void queryClient.invalidateQueries({ queryKey: ['mobile-unread-groups', user.id] }))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_chat_message_reads' }, () => void queryClient.invalidateQueries({ queryKey: ['mobile-unread-groups', user.id] }))
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [queryClient, user?.id])

  useEffect(() => { setMoreOpen(false) }, [location.pathname])

  useEffect(() => {
    if (!moreOpen) return
    const menu = moreMenuRef.current
    const first = menu?.querySelector('a, button')
    first?.focus()
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMoreOpen(false)
        moreTriggerRef.current?.focus()
        return
      }
      if (event.key !== 'Tab' || !menu) return
      const items = [...menu.querySelectorAll('a[href], button:not([disabled])')]
      if (!items.length) return
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault()
        lastItem.focus()
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault()
        firstItem.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [moreOpen])

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-outline-variant bg-surface/95 shadow-none backdrop-blur-xl md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom, 8px)' }} aria-label="Primary navigation">
        <div className="mx-auto flex max-w-lg items-end justify-around px-1 pt-1.5 pb-1">
          {primaryTabs.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to} end={to === '/'} className="min-h-12 min-w-0 flex-1" aria-label={label}>
              {({ isActive }) => (
                <motion.div className="relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1" whileTap={reduceMotion ? undefined : { scale: 0.92 }}>
                  <motion.div className={`relative rounded-md p-2 transition-colors ${isActive ? 'bg-primary/15' : 'bg-transparent'}`} animate={reduceMotion ? undefined : { y: isActive ? -2 : 0 }} transition={{ type: 'spring', stiffness: 420, damping: 24 }}>
                    <Icon size={19} strokeWidth={isActive ? 2.5 : 1.7} className={isActive ? 'text-primary' : 'text-on-surface-variant'} />
                    {label === 'Chat' && unreadTotal > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-error px-1 text-[9px] font-black text-on-error">{unreadTotal > 9 ? '9+' : unreadTotal}</span>}
                    {isActive && <motion.div layoutId="nav-dot" className="absolute -bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-primary" />}
                  </motion.div>
                  <span className={`text-[10px] font-semibold tracking-wide transition-colors ${isActive ? 'text-primary' : 'text-on-surface-variant'}`}>{label}</span>
                </motion.div>
              )}
            </NavLink>
          ))}
          <button type="button" onClick={() => setMoreOpen(value => !value)} aria-expanded={moreOpen} aria-controls="mobile-more-menu" aria-label="More navigation" ref={moreTriggerRef} className="min-h-12 min-w-0 flex-1">
            <motion.div className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1" whileTap={reduceMotion ? undefined : { scale: 0.92 }}>
              <motion.span animate={reduceMotion ? undefined : { rotate: moreOpen ? 90 : 0, y: moreActive ? -2 : 0 }} transition={{ type: 'spring', stiffness: 360, damping: 22 }} className={`rounded-md p-2 ${moreActive || moreOpen ? 'bg-primary/15 text-primary' : 'text-on-surface-variant'}`}>
                {moreOpen ? <X size={19}/> : <MoreHorizontal size={19}/>}
              </motion.span>
              <span className={`text-[10px] font-semibold ${moreActive || moreOpen ? 'text-primary' : 'text-on-surface-variant'}`}>More</span>
            </motion.div>
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {moreOpen && (
          <>
            <motion.button aria-label="Close more navigation" className="fixed inset-0 z-[60] bg-black/55 md:hidden" initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduceMotion ? undefined : { opacity: 0 }} onClick={() => setMoreOpen(false)} />
            <motion.div id="mobile-more-menu" ref={moreMenuRef} role="dialog" aria-modal="true" aria-label="More Campus Plug destinations" className="fixed bottom-[calc(4.8rem+env(safe-area-inset-bottom))] left-3 right-3 z-[61] max-h-[70dvh] overflow-y-auto rounded-2xl border border-outline-variant bg-surface-container p-3 shadow-2xl md:hidden" initial={reduceMotion ? false : { opacity: 0, y: 28, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduceMotion ? undefined : { opacity: 0, y: 18, scale: 0.98 }} transition={{ type: 'spring', stiffness: 360, damping: 30 }}>
              <div className="mb-3 flex items-center justify-between gap-3 px-1">
                <div className="min-w-0"><p className="text-sm font-black">The rest of campus</p><p className="truncate text-xs text-on-surface-variant">{profile?.full_name || user?.email || 'Your account'}</p></div>
                <div className="flex shrink-0 items-center gap-1"><button type="button" onClick={() => { setMoreOpen(false); void signOut() }} className="flex min-h-10 items-center gap-2 rounded-lg border border-error/30 px-3 text-xs font-bold text-error hover:bg-error/10" aria-label="Sign out"><LogOut size={15}/> Sign Out</button><button type="button" onClick={() => setMoreOpen(false)} className="icon-button" aria-label="Close menu"><X size={18}/></button></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {moreLinks.map(({ to, icon: Icon, label, note }, index) => (
                  <motion.div key={to} initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={reduceMotion ? undefined : { opacity: 1, y: 0 }} transition={{ delay: reduceMotion ? 0 : index * 0.025 }}>
                    <Link to={to} onClick={() => setMoreOpen(false)} className={`flex min-h-[76px] items-center gap-2 rounded-xl border p-3 transition-colors ${location.pathname === to ? 'border-primary bg-primary/10' : 'border-outline-variant bg-surface-container-high hover:border-primary/50'}`}>
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon size={17}/></span>
                      <span className="min-w-0"><span className="block truncate text-xs font-bold">{label}</span><span className="mt-0.5 block text-[10px] leading-4 text-on-surface-variant">{note}</span></span>
                    </Link>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
