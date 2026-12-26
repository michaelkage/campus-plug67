/* eslint-disable no-hardcoded-colors/no-hardcoded-colors */
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Bell, BookOpen, FileText, Forward, GraduationCap, MapPin, MessageCircle, Paperclip, Pencil, Send, Sparkles, Trash2, Users, X, Zap } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase, scanChatMessage } from '@/lib/supabase'
import { writeSecurityAudit } from '@/lib/audit'
import { useAuth } from '@/contexts/AuthContext'
import { ReferralCard } from '@/components/ui/Referral'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import toast from 'react-hot-toast'

const TABS = [['community','Community',Users],['classes','Classes',GraduationCap],['notes','Notes',FileText],['places','Campus map',MapPin],['skills','Skills',Zap],['rewards','Rewards',Sparkles]] as const
function externalMapsUrl(name:string,university:string){return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${university}`)}`}
export default function CampusHub(){const {profile,user}=useAuth();const [searchParams]=useSearchParams();const [tab,setTab]=useState<(typeof TABS)[number][0]>('community');return <div className="content-width page-gutter py-6 sm:py-8"><div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="section-label">Campus Plug OS</p><h1 className="text-3xl font-black tracking-tight" style={{ textShadow: '0 0 20px color-mix(in srgb, var(--md-primary) 50%, transparent)' }}>Campus Hub</h1><p className="mt-1 max-w-2xl text-sm text-[var(--md-on-surface)]/50">Classes, people, notes, campus places, skills and rewards — in one student layer.</p></div><div className="flex items-center gap-2"><ThemeToggle/><Link to="/chat" className="btn-primary"><MessageCircle size={15}/> Messages</Link></div></div><div className="mb-6 flex gap-2 overflow-x-auto pb-1">{TABS.map(([id,label,Icon])=><button key={id} onClick={()=>setTab(id)} className={`touch-target flex min-h-10 shrink-0 items-center gap-2 rounded-md border px-3 text-xs font-bold transition-all backdrop-blur ${tab===id?'border-[var(--md-primary)] bg-[var(--md-primary)]/10 text-[var(--md-primary)] shadow-[0_0_20px_rgba(0,242,255,0.15)]':'border-[var(--md-outline-variant)] bg-[var(--md-surface-container)]/50 text-[var(--md-on-surface)]/70 hover:border-[var(--md-primary)]/30'}`}><Icon size={14}/>{label}</button>)}</div><AnimatePresence mode="wait"><motion.div key={tab} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-6}} transition={{duration:.18}}>{tab==='community'&&<Community course={profile?.course||''} userId={user?.id||''} initialGroupId={searchParams.get('group')||''}/>} {tab==='classes'&&<Classes university={profile?.university||''} userId={user?.id||''}/>} {tab==='notes'&&<Notes university={profile?.university||''} userId={user?.id||''}/>} {tab==='places'&&<Places university={profile?.university||''} userId={user?.id||''}/>} {tab==='skills'&&<Skills/>}{tab==='rewards'&&<ReferralCard profile={profile}/>}</motion.div></AnimatePresence></div>}
function Community({course,userId,initialGroupId}:{course:string;userId:string;initialGroupId:string}){
  const qc=useQueryClient();
  const [selected,setSelected]=useState<any>(null);
  const [text,setText]=useState('');
  const [caption,setCaption]=useState('');
  const [uploading,setUploading]=useState(false);
  const [replyTarget,setReplyTarget]=useState<any>(null);
  const [editingMessageId,setEditingMessageId]=useState<string|null>(null);
  const [editText,setEditText]=useState('');
  const [forwardMessage,setForwardMessage]=useState<any>(null);
  const [forwardTargetGroupId,setForwardTargetGroupId]=useState('');
  const [forwarding,setForwarding]=useState(false);
  const [typingNames,setTypingNames]=useState<string[]>([]);
  const typingChannelRef=useRef<any>(null);
  const typingTimeoutRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  const fileRef=useRef<HTMLInputElement>(null);

  const {data:groups=[]}=useQuery({
    queryKey:['academic-groups',userId],
    enabled:!!userId,
    queryFn:async()=>{
      const {data:members,error:memberError}=await supabase.from('group_chat_members').select('group_id').eq('user_id',userId);
      if(memberError)throw memberError;
      const ids=(members||[]).map((row:any)=>row.group_id);
      if(!ids.length)return [];
      const {data,error}=await supabase.from('group_chats').select('*').in('id',ids).in('group_scope',['department','faculty']).eq('is_archived',false).order('group_scope').order('name');
      if(error)throw error;
      return data||[];
    },
    refetchInterval:60000,
  });
  const {data:unreadRows=[]}=useQuery({
    queryKey:['academic-group-unread',userId],
    enabled:!!userId,
    queryFn:async()=>{const {data,error}=await (supabase as any).rpc('get_my_group_unread_counts');if(error)throw error;return data||[]},
    refetchInterval:30000,
  });
  const unreadByGroup=new Map((unreadRows as any[]).map(row=>[row.group_id,Number(row.unread_count||0)]));
  useEffect(()=>{if(initialGroupId&&groups.some((group:any)=>group.id===initialGroupId))setSelected(groups.find((group:any)=>group.id===initialGroupId));},[initialGroupId,groups]);

  const {data:messages=[]}=useQuery({
    queryKey:['group-messages',selected?.id],
    enabled:!!selected?.id,
    queryFn:async()=>{
      const {data,error}=await supabase.from('group_chat_messages').select('*, profiles:sender_id(full_name)').eq('group_id',selected.id).order('created_at',{ascending:true}).limit(100);
      if(error)throw error;
      const rows=data||[];
      return Promise.all(rows.map(async(row:any)=>{
        const path=row.metadata?.storage_path;
        if(!path)return row;
        const {data:signed}=await supabase.storage.from('campus-chat-media').createSignedUrl(path,3600);
        return {...row,mediaUrl:signed?.signedUrl||null};
      }));
    },
  });
  const messageIds=(messages as any[]).map(m=>m.id);
  const {data:reactions=[]}=useQuery({
    queryKey:['group-message-reactions',selected?.id,messageIds.length],
    enabled:!!selected?.id&&messageIds.length>0,
    queryFn:async()=>{const {data,error}=await (supabase as any).from('group_chat_message_reactions').select('id,message_id,user_id,emoji').eq('group_id',selected.id).in('message_id',messageIds);if(error)throw error;return data||[]},
    refetchInterval:30000,
  });
  const reactionsByMessage=new Map<string,any[]>();
  (reactions as any[]).forEach(reaction=>{const rows=reactionsByMessage.get(reaction.message_id)||[];rows.push(reaction);reactionsByMessage.set(reaction.message_id,rows)});
  const {data:receipts=[]}=useQuery({
    queryKey:['group-message-reads',selected?.id,messageIds.length],
    enabled:!!selected?.id&&messageIds.length>0,
    queryFn:async()=>{const {data,error}=await (supabase as any).from('group_chat_message_reads').select('message_id,user_id').eq('group_id',selected.id).in('message_id',messageIds);if(error)throw error;return data||[]},
  });
  const seenByMessage=new Map<string,number>();
  (receipts as any[]).forEach(r=>{if(r.user_id!==userId)seenByMessage.set(r.message_id,(seenByMessage.get(r.message_id)||0)+1)});

  useEffect(()=>{
    if(!selected?.id)return;
    void (supabase as any).rpc('mark_group_chat_read',{p_group_id:selected.id}).then(({error})=>{
      if(error)toast.error('Could not update read receipts');
      else void Promise.all([
        qc.invalidateQueries({queryKey:['academic-group-unread',userId]}),
        qc.invalidateQueries({queryKey:['group-message-reads',selected.id]}),
      ]);
    });
    const channel=supabase.channel(`academic-group:${selected.id}`,{config:{presence:{key:userId}}})
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'group_chat_messages',filter:`group_id=eq.${selected.id}`},payload=>{void qc.invalidateQueries({queryKey:['group-messages',selected.id]});if(payload.new?.sender_id!==userId)void (supabase as any).rpc('mark_group_chat_read',{p_group_id:selected.id}).then(()=>qc.invalidateQueries({queryKey:['academic-group-unread',userId]}));void qc.invalidateQueries({queryKey:['academic-group-unread',userId]})})
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'group_chat_message_reads',filter:`group_id=eq.${selected.id}`},()=>void qc.invalidateQueries({queryKey:['group-message-reads',selected.id]}))
       .on('postgres_changes',{event:'INSERT',schema:'public',table:'group_chat_message_reactions',filter:`group_id=eq.${selected.id}`},()=>void qc.invalidateQueries({queryKey:['group-message-reactions',selected.id]}))
      .on('presence',{event:'sync'},()=>{
        const state=channel.presenceState() as Record<string,any[]>;
        const names=Object.values(state).flat().filter(p=>p.user_id!==userId&&p.typing).map(p=>p.full_name||'Someone');
        setTypingNames([...new Set(names)]);
      })
      .subscribe(async status=>{if(status==='SUBSCRIBED'){typingChannelRef.current=channel;await channel.track({user_id:userId,typing:false,full_name:'You'});}});
    return()=>{if(typingTimeoutRef.current)clearTimeout(typingTimeoutRef.current);typingChannelRef.current=null;setTypingNames([]);void supabase.removeChannel(channel)};
  },[selected?.id,qc,userId]);

  const sendText=async()=>{
    const body=text.trim();
    if(!body||!selected)return;
    const {error}=await supabase.from('group_chat_messages').insert({group_id:selected.id,sender_id:userId,body,message_type:'text',metadata:replyTarget?{reply_to_id:replyTarget.id}:{}});
    if(error)toast.error(error.message);
    else{setText('');setReplyTarget(null);if(typingTimeoutRef.current)clearTimeout(typingTimeoutRef.current);void typingChannelRef.current?.track({user_id:userId,typing:false,full_name:'You'});void qc.invalidateQueries({queryKey:['group-messages',selected.id]});}
  };
  const sendMedia=async(file?:File)=>{
    if(!file||!selected||uploading)return;
    const isImage=file.type.startsWith('image/');
    const isVideo=file.type.startsWith('video/');
    const limit=isImage?8*1024*1024:16*1024*1024;
    if((!isImage&&!isVideo)||!['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'].includes(file.type)){
      toast.error('Choose a JPG, PNG, WebP, GIF, MP4, WebM or MOV file');return;
    }
    if(file.size>limit){toast.error(isImage?'Images must be 8 MB or smaller':'Videos must be 16 MB or smaller');return;}
    setUploading(true);
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100)||'attachment';
    const path=`${selected.id}/${userId}/${crypto.randomUUID()}-${safeName}`;
    try{
      const {error:uploadError}=await supabase.storage.from('campus-chat-media').upload(path,file,{contentType:file.type,upsert:false});
      if(uploadError)throw uploadError;
      const body=caption.trim()||(isImage?'Photo':'Video');
      const {error:messageError}=await supabase.from('group_chat_messages').insert({
        group_id:selected.id,sender_id:userId,body,message_type:isImage?'image':'video',
        metadata:{storage_path:path,file_name:file.name,mime_type:file.type,size_bytes:file.size,...(replyTarget?{reply_to_id:replyTarget.id}:{})}
      });
      if(messageError){await supabase.storage.from('campus-chat-media').remove([path]);throw messageError;}
      setCaption('');setReplyTarget(null);
      void qc.invalidateQueries({queryKey:['group-messages',selected.id]});
      toast.success(isImage?'Photo sent':'Video sent');
    }catch(error:any){toast.error(error?.message||'Media upload failed');}
    finally{setUploading(false);if(fileRef.current)fileRef.current.value='';}
  };

  const departmentGroups=(groups as any[]).filter(g=>g.group_scope==='department');
  const facultyGroups=(groups as any[]).filter(g=>g.group_scope==='faculty');
  const totalUnread=(unreadRows as any[]).reduce((sum,row)=>sum+Number(row.unread_count||0),0);
  const updateTyping=(value:string)=>{setText(value);if(!typingChannelRef.current)return;void typingChannelRef.current.track({user_id:userId,typing:!!value.trim(),full_name:'You'});if(typingTimeoutRef.current)clearTimeout(typingTimeoutRef.current);if(value.trim())typingTimeoutRef.current=setTimeout(()=>{void typingChannelRef.current?.track({user_id:userId,typing:false,full_name:'You'});},1600);};
  const toggleReaction=async(messageId:string,emoji:string)=>{
    const existing=(reactions as any[]).find(r=>r.message_id===messageId&&r.user_id===userId&&r.emoji===emoji);
    if(existing){const {error}=await (supabase as any).from('group_chat_message_reactions').delete().eq('id',existing.id);if(error)toast.error('Could not remove reaction');}
    else{const {error}=await (supabase as any).from('group_chat_message_reactions').insert({group_id:selected.id,message_id:messageId,user_id:userId,emoji});if(error)toast.error(error.message||'Could not add reaction');}
    void qc.invalidateQueries({queryKey:['group-message-reactions',selected.id]});
  };

  const handleEdit=async(messageId:string)=>{
    const body=editText.trim();
    if(!body||!selected)return;
    try{
      const scan=await scanChatMessage('temp-group-edit-'+messageId,userId,selected.id,body,'academic-group') as {flagged?:boolean;confidence?:number}|null;
      if(scan?.flagged&&(scan.confidence??1)>=0.8)throw new Error('Trust Guard blocked this edited message.');
      const {data,error}=await (supabase as any).from('group_chat_messages').update({body}).eq('id',messageId).eq('sender_id',userId).select('*').single();
      if(error)throw error;
      try{await writeSecurityAudit('group_chat_message',messageId,'edit',{group_id:selected.id})}catch(auditError){console.error('Group message edit audit failed:',auditError)}
      setEditingMessageId(null);setEditText('');
      void qc.invalidateQueries({queryKey:['group-messages',selected.id]});
      toast.success('Message updated');
    }catch(error:any){toast.error(error?.message||'Could not edit message')}
  };

  const handleDelete=async(message:any)=>{
    if(!selected||!window.confirm('Delete this message for everyone in this group?'))return;
    const storagePath=message.metadata?.storage_path;
    try{
      const {error}=await (supabase as any).from('group_chat_messages').update({body:'[Message deleted]',deleted_at:new Date().toISOString()}).eq('id',message.id).eq('sender_id',userId);
      if(error)throw error;
      if(storagePath){
        const {error:storageError}=await supabase.storage.from('campus-chat-media').remove([storagePath]);
        if(storageError)console.error('Deleted group message attachment cleanup failed:',storageError);
      }
      try{await writeSecurityAudit('group_chat_message',message.id,'delete',{group_id:selected.id,message_type:message.message_type})}catch(auditError){console.error('Group message delete audit failed:',auditError)}
      setEditingMessageId(null);setReplyTarget(null);
      void qc.invalidateQueries({queryKey:['group-messages',selected.id]});
      void qc.invalidateQueries({queryKey:['academic-group-unread',userId]});
      toast.success('Message deleted');
    }catch(error:any){toast.error(error?.message||'Could not delete message')}
  };

  const handleForward=async()=>{
    if(!forwardMessage||!forwardTargetGroupId||forwarding)return;
    const target=(groups as any[]).find(group=>group.id===forwardTargetGroupId);
    if(!target)return;
    setForwarding(true);
    let copiedPath:string|null=null;
    try{
      const body=forwardMessage.body==='Photo'||forwardMessage.body==='Video'?'':(forwardMessage.body||'');
      if(body.trim()){
        const scan=await scanChatMessage('temp-group-forward-'+forwardMessage.id,userId,target.id,body,'academic-group') as {flagged?:boolean;confidence?:number}|null;
        if(scan?.flagged&&(scan.confidence??1)>=0.8)throw new Error('Trust Guard blocked this forwarded message.');
      }
      const metadata:any={forwarded_from_message_id:forwardMessage.id,forwarded_from_group:selected?.name||'Academic group'};
      const sourcePath=forwardMessage.metadata?.storage_path;
      if(sourcePath){
        const {data:blob,error:downloadError}=await supabase.storage.from('campus-chat-media').download(sourcePath);
        if(downloadError||!blob)throw downloadError||new Error('The original attachment is unavailable.');
        const safeName=String(forwardMessage.metadata?.file_name||'attachment').replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100);
        copiedPath=target.id+'/'+userId+'/'+crypto.randomUUID()+'-'+safeName;
        const {error:uploadError}=await supabase.storage.from('campus-chat-media').upload(copiedPath,blob,{contentType:forwardMessage.metadata?.mime_type||blob.type||'application/octet-stream',upsert:false});
        if(uploadError)throw uploadError;
        metadata.storage_path=copiedPath;
        metadata.file_name=forwardMessage.metadata?.file_name||safeName;
        metadata.mime_type=forwardMessage.metadata?.mime_type||blob.type;
        metadata.size_bytes=forwardMessage.metadata?.size_bytes||blob.size;
      }
      const {data,error}=await (supabase as any).from('group_chat_messages').insert({
        group_id:target.id,sender_id:userId,body:forwardMessage.body,message_type:forwardMessage.message_type||'text',metadata,
      }).select('id').single();
      if(error)throw error;
      try{await writeSecurityAudit('group_chat_message',forwardMessage.id,'forward',{forwarded_message_id:data.id,from_group_id:selected?.id,to_group_id:target.id})}catch(auditError){console.error('Group message forward audit failed:',auditError)}
      setForwardMessage(null);setForwardTargetGroupId('');
      void qc.invalidateQueries({queryKey:['group-messages',target.id]});
      toast.success('Message forwarded');
    }catch(error:any){
      if(copiedPath)await supabase.storage.from('campus-chat-media').remove([copiedPath]);
      toast.error(error?.message||'Could not forward message');
    }finally{setForwarding(false)}
  };


  return <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
    <aside className="surface p-4">
      <div className="mb-4"><h2 className="font-bold">Your academic chats</h2><p className="mt-1 text-xs text-on-surface/50">You're automatically added to the rooms for your programme and faculty. Other departments' rooms stay private.</p></div>
      <div className="mb-4 rounded-md border border-primary/15 bg-primary/5 p-3"><div className="flex items-center justify-between"><span className="text-xs font-bold text-primary">Unread messages</span><span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-black text-on-primary">{totalUnread}</span></div></div>
      <div className="mb-2 text-[10px] font-black uppercase tracking-widest text-on-surface/40">Department</div>
      <div className="space-y-2">
        {departmentGroups.map((g:any)=><button key={g.id} onClick={()=>setSelected(g)} className={`w-full rounded-md border p-3 text-left transition ${selected?.id===g.id?'border-primary/40 bg-primary/10':'border-outline-variant bg-surface-container-high hover:border-primary/30'}`}>
          <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-bold">{g.department}</span>{Number(unreadByGroup.get(g.id)||0)>0&&<span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-black text-on-primary">{unreadByGroup.get(g.id)}</span>}</div>
          <div className="mt-1 text-[10px] text-on-surface/45">Department group</div>
        </button>)}
        {!departmentGroups.length&&<p className="rounded-md bg-surface-container-high p-3 text-xs text-on-surface/45">{course?'Your department room is being prepared.':'Choose your programme in your profile to unlock your department room.'}</p>}
      </div>
      <div className="mb-2 mt-5 text-[10px] font-black uppercase tracking-widest text-on-surface/40">Faculty</div>
      <div className="space-y-2">
        {facultyGroups.map((g:any)=><button key={g.id} onClick={()=>setSelected(g)} className={`w-full rounded-md border p-3 text-left transition ${selected?.id===g.id?'border-primary/40 bg-primary/10':'border-outline-variant bg-surface-container-high hover:border-primary/30'}`}>
          <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-bold">{g.faculty}</span>{Number(unreadByGroup.get(g.id)||0)>0&&<span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-black text-on-primary">{unreadByGroup.get(g.id)}</span>}</div>
          <div className="mt-1 text-[10px] text-on-surface/45">Faculty group</div>
        </button>)}
        {!facultyGroups.length&&<p className="rounded-md bg-surface-container-high p-3 text-xs text-on-surface/45">Your faculty room appears when your programme is matched to the academic directory.</p>}
      </div>
    </aside>
    <section className="surface flex min-h-[560px] flex-col overflow-hidden">
      {selected?<><header className="flex items-center justify-between border-b border-outline-variant px-4 py-3"><div><h2 className="font-bold">{selected.name}</h2><p className="text-[10px] text-on-surface/45">{selected.group_scope==='faculty'?'Faculty-wide conversation':'Programme / department conversation'} · {selected.university}</p></div><span className="rounded-full border border-primary/20 px-2 py-1 text-[9px] font-bold text-primary">MEMBERS ONLY</span></header>
        <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {(messages as any[]).map(m=>{const own=m.sender_id===userId;const seen=seenByMessage.get(m.id)||0;const deleted=Boolean(m.deleted_at);const canManage=own&&!deleted&&Date.now()-new Date(m.created_at).getTime()<60000;const reply=m.metadata?.reply_to_id?(messages as any[]).find(item=>item.id===m.metadata.reply_to_id):null;const messageReactions=reactionsByMessage.get(m.id)||[];return <div key={m.id} className={`flex ${own?'justify-end':'justify-start'}`}><div className={`max-w-[85%] rounded-xl border px-3 py-2 ${own?'border-primary/20 bg-primary/10':'border-outline-variant bg-surface-container-high'}`}><div className="mb-1 text-[10px] font-bold text-on-surface/45">{own?'You':m.profiles?.full_name||'Student'}</div>
            {deleted?<p className="py-1 text-xs italic text-on-surface/45">[Message deleted]</p>:<>
              {reply&&<div className="mb-2 rounded-md border-l-2 border-primary/50 bg-surface-container px-2 py-1 text-[10px]"><span className="font-bold text-primary">Replying to {reply.sender_id===userId?'yourself':reply.profiles?.full_name||'Student'}</span><p className="truncate text-on-surface/60">{reply.body||'Attachment'}</p></div>}
              {m.message_type==='image'&&m.mediaUrl&&<a href={m.mediaUrl} target="_blank" rel="noreferrer"><img src={m.mediaUrl} alt={m.metadata?.file_name||'Shared image'} loading="lazy" className="mb-2 max-h-64 max-w-full rounded-lg object-contain"/></a>}
              {m.message_type==='video'&&m.mediaUrl&&<video src={m.mediaUrl} controls playsInline preload="metadata" className="mb-2 max-h-64 max-w-full rounded-lg"/>}
              {editingMessageId===m.id?<div className="space-y-2"><textarea className="input w-full text-sm" rows={3} value={editText} onChange={event=>setEditText(event.target.value)} aria-label="Edit group message"/><div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={()=>{setEditingMessageId(null);setEditText('')}}>Cancel</button><button type="button" className="btn-primary" onClick={()=>void handleEdit(m.id)} disabled={!editText.trim()}>Save</button></div></div>:m.body&&m.body!=='Photo'&&m.body!=='Video'&&<p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>}
            </>}
            <div className="mt-1 flex items-center justify-end gap-1 text-[9px] text-on-surface/40">{new Date(m.created_at).toLocaleTimeString('en-NG',{hour:'2-digit',minute:'2-digit'})}{m.edited_at&&!deleted&&<span className="ml-1">· edited</span>}{own&&<span className={seen?'text-primary':'text-on-surface/40'}>{seen?'✓✓ Seen':'✓ Sent'}</span>}</div>
            {!deleted&&<div className="mt-2 flex flex-wrap items-center gap-1">{['👍','❤️','😂','🔥'].map(emoji=>{const count=messageReactions.filter((r:any)=>r.emoji===emoji).length;const active=messageReactions.some((r:any)=>r.emoji===emoji&&r.user_id===userId);return <button key={emoji} type="button" onClick={()=>void toggleReaction(m.id,emoji)} aria-label={`React ${emoji}`} className={`rounded-full border px-2 py-0.5 text-xs ${active?'border-primary/50 bg-primary/15':'border-outline-variant/70 bg-surface-container/50'}`}>{emoji}{count>0&&<span className="ml-1 text-[9px]">{count}</span>}</button>})}<button type="button" onClick={()=>setReplyTarget(m)} className="ml-1 text-[10px] font-semibold text-primary hover:underline">Reply</button><button type="button" onClick={()=>{setForwardMessage(m);setForwardTargetGroupId((groups as any[]).find(group=>group.id!==selected.id)?.id||'')}} className="text-[10px] font-semibold text-primary hover:underline"><Forward size={12} className="inline"/> Forward</button>{canManage&&<><button type="button" onClick={()=>{setEditingMessageId(m.id);setEditText(m.body)}} className="ml-1 text-[10px] font-semibold text-primary hover:underline"><Pencil size={12} className="inline"/> Edit</button><button type="button" onClick={()=>void handleDelete(m)} className="text-[10px] font-semibold text-error hover:underline"><Trash2 size={12} className="inline"/> Delete</button></>}</div>}
          </div></div>})}
          {!messages.length&&<div className="flex min-h-64 items-center justify-center text-center text-sm text-on-surface/40">This room is fresh. Start the conversation.</div>}
        </div>
        <footer className="border-t border-outline-variant p-3">
          {typingNames.length>0&&<p className="mb-2 px-1 text-[10px] font-semibold text-primary">{typingNames.join(', ')} {typingNames.length===1?'is':'are'} typing…</p>}
          {replyTarget&&<div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2"><div className="min-w-0"><p className="text-[10px] font-bold text-primary">Replying to {replyTarget.sender_id===userId?'yourself':replyTarget.profiles?.full_name||'Student'}</p><p className="truncate text-xs text-on-surface/60">{replyTarget.body||'Attachment'}</p></div><button type="button" className="icon-button" onClick={()=>setReplyTarget(null)} aria-label="Cancel reply"><X size={14}/></button></div>}
          <div className="mb-2 flex items-center gap-2"><button type="button" className="icon-button" onClick={()=>fileRef.current?.click()} disabled={uploading} title="Attach photo or video"><Paperclip size={17}/></button><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" className="hidden" onChange={e=>void sendMedia(e.target.files?.[0])}/><input className="input min-w-0 flex-1" placeholder="Write a message…" value={text} onChange={e=>updateTyping(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void sendText()}}}/><button className="btn-primary" onClick={()=>void sendText()} disabled={!text.trim()}><Send size={15}/></button></div>
          <div className="flex items-center justify-between gap-2"><input className="input min-w-0 flex-1 text-xs" placeholder="Caption for next photo/video (optional)" value={caption} onChange={e=>setCaption(e.target.value)}/><span className="shrink-0 text-[9px] text-on-surface/40">{uploading?'Uploading…':'Images ≤8 MB · Videos ≤16 MB'}</span></div>
        {forwardMessage&&<div className="modal-backdrop z-50"><button type="button" className="absolute inset-0" onClick={()=>{setForwardMessage(null);setForwardTargetGroupId('')}} aria-label="Close forward dialog"/><div className="modal-panel relative z-10"><div className="modal-header"><h2 className="font-bold">Forward message</h2><button type="button" className="icon-button" onClick={()=>setForwardMessage(null)} aria-label="Close forward dialog"><X size={16}/></button></div><div className="space-y-4 p-5"><p className="text-xs text-on-surface/55">Send this message to another academic room you belong to.</p><select className="input w-full" value={forwardTargetGroupId} onChange={event=>setForwardTargetGroupId(event.target.value)}><option value="">Choose a group</option>{(groups as any[]).filter(group=>group.id!==selected.id).map(group=><option key={group.id} value={group.id}>{group.group_scope==='faculty'?'Faculty · ':'Department · '}{group.name}</option>)}</select><div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={()=>setForwardMessage(null)}>Cancel</button><button type="button" className="btn-primary" onClick={()=>void handleForward()} disabled={!forwardTargetGroupId||forwarding}>{forwarding?'Forwarding…':'Forward'}</button></div></div></div></div>}
        </footer>
      </>:<div className="flex flex-1 items-center justify-center p-8 text-center"><div><MessageCircle className="mx-auto mb-3 text-primary" size={28}/><h2 className="font-bold">Your campus conversations</h2><p className="mt-1 max-w-sm text-sm text-on-surface/45">Pick your department or faculty room. Your memberships are managed automatically from your academic profile.</p></div></div>}
    </section>
  </div>
}
function Classes({university,userId}:{university:string;userId:string}){const qc=useQueryClient();const [show,setShow]=useState(false);const [course,setCourse]=useState('');const [title,setTitle]=useState('');const [details,setDetails]=useState('');const [materials,setMaterials]=useState('');const [alertTime,setAlertTime]=useState('');const {data:alerts=[]}=useQuery({queryKey:['class-alerts',university],enabled:!!university,queryFn:async()=>{const {data,error}=await supabase.from('class_alerts').select('*').eq('university',university).order('alert_time',{ascending:true}).limit(50);if(error)throw error;return data||[]}});const create=async()=>{const when=alertTime?new Date(alertTime).toISOString():new Date(Date.now()+3600000).toISOString();const {error}=await supabase.from('class_alerts').insert({course_code:course,title:title||`${course} class`,description:details,materials_needed:materials.split(',').map(x=>x.trim()).filter(Boolean),alert_time:when,created_by:userId,university});if(error)toast.error(error.message);else{setShow(false);setCourse('');setTitle('');setDetails('');setMaterials('');setAlertTime('');qc.invalidateQueries({queryKey:['class-alerts',university]});toast.success('Class alert sent')}};return <div className="space-y-4"><div className="surface flex items-center justify-between p-5"><div><h2 className="font-bold">Class & program alerts</h2><p className="text-sm text-[var(--md-on-surface)]/40">Send time, venue, details and what students need to bring.</p></div><button className="btn-primary" onClick={()=>setShow(true)}><Bell size={15}/> Send alert</button></div><div className="grid gap-3">{alerts.map((a:any)=><div key={a.id} className="surface p-4"><div className="flex items-start justify-between gap-3"><div><span className="tag tag-purple">{a.course_code}</span><h3 className="mt-2 font-bold">{a.title}</h3><p className="mt-1 text-sm text-[var(--md-on-surface)]/45">{a.description}</p></div><Bell size={16} className="text-primary"/></div>{Array.isArray(a.materials_needed)&&a.materials_needed.length>0&&<div className="mt-3 flex flex-wrap gap-2">{a.materials_needed.map((m:string)=><Link key={m} to={`/marketplace?search=${encodeURIComponent(m)}`} className="tag tag-green hover:brightness-125">Buy/rent {m}</Link>)}</div>}<div className="mt-3 text-xs text-[var(--md-on-surface)]/30">{new Date(a.alert_time).toLocaleString()}</div></div>)}</div>{show&&<div className="modal-backdrop"><div className="absolute inset-0" onClick={()=>setShow(false)}/><div className="modal-panel"><div className="modal-header"><h2 className="font-bold">Send class alert</h2><button className="icon-button" onClick={()=>setShow(false)}><X size={16}/></button></div><div className="space-y-4 p-5"><input className="input" placeholder="Course code" value={course} onChange={e=>setCourse(e.target.value)}/><input className="input" placeholder="Alert title" value={title} onChange={e=>setTitle(e.target.value)}/><input className="input" type="datetime-local" value={alertTime} onChange={e=>setAlertTime(e.target.value)}/><textarea className="input" rows={3} placeholder="Details, venue, lecturer, timing…" value={details} onChange={e=>setDetails(e.target.value)}/><input className="input" placeholder="Materials, comma separated" value={materials} onChange={e=>setMaterials(e.target.value)}/><button className="btn-primary w-full" onClick={create}>Broadcast alert</button></div></div></div>}</div>}
function Notes({university,userId}:{university:string;userId:string}){const qc=useQueryClient();const [course,setCourse]=useState('');const [title,setTitle]=useState('');const [url,setUrl]=useState('');const {data:notes=[]}=useQuery({queryKey:['notes',university],enabled:!!university,queryFn:async()=>{const {data,error}=await supabase.from('study_notes').select('*, profiles:uploader_id(full_name)').eq('university',university).eq('is_public',true).order('created_at',{ascending:false});if(error)throw error;return data||[]}});const add=async()=>{const {error}=await supabase.from('study_notes').insert({uploader_id:userId,university,course_code:course,title,file_url:url||null,is_public:true});if(error)toast.error(error.message);else{setCourse('');setTitle('');setUrl('');qc.invalidateQueries({queryKey:['notes',university]});toast.success('Note shared')}};return <div className="grid gap-4 lg:grid-cols-[360px_1fr]"><div className="surface p-5"><h2 className="font-bold">Share notes</h2><p className="mt-1 text-xs text-on-surface/50">Share links to PDFs, documents or useful resources.</p><div className="mt-4 space-y-3"><input className="input" placeholder="Course code" value={course} onChange={e=>setCourse(e.target.value)}/><input className="input" placeholder="Note title" value={title} onChange={e=>setTitle(e.target.value)}/><input className="input" placeholder="File URL" value={url} onChange={e=>setUrl(e.target.value)}/><button className="btn-primary w-full" onClick={add}><BookOpen size={15}/> Share note</button></div></div><div className="space-y-3">{notes.map((n:any)=><a key={n.id} href={n.file_url||'#'} target="_blank" rel="noreferrer" className="surface surface-interactive block p-4"><div className="flex items-center justify-between"><span className="tag tag-purple">{n.course_code}</span><FileText size={16} className="text-primary"/></div><h3 className="mt-3 font-bold">{n.title}</h3><p className="mt-1 text-xs text-on-surface/50">Shared by {n.profiles?.full_name||'student'} · {new Date(n.created_at).toLocaleDateString()}</p></a>)}{notes.length===0&&<div className="surface p-10 text-center text-[var(--md-on-surface)]/30">No shared notes yet.</div>}</div></div>}
function Places({university,userId}:{university:string;userId:string}){const qc=useQueryClient();const [name,setName]=useState('');const [type,setType]=useState('department');const [coords,setCoords]=useState('');const {data:places=[]}=useQuery({queryKey:['campus-places',university],enabled:!!university,queryFn:async()=>{const {data,error}=await supabase.from('campus_locations').select('*').eq('university',university).order('name');if(error)throw error;return data||[]}});const add=async()=>{const [lat,lng]=coords.split(',').map(Number);if(!name||!Number.isFinite(lat)||!Number.isFinite(lng))return toast.error('Add name and coordinates as lat,lng');const {error}=await supabase.from('campus_locations').insert({name,university,location_type:type,coordinates:{lat,lng},created_by:userId});if(error)toast.error(error.message);else{setName('');setCoords('');qc.invalidateQueries({queryKey:['campus-places',university]});toast.success('Place suggestion added')}};return <div className="space-y-4"><div className="surface p-5"><h2 className="font-bold">Campus navigation layer</h2><p className="mt-1 text-sm text-[var(--md-on-surface)]/40">Departments, offices, lecture halls and useful places can become shared navigation points.</p><div className="mt-4 grid gap-2 sm:grid-cols-[1fr_160px_180px_auto]"><input className="input" placeholder="Place name" value={name} onChange={e=>setName(e.target.value)}/><select className="input" value={type} onChange={e=>setType(e.target.value)}><option>department</option><option>office</option><option>lecture_hall</option><option>library</option><option>other</option></select><input className="input" placeholder="lat, lng" value={coords} onChange={e=>setCoords(e.target.value)}/><button className="btn-primary" onClick={add}>Suggest</button></div></div><div className="grid gap-3 sm:grid-cols-2">{places.map((p:any)=>{const c=p.coordinates||{};return <div key={p.id} className="surface p-4"><div className="flex items-start justify-between"><div><span className="tag tag-purple">{p.location_type}</span><h3 className="mt-2 font-bold">{p.name}</h3><p className="mt-1 text-xs text-on-surface/50">{p.description||'Campus location'}</p></div><MapPin className="text-primary" size={17}/></div><div className="mt-4"><a className="btn-secondary flex w-full justify-center" target="_blank" rel="noreferrer" href={externalMapsUrl(p.name,university)}>Open in Google Maps</a></div><div className="mt-2 text-[10px] text-[var(--md-on-surface)]/20">{c.lat},{c.lng}</div></div>})}</div></div>}
function Skills(){return <div className="surface p-6"><div className="flex items-start gap-4"><div className="grid h-12 w-12 place-items-center rounded-md bg-tertiary/10 text-[var(--md-secondary)]"><Zap/></div><div><h2 className="text-xl font-black">Rent a skill, not just an item</h2><p className="mt-1 max-w-xl text-sm text-[var(--md-on-surface)]/45">Campus Plug already has the student-services marketplace and gig booking foundation. Use it for tutoring, design, repairs, writing, errands and other time-based help.</p></div></div><div className="mt-6 grid gap-3 sm:grid-cols-3">{['Tutoring','Tech & repairs','Design & creative'].map(x=><Link key={x} to={`/gigs?category=${encodeURIComponent(x)}`} className="surface-interactive rounded-md border border-[var(--md-outline-variant)] bg-surface-container-high p-4"><div className="font-bold">{x}</div><div className="mt-1 text-xs text-on-surface/50">Browse available student skills →</div></Link>)}</div></div>}
