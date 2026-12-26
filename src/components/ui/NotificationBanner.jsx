import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useNotifications } from '@/hooks/useRealtime'
import { useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import { getNotificationPath } from '@/lib/notificationNavigation'

const TYPE_ICON = {
  transaction_complete: '✅',
  funds_released: '💰',
  payment_locked: '🔐',
  credit_topup: '💳',
  badge_earned: '🏆',
  new_message: '💬',
  class_alert: '🎓',
  lostfound_match: '🔍',
}

export default function NotificationBanner() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const seenRef = useRef(new Set())

  useNotifications(user?.id, (incoming) => {
    const items = (Array.isArray(incoming) ? incoming : [incoming]).filter(item => item?.id)
    const fresh = items.filter(item => {
      if (seenRef.current.has(item.id)) return false
      seenRef.current.add(item.id)
      return true
    })
    if (seenRef.current.size > 300) seenRef.current = new Set([...seenRef.current].slice(-150))

    for (const notif of fresh.slice(-3)) {
      const icon = TYPE_ICON[notif.type] || '🔔'
      let toastId
      const open = async () => {
        const { data, error } = await supabase.from('notifications')
          .update({ read: true })
          .eq('id', notif.id)
          .eq('user_id', user.id)
          .select('id')
          .maybeSingle()
        if (error || !data?.id) {
          toast.error('Could not open this notification. Please try again.')
          return
        }
        void qc.invalidateQueries({ queryKey: ['unread-notifications', user.id] })
        void qc.invalidateQueries({ queryKey: ['notifications', user.id] })
        toast.dismiss(toastId)
        navigate(getNotificationPath(notif))
      }
      toastId = toast.custom((t) => (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Open notification: ${notif.title || 'Campus Plug update'}`}
          onClick={() => { void open() }}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); void open() } }}
          className={`flex w-full max-w-[360px] cursor-pointer items-start gap-3 rounded-md border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] p-4 text-left shadow-none transition-all ${t.visible ? 'animate-fade-up' : 'opacity-0'}`}
        >
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-sm bg-[var(--md-primary-container)] text-lg">{icon}</span>
          <span role="status" aria-live="polite" aria-atomic="true" className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[var(--md-on-surface)]">{notif.title || 'Campus Plug update'}</span>
            {notif.body && <span className="mt-1 block text-xs leading-relaxed text-[var(--md-on-surface-variant)]">{notif.body}</span>}
            <span className="mt-2 block text-[10px] font-semibold text-[var(--md-primary)]">Tap to open</span>
          </span>
          <button type="button" aria-label={`Dismiss notification: ${notif.title || 'Campus Plug update'}`} className="cp-focus-ring -mr-2 -mt-2 inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-highest)]" onClick={event => { event.stopPropagation(); toast.dismiss(t.id) }}><X size={18} aria-hidden="true" /></button>
        </div>
      ), { duration: 7000 })
    }

    void qc.invalidateQueries({ queryKey: ['unread-notifications', user?.id] })
    void qc.invalidateQueries({ queryKey: ['notifications', user?.id] })
  })

  return null
}
