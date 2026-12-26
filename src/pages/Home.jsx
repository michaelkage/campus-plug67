import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { useCampusReducedMotion } from '@/hooks/useCampusReducedMotion'
import {
  ArrowDownToLine, ArrowRight, Bell, CalendarDays, CheckCircle2,
  ClipboardList, Flame, GraduationCap, MessageCircle, Package, Plus, MapPin, Clock3, ExternalLink,
  ShieldCheck, ShoppingBag, Sparkles, TrendingUp, WalletCards, Zap,
} from 'lucide-react'
import { supabase, formatNaira, timeAgo } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useRealtimeTable } from '@/hooks/useRealtime'
import { useStreak } from '@/components/ui/StreakWidget'
import { CampusTicker } from '@/components/ui/DemandEngine'
import { TierBadge } from '@/components/ui/TierSystem'
import { StreakWidget } from '@/components/ui/StreakWidget'
import { useStudentWorkspace } from '@/features/workspace/useStudentWorkspace'
import { buildWorkspaceActions } from '@/features/workspace/workspaceModel'

function safeExternalUrl(value) {
  if (!value || typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

function SectionHeading({ title, to, label = 'View all' }) {
  return <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-sm font-bold">{title}</h2>{to && <Link to={to} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">{label}<ArrowRight size={12}/></Link>}</div>
}

function MetricCard({ label, value, detail, icon: Icon, href }) {
  const reduceMotion = useCampusReducedMotion()
  const content = <motion.div whileHover={reduceMotion ? undefined : { y: -4, scale: 1.015 }} whileTap={reduceMotion ? undefined : { scale: .985 }} transition={{ type: 'spring', stiffness: 360, damping: 24 }} className="group h-full rounded-xl border border-outline-variant bg-surface-container-high p-4 transition-colors hover:border-primary/45 sm:p-5"><div className="mb-3 flex items-center justify-between gap-2"><span className="text-[10px] font-bold uppercase tracking-wider text-on-surface/55">{label}</span><motion.span whileHover={reduceMotion ? undefined : { rotate: 12, scale: 1.12 }} className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary"><Icon size={17}/></motion.span></div><div className="font-mono text-xl font-black tracking-tight sm:text-2xl">{value}</div>{detail && <p className="mt-1 text-[11px] text-on-surface/50">{detail}</p>}</motion.div>
  return href ? <Link to={href} className="block h-full">{content}</Link> : content
}

const statusLabel = status => ({
  pending:'Awaiting payment or confirmation', locked:'Funds held in escrow',
  meetup_initiated:'Handoff in progress', release_requested:'Awaiting buyer inspection',
  disputed:'Dispute under review', completed:'Transaction marked completed',
  released:'Funds released', cancelled:'Cancelled',
}[status] || String(status || 'In progress').replaceAll('_',' '))

export default function Home() {
  const { profile, user } = useAuth()
  const reduceMotion = useCampusReducedMotion()
  const queryClient = useQueryClient()
  const [feedItems, setFeedItems] = useState([])
  useStreak()
  const currentUniversity = profile?.university ?? null
  const workspaceQuery = useStudentWorkspace(user?.id)
  const workspace = workspaceQuery.data
  const todayRange = useMemo(() => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    return { start: start.toISOString(), end: end.toISOString(), key: start.toLocaleDateString('en-CA') }
  }, [])
  const { data: todayClasses = [], isLoading: classesLoading, isError: classesError, refetch: refetchClasses } = useQuery({
    queryKey: ['student-today-classes', currentUniversity, todayRange.key],
    enabled: Boolean(currentUniversity),
    queryFn: async () => {
      const { data, error } = await supabase.from('academic_class_sessions')
        .select('id,university,course_code,title,starts_at,ends_at,venue,attendance_required,attendance_notes,attendance_url,class_url,drive_url,materials_url,verification_status,status')
        .gte('starts_at', todayRange.start)
        .lt('starts_at', todayRange.end)
        .eq('status', 'scheduled')
        .order('starts_at', { ascending: true })
        .limit(20)
      if (error) throw error
      return (data || []).filter(item => item.university === currentUniversity)
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
  const upcomingRange = useMemo(() => {
    const now = new Date()
    const end = new Date(now)
    end.setDate(end.getDate() + 7)
    return { start: now.toISOString(), end: end.toISOString(), key: now.toLocaleDateString('en-CA') }
  }, [])
  const { data: upcomingClasses = [], isLoading: upcomingLoading, isError: upcomingError, refetch: refetchUpcoming } = useQuery({
    queryKey: ['student-upcoming-classes', currentUniversity, upcomingRange.key],
    enabled: Boolean(currentUniversity),
    queryFn: async () => {
      const { data, error } = await supabase.from('academic_class_sessions')
        .select('id,university,course_code,title,starts_at,ends_at,venue,attendance_required,attendance_notes,attendance_url,class_url,drive_url,materials_url,verification_status,status')
        .gte('starts_at', upcomingRange.start)
        .lt('starts_at', upcomingRange.end)
        .eq('status', 'scheduled')
        .order('starts_at', { ascending: true })
        .limit(30)
      if (error) throw error
      return (data || []).filter(item => item.university === currentUniversity)
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
  const requiredAttendanceCount = upcomingClasses.filter(item => item.attendance_required).length

  const actions = useMemo(() => workspace && user?.id
    ? buildWorkspaceActions(user.id, workspace.activeTransactions, workspace.bookings, workspace.rentals)
    : [], [workspace, user?.id])

  const { data: initialFeed = [] } = useQuery({
    queryKey: ['activity-feed', currentUniversity],
    enabled: Boolean(currentUniversity),
    queryFn: async () => {
      const { data, error } = await supabase.from('activity_feed').select('*')
        .eq('university', currentUniversity).order('created_at', { ascending: false }).limit(20)
      if (error) throw error
      return data || []
    },
    staleTime: 30_000,
  })
  useEffect(() => { setFeedItems(initialFeed) }, [initialFeed])
  useRealtimeTable({
    table: 'activity_feed', batchMs: 250,
    onInsert: incoming => {
      const items = Array.isArray(incoming) ? incoming : [incoming]
      setFeedItems(previous => {
        const seen = new Set(previous.map(row => row.id))
        const fresh = []
        for (let index = items.length - 1; index >= 0; index--) {
          const row = items[index]
          if (row?.id && !seen.has(row.id) && (!currentUniversity || row.university === currentUniversity)) {
            seen.add(row.id)
            fresh.push(row)
          }
        }
        return [...fresh, ...previous].slice(0, 30)
      })
    },
  })

  const { data: campusStats } = useQuery({
    queryKey: ['workspace-campus-stats', currentUniversity],
    enabled: Boolean(currentUniversity),
    queryFn: async () => {
      const [listings, trending] = await Promise.all([
        supabase.from('listings').select('id', { count:'exact', head:true })
          .eq('status','active').eq('university',currentUniversity),
        supabase.from('trending_listings').select('listing_id', { count:'exact', head:true }),
      ])
      if (listings.error) throw listings.error
      if (trending.error) throw trending.error
      return { activeListings:listings.count ?? 0, trendingCount:trending.count ?? 0 }
    },
    staleTime: 60_000,
  })

  const { data: recentListings = [] } = useQuery({
    queryKey: ['workspace-recent-listings', currentUniversity],
    enabled: Boolean(currentUniversity),
    queryFn: async () => {
      const { data, error } = await supabase.from('listings')
        .select('id,title,price,images,category,hostel,created_at,profiles!listings_seller_id_fkey(full_name,tier)')
        .eq('status','active').eq('university',currentUniversity)
        .order('created_at',{ascending:false}).limit(4)
      if (error) throw error
      return data || []
    },
    staleTime: 60_000,
  })

  const { data: trendingListings = [] } = useQuery({
    queryKey: ['workspace-trending', currentUniversity],
    enabled: Boolean(currentUniversity),
    queryFn: async () => {
      const { data, error } = await supabase.from('trending_listings')
        .select('listing_id,views_1h,score,listings(id,title,price,images,category,university)')
        .order('score',{ascending:false}).limit(12)
      if (error) throw error
      return (data || []).filter(item => item.listings?.university === currentUniversity).slice(0,3)
    },
    staleTime: 120_000,
  })

  const { data: departments = [] } = useQuery({
    queryKey: ['department-leaderboard', currentUniversity],
    enabled: Boolean(currentUniversity),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_department_leaderboard',{p_university:currentUniversity})
      if (error) throw error
      return data || []
    },
    staleTime: 300_000,
  })

  useEffect(() => {
    if (!user?.id) return
    const tables = ['transactions','gig_bookings','gear_rentals','notifications','messages','profiles']
    const channel = supabase.channel(`student-workspace:${user.id}`)
    tables.forEach(table => {
      channel.on('postgres_changes',{event:'*',schema:'public',table},() => {
        void queryClient.invalidateQueries({queryKey:['workspace','overview',user.id]})
      })
    })
    channel.subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [queryClient,user?.id])

  const statCards = [
    {label:'Campus Wallet',value:workspace?.walletBalanceKobo == null ? '—' : formatNaira(workspace.walletBalanceKobo),detail:'Available balance',icon:WalletCards,href:'/wallet'},
    {label:'PlugScore',value:workspace?.plugScore ?? '—',detail:'Your campus reputation',icon:Zap,href:'/profile'},
    {label:'Active listings',value:workspaceQuery.isLoading ? '…' : workspace?.activeListingCount ?? 0,detail:'Items you are selling',icon:Package,href:'/marketplace?tab=my-listings'},
    {label:'Open purchases',value:workspaceQuery.isLoading ? '…' : workspace?.pendingPurchasesCount ?? 0,detail:'Buyer-side transactions',icon:ShoppingBag,href:'/marketplace'},
    {label:'Open sales',value:workspaceQuery.isLoading ? '…' : workspace?.pendingSalesCount ?? 0,detail:'Seller-side transactions',icon:TrendingUp,href:'/marketplace?tab=my-listings'},
  ]

  return <div className="mx-auto max-w-7xl space-y-7 px-4 py-6 sm:py-8">
    <motion.section initial={reduceMotion ? false : {opacity:0,y:14}} animate={reduceMotion ? undefined : {opacity:1,y:0}} transition={{duration:.45,ease:"easeOut"}} className="relative overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-high p-5 sm:p-7">
      <div className="cyber-grid absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent)]"/><motion.div aria-hidden="true" className="pointer-events-none absolute right-5 top-5 hidden select-none text-5xl opacity-20 sm:block" animate={reduceMotion ? undefined : {y:[0,-9,0],rotate:[0,7,0]}} transition={{duration:5,repeat:Infinity,ease:"easeInOut"}}>⚡</motion.div>
      <div className="relative z-10">
        <div className="mb-2 flex flex-wrap items-center gap-2"><p className="section-label">Your campus workspace</p>{profile?.tier && <TierBadge tier={profile.tier} size="xs"/>}<span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary"><Sparkles size={11}/> Campus mode: ON</span></div>
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Welcome back, {profile?.full_name?.split(' ')[0] || 'Student'}.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-on-surface/65">{profile?.university ? `Your ${profile.university} activity, transactions and campus services in one place. ${campusStats?.activeListings ?? '—'} listings are currently active on campus.` : 'Your transactions, services and campus activity in one place.'}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/marketplace" className="btn-primary inline-flex items-center gap-2 rounded-lg text-sm shadow-lg shadow-primary/10"><ShoppingBag size={14}/>Browse marketplace</Link>
          <Link to="/marketplace?action=create" className="btn-secondary inline-flex items-center gap-2 text-sm"><Plus size={14}/>List an item</Link>
          <Link to="/gigs" className="btn-secondary inline-flex items-center gap-2 text-sm"><Zap size={14}/>Offer a service</Link>
          <Link to="/wallet" className="btn-secondary inline-flex items-center gap-2 text-sm"><ArrowDownToLine size={14}/>Fund wallet</Link>
          <Link to="/timetable" className="btn-secondary inline-flex items-center gap-2 text-sm"><CalendarDays size={14}/>Class timetable</Link>
        </div>
      </div>
    </motion.section>

    {profile?.university && <section className="rounded-md border border-outline-variant bg-surface-container-high p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div><p className="section-label">Your day</p><h2 className="mt-1 text-lg font-black">Today's classes</h2><p className="mt-1 text-xs text-on-surface-variant">{new Date().toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
        <Link to="/timetable" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Full timetable <ArrowRight size={12}/></Link>
      </div>
      {classesLoading ? <div className="space-y-2" aria-label="Loading today's classes"><div className="skeleton h-16 w-full"/><div className="skeleton h-16 w-full"/></div>
        : classesError ? <div role="alert" className="rounded-md border border-error/20 bg-error/5 p-4 text-sm text-error">Today's classes could not load. <button className="ml-1 underline" onClick={() => void refetchClasses()}>Try again</button></div>
        : todayClasses.length === 0 ? <div className="rounded-md bg-surface-container p-4 text-sm text-on-surface-variant"><p className="font-semibold text-on-surface">No classes scheduled today.</p><p className="mt-1 text-xs">Enjoy the breathing room. Check your timetable for upcoming sessions.</p></div>
        : <div className="grid gap-2 md:grid-cols-2">{todayClasses.slice(0, 6).map(item => {
          const classUrl = safeExternalUrl(item.class_url) || safeExternalUrl(item.attendance_url) || safeExternalUrl(item.drive_url) || safeExternalUrl(item.materials_url)
          return <article key={item.id} className="flex min-w-0 items-start gap-3 rounded-md border border-outline-variant bg-surface-container p-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-sm bg-primary/10 text-primary"><CalendarDays size={17}/></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[10px] font-bold text-primary">{item.course_code}</span><span className={`rounded-sm px-1.5 py-0.5 text-[9px] font-bold uppercase ${item.verification_status === 'confirmed' ? 'bg-primary/10 text-primary' : 'bg-amber-400/10 text-amber-300'}`}>{item.verification_status || 'provisional'}</span></div>
              <h3 className="mt-1 truncate text-sm font-bold">{item.title}</h3>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-on-surface/55"><span className="inline-flex items-center gap-1"><Clock3 size={12}/>{new Date(item.starts_at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}{item.ends_at ? ` – ${new Date(item.ends_at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}` : ''}</span>{item.venue && <span className="inline-flex items-center gap-1"><MapPin size={12}/>{item.venue}</span>}</p>
              {item.attendance_required && <p className="mt-1 text-[10px] font-semibold text-amber-300">Attendance required</p>}
            </div>
            {classUrl && <a href={classUrl} target="_blank" rel="noreferrer" aria-label={`Open class resources for ${item.course_code}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-outline-variant text-primary hover:bg-primary/10"><ExternalLink size={15}/></a>}
          </article>
        })}</div>}
    </section>}

    {profile?.university && <section className="rounded-md border border-outline-variant bg-surface-container-high p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><p className="section-label">Plan ahead</p><h2 className="mt-1 text-lg font-black">Coming up this week</h2><p className="mt-1 text-xs text-on-surface-variant">Your next seven days of classes, refreshed automatically.</p></div>
        <div className="flex items-center gap-2">
          {requiredAttendanceCount > 0 && <span className="rounded-sm bg-amber-400/10 px-2 py-1 text-[10px] font-bold text-amber-300">{requiredAttendanceCount} attendance {requiredAttendanceCount === 1 ? 'requirement' : 'requirements'}</span>}
          <Link to="/timetable" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">Timetable <ArrowRight size={12}/></Link>
        </div>
      </div>
      {upcomingLoading ? <div className="space-y-2" aria-label="Loading upcoming classes"><div className="skeleton h-14 w-full"/><div className="skeleton h-14 w-full"/></div>
        : upcomingError ? <div role="alert" className="rounded-md border border-error/20 bg-error/5 p-4 text-sm text-error">Your upcoming classes could not load. <button className="ml-1 underline" onClick={() => void refetchUpcoming()}>Try again</button></div>
        : upcomingClasses.length === 0 ? <div className="rounded-md bg-surface-container p-4 text-sm text-on-surface-variant"><p className="font-semibold text-on-surface">Nothing scheduled in the next seven days.</p><p className="mt-1 text-xs">If your class group shares an updated timetable, add it to Campus Plug to keep this view current.</p></div>
        : <div className="space-y-2">{upcomingClasses.slice(0, 8).map(item => {
          const attendanceUrl = safeExternalUrl(item.attendance_url)
          const resourceUrl = attendanceUrl || safeExternalUrl(item.class_url) || safeExternalUrl(item.drive_url) || safeExternalUrl(item.materials_url)
          const starts = new Date(item.starts_at)
          return <article key={item.id} className="flex min-w-0 items-center gap-3 rounded-md border border-outline-variant bg-surface-container p-3">
            <div className="w-14 shrink-0 rounded-sm bg-primary/10 px-2 py-2 text-center"><span className="block text-[9px] font-bold uppercase text-primary">{starts.toLocaleDateString('en-NG', { weekday: 'short' })}</span><span className="block text-lg font-black leading-5">{starts.getDate()}</span><span className="block text-[9px] text-on-surface/50">{starts.toLocaleDateString('en-NG', { month: 'short' })}</span></div>
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[10px] font-bold text-primary">{item.course_code}</span>{item.attendance_required && <span className="rounded-sm bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">Attendance required</span>}</div><h3 className="mt-1 truncate text-sm font-bold">{item.title}</h3><p className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-on-surface/50"><span className="inline-flex items-center gap-1"><Clock3 size={11}/>{starts.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}</span>{item.venue && <span className="inline-flex items-center gap-1"><MapPin size={11}/>{item.venue}</span>}</p></div>
            {resourceUrl && <a href={resourceUrl} target="_blank" rel="noreferrer" aria-label={attendanceUrl ? `Open attendance link for ${item.course_code}` : `Open resources for ${item.course_code}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-outline-variant text-primary hover:bg-primary/10"><ExternalLink size={15}/></a>}
          </article>
        })}</div>}
    </section>}

    {!profile?.primary_institution_id && <section className="flex flex-col gap-3 rounded-md border border-amber-400/25 bg-amber-400/5 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><GraduationCap size={18} className="mt-0.5 text-amber-300"/><div><p className="text-sm font-bold">Verify your campus identity</p><p className="mt-1 text-xs text-on-surface/55">Verify your university email to unlock the right campus context and membership features.</p></div></div><Link to="/settings" className="btn-secondary shrink-0 text-xs">Verify campus <ArrowRight size={12}/></Link></section>}

    <motion.section initial={reduceMotion ? false : {opacity:0,y:18}} whileInView={reduceMotion ? undefined : {opacity:1,y:0}} viewport={{once:true,amount:.12}} transition={{duration:.4}} className="grid gap-4 lg:grid-cols-3">
      <div className="rounded-md border border-outline-variant bg-surface-container-high p-4 sm:p-5 lg:col-span-2">
        <div className="mb-4 flex items-center justify-between gap-3"><div><p className="section-label">Action center</p><h2 className="mt-1 text-lg font-black">Your next moves</h2><p className="mt-1 text-xs text-on-surface-variant">The important stuff, without the campus scavenger hunt.</p></div><span className="rounded-sm bg-primary/10 px-2 py-1 text-xs font-bold text-primary">{actions.length} open</span></div>
        {workspaceQuery.isLoading ? <div className="space-y-3" aria-label="Loading workspace actions"><div className="skeleton h-14 w-full"/><div className="skeleton h-14 w-full"/></div>
          : workspaceQuery.error ? <div className="rounded-md border border-error/20 bg-error/5 p-4 text-sm text-error">Your action center could not load. <button className="ml-1 underline" onClick={()=>void workspaceQuery.refetch()}>Retry</button></div>
          : actions.length === 0 ? <div className="rounded-md bg-surface-container p-5 text-center"><CheckCircle2 size={24} className="mx-auto mb-2 text-primary"/><p className="text-sm font-semibold">Main character energy. You are all caught up.</p><p className="mt-1 text-xs text-on-surface/45">No pending tasks right now. Go browse, learn something, or simply enjoy this rare peace.</p></div>
          : <div className="space-y-2">{actions.map(action=><motion.div key={action.id} initial={{opacity:0,x:-8}} animate={{opacity:1,x:0}} whileHover={{x:3}} transition={{duration:.18}}><Link to={action.href} className="flex items-center gap-3 rounded-xl border border-outline-variant bg-surface-container p-3 transition-colors hover:border-primary/45"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-sm ${action.priority==='urgent'?'bg-error/10 text-error':'bg-primary/10 text-primary'}`}>{action.kind==='purchase'?<ShoppingBag size={16}/>:action.kind==='service'?<CalendarDays size={16}/>:<Package size={16}/>}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{action.title}</span><span className="mt-0.5 block truncate text-xs text-on-surface/45">{action.detail}</span></span>{action.priority==='urgent'&&<span className="text-[9px] font-bold uppercase tracking-wider text-error">Action</span>}<ArrowRight size={14} className="shrink-0 text-on-surface/35"/></Link></motion.div>)}</div>}
      </div>
      <div className="space-y-3">
        <div className="rounded-md border border-outline-variant bg-surface-container-high p-4">
          <p className="section-label">Stay connected</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link to="/chat" className="rounded-md bg-surface-container p-3"><MessageCircle size={17} className="text-primary"/><p className="mt-2 text-xl font-black">{workspace?.unreadMessages ?? '—'}</p><p className="text-[10px] text-on-surface/45">Unread messages</p></Link>
            <Link to="/notifications" className="rounded-md bg-surface-container p-3"><Bell size={17} className="text-primary"/><p className="mt-2 text-xl font-black">{workspace?.unreadNotifications ?? '—'}</p><p className="text-[10px] text-on-surface/45">Unread alerts</p></Link>
          </div>
        </div>
        <div className="rounded-md border border-outline-variant bg-surface-container-high p-4">
          <p className="section-label">Your activity</p>
          <div className="mt-3 space-y-3">
            <Link to="/gigs" className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2 text-on-surface/70"><Zap size={15} className="text-primary"/>Service bookings</span><span className="font-mono font-bold">{workspace?.bookings.length ?? '—'}</span></Link>
            <Link to="/rentals" className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2 text-on-surface/70"><Package size={15} className="text-primary"/>Gear rentals</span><span className="font-mono font-bold">{workspace?.rentals.length ?? '—'}</span></Link>
            <Link to="/marketplace?tab=my-listings" className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2 text-on-surface/70"><ClipboardList size={15} className="text-primary"/>My listings</span><span className="font-mono font-bold">{workspace?.listings.length ?? '—'}</span></Link>
          </div>
        </div>
      </div>
    </motion.section>

    <motion.section initial={reduceMotion ? false : "hidden"} animate={reduceMotion ? undefined : "show"} variants={{hidden:{opacity:0},show:{opacity:1,transition:{staggerChildren:.07}}}} className="home-stat-grid grid grid-cols-2 gap-3 xl:grid-cols-5">
      {statCards.map(card=><motion.div key={card.label} variants={{hidden:{opacity:0,y:12},show:{opacity:1,y:0}}}><MetricCard {...card}/></motion.div>)}
    </motion.section>

    {profile?.university && <section><div className="mb-2 flex items-center gap-2"><span className="plug-dot"/><span className="text-xs font-bold uppercase tracking-wider text-primary">Live on campus</span></div><CampusTicker university={profile.university}/></section>}

    <motion.section initial={{opacity:0,y:16}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.08}} transition={{duration:.4}} className="grid gap-5 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-3">
        <SectionHeading title="Your recent transactions" to="/marketplace" label="Marketplace"/>
        {workspaceQuery.isLoading ? <div className="skeleton h-24 w-full"/> : (workspace?.transactions.length ?? 0)===0
          ? <div className="rounded-md border border-outline-variant bg-surface-container-high p-5 text-sm text-on-surface/45">No purchases or sales yet. Your transaction timeline will appear here.</div>
          : <div className="divide-y divide-outline-variant rounded-md border border-outline-variant bg-surface-container-high">{workspace.transactions.slice(0,5).map(transaction=><div key={transaction.id} className="flex items-center gap-3 p-3 sm:p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-primary/10 text-primary"><ShoppingBag size={16}/></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{transaction.buyer_id===user?.id?'Purchase':'Sale'} · {formatNaira(transaction.amount)}</p><p className="mt-0.5 truncate text-xs text-on-surface/45">{statusLabel(transaction.status)} · {timeAgo(transaction.updated_at || transaction.created_at)}</p></div><span className={`max-w-24 truncate rounded-sm px-2 py-1 text-[9px] font-bold uppercase ${transaction.status==='disputed'?'bg-error/10 text-error':'bg-surface-container text-on-surface/55'}`}>{transaction.status.replaceAll('_',' ')}</span></div>)}</div>}
      </div>
      <div className="space-y-3 lg:col-span-2">
        <SectionHeading title="Live campus activity"/>
        <div className="max-h-[390px] overflow-y-auto rounded-md border border-outline-variant bg-surface-container-high">
          {feedItems.length===0 ? <p className="p-5 text-sm text-on-surface/40">No campus activity yet.</p> : feedItems.slice(0,12).map(item=><motion.div key={item.id} initial={{opacity:0,x:-6}} animate={{opacity:1,x:0}} className="flex gap-3 border-b border-outline-variant p-3 last:border-0"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-surface-container text-sm">{item.emoji||'⚡'}</span><div className="min-w-0 flex-1"><p className="text-xs leading-5 text-on-surface/75"><strong>{item.actor_name||'A student'}</strong> {item.action}{item.subject&&<span className="text-primary"> “{item.subject}”</span>}</p><p className="mt-0.5 text-[10px] text-on-surface/35">{timeAgo(item.created_at)}</p></div></motion.div>)}
        </div>
      </div>
    </motion.section>

    <section>
      <SectionHeading title="Fresh from your campus" to="/marketplace"/>
      {!currentUniversity ? <div className="rounded-md border border-outline-variant bg-surface-container-high p-5 text-sm text-on-surface/50">Verify your campus in Settings to see campus-specific listings.</div>
        : recentListings.length===0 ? <div className="rounded-md border border-outline-variant bg-surface-container-high p-5 text-sm text-on-surface/50">No active campus listings yet.</div>
        : <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{recentListings.map(listing=><Link key={listing.id} to={`/marketplace/${listing.id}`} className="group overflow-hidden rounded-md border border-outline-variant bg-surface-container-high transition-colors hover:border-primary/35"><div className="aspect-square overflow-hidden bg-surface-container">{listing.images?.[0]?<img src={listing.images[0]} alt={listing.title} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105"/>:<div className="grid h-full place-items-center text-3xl">📦</div>}</div><div className="p-3"><p className="truncate text-xs font-bold">{listing.title}</p><p className="mt-1 font-mono text-sm font-black text-primary">{formatNaira(listing.price)}</p><p className="mt-1 truncate text-[10px] text-on-surface/40">{listing.category} · {timeAgo(listing.created_at)}</p></div></Link>)}</div>}
    </section>

    {trendingListings.length>0 && <section><SectionHeading title="Trending around campus" to="/marketplace"/><div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{trendingListings.map(item=>item.listings&&<Link key={item.listing_id} to={`/marketplace/${item.listing_id}`} className="flex items-center gap-3 rounded-md border border-outline-variant bg-surface-container-high p-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-sm bg-primary/10 text-primary"><Flame size={17}/></span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{item.listings.title}</span><span className="mt-1 block font-mono text-xs font-black text-primary">{formatNaira(item.listings.price)}</span></span><span className="text-[10px] text-on-surface/40">{item.views_1h ?? 0} views</span></Link>)}</div></section>}

    {departments.length>0 && <section className="rounded-md border border-outline-variant bg-surface-container-high p-4 sm:p-5"><div className="mb-4 flex items-center gap-2"><Sparkles size={16} className="text-primary"/><h2 className="text-sm font-bold">Departmental PlugScore</h2><span className="ml-auto text-[10px] text-on-surface/35">Campus leaderboard</span></div><div className="grid gap-2 sm:grid-cols-2">{departments.slice(0,6).map(row=><div key={row.department} className="flex items-center gap-3 rounded-sm bg-surface-container p-3"><span className="w-6 text-center font-black text-primary">#{row.rank}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{row.department}</span><span className="text-[10px] text-on-surface/40">{row.students} students</span></span><span className="font-mono text-xs font-black">{row.avg_plug_score}</span></div>)}</div><Link to="/leaderboard" className="mt-3 block text-center text-xs font-semibold text-primary hover:underline">Open full leaderboard →</Link></section>}

    {user?.id && <StreakWidget userId={user.id}/>}
  </div>
}
