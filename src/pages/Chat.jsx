import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { MessageCircle, ArrowRight, Search, ShieldCheck } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'

export default function Chat() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { data: inboxRows = [], isLoading, isError } = useQuery({
    queryKey: ['chat-inbox', user?.id],
    enabled: !!user,
    staleTime: 15_000,
    queryFn: async () => {
      if (!user?.id) return []
      const { data, error } = await supabase.rpc('get_chat_inbox')
      if (error) throw error
      return data ?? []
    },
  })

  useEffect(() => {
    if (!user?.id) return
    const channel = supabase
      .channel(`chat-inbox:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, payload => {
        const message = payload.new?.sender_id ? payload.new : payload.old
        if (message?.sender_id === user.id || message?.receiver_id === user.id) {
          void queryClient.invalidateQueries({ queryKey: ['chat-inbox', user.id] })
        }
      })
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [queryClient, user?.id])

  const { data: academicGroups = [] } = useQuery({
    queryKey: ['chat-academic-groups', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data: memberships, error: membershipError } = await supabase.from('group_chat_members').select('group_id').eq('user_id', user.id)
      if (membershipError) throw membershipError
      const ids = (memberships || []).map(row => row.group_id)
      if (!ids.length) return []
      const { data, error } = await supabase.from('group_chats').select('id,name,group_scope,department,faculty,last_activity_at').in('id', ids).in('group_scope', ['department','faculty']).eq('is_archived', false).order('group_scope').order('name')
      if (error) throw error
      return data || []
    },
  })
  const { data: groupUnreadRows = [] } = useQuery({
    queryKey: ['chat-group-unread', user?.id],
    enabled: !!user?.id,
    queryFn: async () => { const { data, error } = await supabase.rpc('get_my_group_unread_counts'); if (error) throw error; return data || [] },
    refetchInterval: 30_000,
  })
  const groupUnread = new Map(groupUnreadRows.map(row => [row.group_id, Number(row.unread_count || 0)]))
  const conversationUserIds = useMemo(() => [...new Set(inboxRows.map(row => row.other_user_id))], [inboxRows])
  const { data: profiles = [] } = useQuery({
    queryKey: ['chat-inbox-profiles', conversationUserIds],
    enabled: conversationUserIds.length > 0,
    queryFn: async () => { const { data, error } = await supabase.from('public_profiles').select('id,full_name,avatar_url,university').in('id', conversationUserIds); if (error) throw error; return data ?? [] },
  })
  const conversations = useMemo(() => {
    const profileMap = new Map(profiles.map(profile => [profile.id, profile]))
    return inboxRows.map(row => ({
      otherId: row.other_user_id,
      transactionId: row.transaction_id,
      last: {
        id: row.last_message_id,
        sender_id: row.last_sender_id,
        receiver_id: row.last_receiver_id,
        content: row.last_content,
        body: row.last_body,
        created_at: row.last_created_at,
        read: row.last_read,
      },
      unread: Number(row.unread_count || 0),
      profile: profileMap.get(row.other_user_id),
    }))
  }, [inboxRows, profiles])
  return <div className="page-shell"><header className="page-header"><div><p className="section-label">Student communications</p><h1 className="page-title">Messages</h1><p className="page-subtitle">Keep buyer, seller and student conversations inside Campus Plug so transaction context and safety controls stay together.</p></div></header><div className="grid gap-4 lg:grid-cols-[1fr_320px]"><section className="surface overflow-hidden"><div className="border-b border-outline-variant p-4"><div className="mb-3 flex items-center justify-between"><div><h2 className="font-bold">Your academic groups</h2><p className="text-xs text-on-surface/50">Only the department and faculty rooms you're a member of.</p></div><Link to="/campus-hub" className="text-xs font-bold text-primary">Open Campus Hub</Link></div>{academicGroups.length?<div className="grid gap-2 sm:grid-cols-2">{academicGroups.map(group=><Link key={group.id} to={`/campus-hub?group=${encodeURIComponent(group.id)}`} className="flex items-center justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-high p-3 hover:border-primary/30"><div className="min-w-0"><div className="truncate text-sm font-bold">{group.group_scope==='faculty'?group.faculty:group.department}</div><div className="text-[10px] text-on-surface/45">{group.group_scope==='faculty'?'Faculty GC':'Department GC'}</div></div>{Number(groupUnread.get(group.id)||0)>0&&<span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-black text-on-primary">{groupUnread.get(group.id)}</span>}</Link>)}</div>:<p className="rounded-md bg-surface-container-high p-4 text-xs text-on-surface/50">Your academic group chats appear here once your profile has a matched programme.</p>}</div><div className="flex items-center justify-between border-b border-outline-variant px-5 py-4"><div className="flex items-center gap-2 font-bold"><MessageCircle size={17} className="text-primary"/> Conversations</div><span className="text-xs text-on-surface/45">{conversations.length} active</span></div>{isLoading?<div className="space-y-2 p-4">{[1,2,3].map(item=><div key={item} className="skeleton h-20 w-full"/>)}</div>:isError?<div className="p-10 text-center"><MessageCircle className="mx-auto mb-3 text-error/70"/><h2 className="font-bold">Messages could not load</h2><p className="mt-1 text-sm text-on-surface/55">Check your connection and try again.</p></div>:conversations.length===0?<div className="p-10 text-center sm:p-14"><div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-3xl border border-primary/15 bg-[var(--md-primary)]/5"><Search className="text-primary/70" size={22}/></div><h2 className="font-bold">No conversations yet</h2><p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-on-surface/55">Start a conversation from a marketplace listing or another student. Your messages will appear here automatically.</p><Link to="/marketplace" className="btn-primary mt-5">Browse marketplace <ArrowRight size={15}/></Link></div>:<div className="divide-y divide-white/[0.06]">{conversations.map(({otherId,transactionId,last,unread,profile})=><Link key={`${otherId}:${transactionId ?? 'general'}`} to={`/workspace?other=${encodeURIComponent(otherId)}${transactionId?`&tx=${encodeURIComponent(transactionId)}`:''}`} className="flex min-h-20 items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.025] sm:px-5"><div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container)] font-bold text-primary">{profile?.avatar_url?<img src={profile.avatar_url} alt="" className="h-full w-full object-cover"/>:(profile?.full_name?.[0]||'?').toUpperCase()}</div><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate text-sm font-bold">{profile?.full_name||'Campus Plug student'}</p>{unread>0&&<span className="grid min-w-5 place-items-center rounded-full bg-[var(--md-primary)] px-1.5 py-0.5 text-[9px] font-black text-on-primary">{unread>9?'9+':unread}</span>}</div><p className="mt-0.5 truncate text-xs text-on-surface/55">{last.content ?? last.body ?? '[Message unavailable]'}</p></div><div className="flex shrink-0 flex-col items-end gap-1"><time className="text-[10px] text-on-surface/35">{new Date(last.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'short'})}</time><ArrowRight size={14} className="text-on-surface/30"/></div></Link>)}</div>}</section><aside className="surface h-fit p-5"><div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 bg-primary/5"><ShieldCheck size={18} className="text-primary"/></div><h2 className="font-bold">Stay in-app</h2><p className="mt-2 text-sm leading-6 text-on-surface/55">Marketplace chat uses the existing message security scanner and realtime delivery. Keeping transaction conversations here preserves your safety context.</p></aside></div></div>
}
