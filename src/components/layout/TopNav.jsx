import { Link, NavLink } from 'react-router-dom'
import { Bell, WalletCards, Settings, Shield, GraduationCap, ChevronDown, Briefcase, Search, Newspaper, ShieldCheck, CalendarDays, UserRound, MessageCircle, Package, Home, LogOut } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useCampusReducedMotion } from '@/hooks/useCampusReducedMotion'
import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

const links = [['/','Home'],['/marketplace','Market'],['/rentals','Rentals'],['/study-pools','Pools'],['/chat','Chat'],['/campus-hub','Campus']]
const moreLinks = [['/gigs','Skills & Gigs',Briefcase],['/lost-found','Lost & Found',Search],['/department','Department Plug',GraduationCap],['/timetable','Timetable',CalendarDays],['/news','Campus News',Newspaper],['/opportunities','Campus Opportunities',Briefcase],['/safe-swap','Safe Swap',ShieldCheck],['/wallet','Wallet',WalletCards]]

export default function TopNav(){
  const {user,profile,signOut}=useAuth()
  const queryClient = useQueryClient()
  const [menuOpen,setMenuOpen]=useState(false)
  const [moreOpen,setMoreOpen]=useState(false)
  const reduceMotion = useCampusReducedMotion()
  const {data:unreadCount=0}=useQuery({
    queryKey:['unread-notifications',user?.id],
    queryFn:async()=>{
      const {count,error}=await supabase.from('notifications')
        .select('id',{count:'exact',head:true})
        .eq('user_id',user.id)
        .eq('read',false)
      if(error) throw error
      return count ?? 0
    },
    enabled:!!user?.id,
    refetchInterval:30_000,
  })
  const {data:unreadMessages=0}=useQuery({
    queryKey:['unread-messages',user?.id],
    queryFn:async()=>{
      const {count,error}=await supabase.from('messages')
        .select('id',{count:'exact',head:true})
        .eq('receiver_id',user.id)
        .eq('read',false)
      if(error) throw error
      return count ?? 0
    },
    enabled:!!user?.id,
    refetchInterval:30_000,
  })
  useEffect(()=>{
    if(!user?.id) return
    const channel=supabase.channel(`unread-notification-count:${user.id}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'notifications'},payload=>{
        const row=payload.new?.user_id ? payload.new : payload.old
        if(row?.user_id===user.id) {
          void queryClient.invalidateQueries({queryKey:['unread-notifications',user.id]})
        }
      })
      .subscribe()
    return ()=>{ void supabase.removeChannel(channel) }
  },[queryClient,user?.id])
  const {data:unreadGroupRows=[]}=useQuery({
    queryKey:['unread-group-messages',user?.id],
    queryFn:async()=>{const {data,error}=await supabase.rpc('get_my_group_unread_counts');if(error)throw error;return data||[]},
    enabled:!!user?.id,
    refetchInterval:30_000,
  })
  const unreadGroupMessages=unreadGroupRows.reduce((sum,row)=>sum+Number(row.unread_count||0),0)
  const unreadMessagesTotal=unreadMessages+unreadGroupMessages
  useEffect(()=>{
    if(!user?.id) return
    const channel=supabase.channel(`unread-academic-groups:${user.id}`)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'group_chat_messages'},()=>void queryClient.invalidateQueries({queryKey:['unread-group-messages',user.id]}))
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'group_chat_message_reads'},()=>void queryClient.invalidateQueries({queryKey:['unread-group-messages',user.id]}))
      .subscribe()
    return()=>{void supabase.removeChannel(channel)}
  },[queryClient,user?.id])
  useEffect(()=>{
    if(!user?.id) return
    const channel=supabase.channel(`unread-message-count:${user.id}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'messages'},payload=>{
        const row=payload.new?.receiver_id ? payload.new : payload.old
        if(row?.receiver_id===user.id) {
          void queryClient.invalidateQueries({queryKey:['unread-messages',user.id]})
        }
      })
      .subscribe()
    return ()=>{ void supabase.removeChannel(channel) }
  },[queryClient,user?.id])
  return <nav className="sticky top-0 z-50 h-16 border-b border-[var(--md-outline-variant)] bg-[var(--md-surface-container)]/95 px-4 backdrop-blur-md md:px-8">
    <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3">
      <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="CampusPlug home"><div className="cp-brand-mark grid h-9 w-9 shrink-0 place-items-center rounded-md bg-[var(--md-primary-container)] text-sm font-black text-on-primary shadow-none">⚡</div><span className="hidden truncate text-lg font-bold tracking-tight sm:block">Campus<span className="text-[var(--md-primary)]">Plug</span></span></Link>
      <div className="hidden min-w-0 flex-1 items-center justify-center gap-1 md:flex">{links.map(([path,label])=><NavLink key={path} to={path} end={path==='/'} className={({isActive})=>`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${isActive?'bg-[var(--md-primary)]/10 text-[var(--md-primary)]':'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'}`}><span className="inline-flex items-center gap-1.5">{label}{label==='Chat'&&unreadMessages>0&&<span className="grid h-4 min-w-4 place-items-center rounded-full bg-error px-1 text-[9px] font-bold text-on-error">{unreadMessages>9?'9+':unreadMessages}</span>}</span></NavLink>)}<div className="relative"><button type="button" onClick={()=>setMoreOpen(v=>!v)} aria-expanded={moreOpen} aria-haspopup="menu" className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${moreOpen?'bg-primary/10 text-primary':'text-on-surface-variant hover:bg-surface-container-high'}`}>More <ChevronDown size={14}/></button><AnimatePresence>{moreOpen&&<motion.div role="menu" initial={reduceMotion ? false : {opacity:0,y:8,scale:.98}} animate={{opacity:1,y:0,scale:1}} exit={reduceMotion ? undefined : {opacity:0,y:6,scale:.98}} transition={{duration:.16}} className="absolute left-0 top-11 z-50 w-60 rounded-xl border border-outline-variant bg-surface-container p-2 shadow-xl" onClick={()=>setMoreOpen(false)}>{moreLinks.map(([path,label,Icon])=><NavLink key={path} role="menuitem" to={path} className={({isActive})=>`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${isActive?'bg-primary/10 text-primary':'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'}`}><Icon size={16}/>{label}</NavLink>)}</motion.div>}</AnimatePresence></div></div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2"><Link to="/notifications" className="icon-button relative" aria-label={`Notifications${unreadCount?`, ${unreadCount} unread`:''}`}><Bell size={18}/>{unreadCount>0&&<span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-sm bg-error px-1 text-[9px] font-bold text-on-error">{unreadCount>9?'9+':unreadCount}</span>}</Link><div className="relative ml-1"><button onClick={()=>setMenuOpen(v=>!v)} className="h-10 w-10 rounded-sm bg-[var(--md-primary-container)] p-0.5 text-xs font-bold text-on-primary transition-transform active:translate-y-px focus-visible:outline-offset-2" aria-expanded={menuOpen} aria-haspopup="menu" aria-label="Account menu"><span className="grid h-full w-full place-items-center overflow-hidden rounded-sm bg-[var(--md-surface-container)]">{profile?.avatar_url?<img src={profile.avatar_url} alt="" className="h-full w-full object-cover"/>:(profile?.full_name?.[0]||user?.email?.[0]||'?').toUpperCase()}</span></button>{menuOpen&&<div className="absolute right-0 top-12 z-[70] flex max-h-[min(78vh,38rem)] w-[min(19rem,calc(100vw-1.5rem))] flex-col overflow-y-auto overscroll-contain rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] p-1 text-[var(--md-on-surface)] shadow-2xl ring-1 ring-black/10 cp-menu-pop" onClick={()=>setMenuOpen(false)} role="menu" aria-label="Account menu">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--md-outline-variant)] px-4 py-3">
          <div className="min-w-0"><p className="truncate text-sm font-bold text-[var(--md-on-surface)]">{profile?.full_name||'Student'}</p><p className="truncate text-xs text-[var(--md-on-surface-variant)]">{user?.email}</p></div>
          <button role="menuitem" onClick={signOut} className="flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-[var(--md-error)]/25 px-3 text-xs font-bold text-[var(--md-error)] hover:bg-[var(--md-error)]/10"><LogOut size={15}/> Sign Out</button>
        </div>
        <div className="px-2 pt-2 pb-1"><p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--md-on-surface-variant)]">Your account</p>
          <Link role="menuitem" to="/profile" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--md-primary)]"><UserRound size={16}/> My Profile</Link>
          <Link role="menuitem" to="/settings" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--md-primary)]"><Settings size={16}/> Settings</Link>
          <Link role="menuitem" to="/department" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--md-primary)]"><GraduationCap size={16}/> Department Plug</Link>
        </div>
        <div className="mx-3 border-t border-[var(--md-outline-variant)]"/>
        <div className="px-2 py-1"><p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--md-on-surface-variant)]">Campus activity</p>
          <Link role="menuitem" to="/wallet" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><WalletCards size={16}/> Wallet</Link>
          <Link role="menuitem" to="/chat" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><MessageCircle size={16}/> Messages</Link>
          <Link role="menuitem" to="/marketplace?tab=my-listings" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><Package size={16}/> My Listings</Link>
          <Link role="menuitem" to="/rentals" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><Home size={16}/> My Rentals</Link>
          <Link role="menuitem" to="/lost-found" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><Search size={16}/> Lost & Found</Link>
          <Link role="menuitem" to="/timetable" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><CalendarDays size={16}/> Class timetable</Link>
          <Link role="menuitem" to="/news" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><Newspaper size={16}/> Campus News</Link>
          <Link role="menuitem" to="/safe-swap" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]"><ShieldCheck size={16}/> Safe Swap</Link>
        </div>
        {(profile?.badges?.includes('Plug Dev') || profile?.badges?.includes('Community Hero'))&&<><div className="mx-3 border-t border-[var(--md-outline-variant)]"/><Link role="menuitem" to="/admin" className="mx-2 my-1 flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--md-primary)] hover:bg-[var(--md-primary)]/10"><Shield size={16}/> Admin Console</Link></>}
        <div className="mx-3 border-t border-[var(--md-outline-variant)]"/>
      </div>}</div></div>
    </div>
  </nav>
}
