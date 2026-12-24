import { Link, NavLink } from 'react-router-dom'
import { Bell, MessageCircle, WalletCards, Sparkles, Settings, Shield, GraduationCap, MoreHorizontal, ChevronDown, BriefcaseBusiness, Search, Newspaper, ShieldCheck } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

const links = [['/','Home'],['/marketplace','Market'],['/rentals','Rentals'],['/study-pools','Pools'],['/chat','Chat'],['/campus-hub','Campus']]
const moreLinks = [['/gigs','Skills & Gigs',BriefcaseBusiness],['/lost-found','Lost & Found',Search],['/department','Department',GraduationCap],['/news','Campus News',Newspaper],['/safe-swap','Safe Swap',ShieldCheck],['/wallet','Wallet',WalletCards]]

export default function TopNav(){
  const {user,profile,signOut}=useAuth()
  const queryClient = useQueryClient()
  const [menuOpen,setMenuOpen]=useState(false)
  const [moreOpen,setMoreOpen]=useState(false)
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
  return <nav className="sticky top-0 z-50 h-16 border-b border-[var(--md-outline-variant)] bg-[var(--md-surface-container)]/95 px-4 backdrop-blur-none md:px-8">
    <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3">
      <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="CampusPlug home"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-[var(--md-primary-container)] text-sm font-black text-on-primary shadow-none">⚡</div><span className="hidden truncate text-lg font-bold tracking-tight sm:block">Campus<span className="text-[var(--md-primary)]">Plug</span></span></Link>
      <div className="hidden min-w-0 flex-1 items-center justify-center gap-1 lg:flex">{links.map(([path,label])=><NavLink key={path} to={path} end={path==='/'} className={({isActive})=>`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${isActive?'bg-[var(--md-primary)]/10 text-[var(--md-primary)]':'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'}`}><span className="inline-flex items-center gap-1.5">{label}{label==='Chat'&&unreadMessages>0&&<span className="grid h-4 min-w-4 place-items-center rounded-full bg-error px-1 text-[9px] font-bold text-on-error">{unreadMessages>9?'9+':unreadMessages}</span>}</span></NavLink>)}<div className="relative"><button type="button" onClick={()=>setMoreOpen(v=>!v)} aria-expanded={moreOpen} aria-haspopup="menu" className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${moreOpen?'bg-primary/10 text-primary':'text-on-surface-variant hover:bg-surface-container-high'}`}>More <ChevronDown size={14}/></button><AnimatePresence>{moreOpen&&<motion.div role="menu" initial={{opacity:0,y:8,scale:.98}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:6,scale:.98}} transition={{duration:.16}} className="absolute left-0 top-11 z-50 w-60 rounded-xl border border-outline-variant bg-surface-container p-2 shadow-xl" onClick={()=>setMoreOpen(false)}>{moreLinks.map(([path,label,Icon])=><NavLink key={path} role="menuitem" to={path} className={({isActive})=>`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${isActive?'bg-primary/10 text-primary':'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'}`}><Icon size={16}/>{label}</NavLink>)}</motion.div>}</AnimatePresence></div></div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2"><Link to="/chat" className="icon-button md:hidden" aria-label="Messages"><MessageCircle size={18}/></Link><Link to="/wallet" className="icon-button md:hidden" aria-label="Wallet"><WalletCards size={18}/></Link><Link to="/campus-hub" className="icon-button lg:hidden" aria-label="Campus Hub"><Sparkles size={18}/></Link><Link to="/department" className="icon-button lg:hidden" aria-label="Department workspace"><GraduationCap size={18}/></Link><Link to="/notifications" className="icon-button relative" aria-label={`Notifications${unreadCount?`, ${unreadCount} unread`:''}`}><Bell size={18}/>{unreadCount>0&&<span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-sm bg-error px-1 text-[9px] font-bold text-on-error">{unreadCount>9?'9+':unreadCount}</span>}</Link><div className="relative ml-1"><button onClick={()=>setMenuOpen(v=>!v)} className="h-10 w-10 rounded-sm bg-[var(--md-primary-container)] p-0.5 text-xs font-bold text-on-primary transition-transform active:translate-y-px focus-visible:outline-offset-2" aria-expanded={menuOpen} aria-haspopup="menu" aria-label="Account menu"><span className="grid h-full w-full place-items-center overflow-hidden rounded-sm bg-[var(--md-surface-container)]">{profile?.avatar_url?<img src={profile.avatar_url} alt="" className="h-full w-full object-cover"/>:(profile?.full_name?.[0]||user?.email?.[0]||'?').toUpperCase()}</span></button>{menuOpen&&<div className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-md border border-[var(--md-outline-variant)] bg-[var(--md-surface-container)]/98 py-1 shadow-none backdrop-blur-none" onClick={()=>setMenuOpen(false)} role="menu"><div className="border-b border-[var(--md-outline-variant)] px-4 py-3"><p className="truncate text-sm font-semibold">{profile?.full_name||'Student'}</p><p className="truncate text-xs text-on-surface/40">{user?.email}</p></div><Link role="menuitem" to="/department" className="block px-4 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/5">Department workspace</Link><Link role="menuitem" to="/settings" className="flex items-center gap-2 px-4 py-2.5 text-sm text-on-surface-variant transition-colors hover:bg-[var(--md-on-surface)]/5 hover:text-on-surface"><Settings size={14}/> Settings</Link><Link role="menuitem" to="/profile" className="block px-4 py-2.5 text-sm text-on-surface-variant transition-colors hover:bg-[var(--md-on-surface)]/5 hover:text-on-surface">My Profile</Link><Link role="menuitem" to="/wallet" className="block px-4 py-2.5 text-sm text-on-surface-variant transition-colors hover:bg-[var(--md-on-surface)]/5 hover:text-on-surface">Wallet</Link><Link role="menuitem" to="/chat" className="block px-4 py-2.5 text-sm text-on-surface-variant transition-colors hover:bg-[var(--md-on-surface)]/5 hover:text-on-surface">Messages</Link><Link role="menuitem" to="/lost-found" className="block px-4 py-2.5 text-sm text-on-surface-variant transition-colors hover:bg-[var(--md-on-surface)]/5 hover:text-on-surface">Lost & Found</Link><Link role="menuitem" to="/marketplace?tab=my-listings" className="block px-4 py-2.5 text-sm text-on-surface-variant transition-colors hover:bg-[var(--md-on-surface)]/5 hover:text-on-surface">My Listings</Link><Link role="menuitem" to="/rentals" className="block px-4 py-2.5 text-sm text-on-surface-variant transition-colors hover:bg-[var(--md-on-surface)]/5 hover:text-on-surface">My Rentals</Link>{(profile?.badges?.includes('Plug Dev') || profile?.badges?.includes('Community Hero'))&&<Link role="menuitem" to="/admin" className="flex items-center gap-2 px-4 py-2.5 text-sm text-tertiary transition-colors hover:bg-tertiary/5"><Shield size={14}/> Admin Console</Link>}<button role="menuitem" onClick={signOut} className="w-full px-4 py-2.5 text-left text-sm font-medium text-[var(--md-error)]/80 transition-colors hover:bg-error/5 hover:text-[var(--md-error)]">Sign Out</button></div>}</div></div>
    </div>
  </nav>
}
