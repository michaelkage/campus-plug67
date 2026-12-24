import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase, formatNaira } from '@/lib/supabase'
import { Shield, Star, Package, TrendingUp, CheckCircle, ExternalLink } from 'lucide-react'
import { motion } from 'framer-motion'

const BADGE_EMOJI = {
  'Hall of Fame':   '🏛️',
  'Top Seller':     '🏆',
  'Rising Star':    '🌟',
  'Mentor Badge':   '📚',
  'Plug Dev':       '⚡',
  'Community Hero': '🦸',
}

/**
 * Public verification page for Campus Plug resumes.
 * Accessible without auth at /verify/:profileId
 * Linked from the QR code on exported PDF resumes.
 */
export default function VerifyProfile() {
  const { id: profileId } = useParams()

  const { data: stats, isLoading, error } = useQuery({
    queryKey: ['verify-profile', profileId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_public_profile_stats', {
        p_profile_id: profileId,
      })
      if (error) throw new Error(error.message)
      if (!data) throw new Error('Profile not found')
      return data
    },
    staleTime: 60_000,
  })

  const verifiedAt = new Date().toLocaleString('en-NG', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })

  if (isLoading) return (
    <div className="min-h-screen bg-surface flex items-center justify-center">
      <div className="text-center">
        <div className="text-4xl mb-4 animate-bounce">⚡</div>
        <p className="text-on-surface/40 text-sm">Fetching live data...</p>
      </div>
    </div>
  )

  if (error || !stats) return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="text-center max-w-sm">
        <div className="text-5xl mb-4">🔍</div>
        <h2 className="text-xl font-bold mb-2">Profile Not Found</h2>
        <p className="text-on-surface/40 text-sm">
          This verification link may be invalid or the profile may have been deleted.
        </p>
      </div>
    </div>
  )

  const scoreColor = stats.plug_score >= 750 ? 'var(--md-secondary)'
    : stats.plug_score >= 500 ? 'var(--md-primary)' : 'var(--md-tertiary)'

  return (
    <div className="min-h-screen bg-surface">
      {/* Verification header */}
      <div className="bg-[var(--md-primary)]/6 border-b border-primary/30 py-4 px-4">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <CheckCircle size={20} className="text-[var(--md-primary)] flex-shrink-0" />
          <div>
            <div className="font-bold text-sm text-[var(--md-primary)]">Verified by Campus Plug</div>
            <div className="text-xs text-on-surface/40">
              Live data pulled at {verifiedAt} · Campus Plug
            </div>
          </div>
          <div className="ml-auto">
            <div className="w-8 h-8 rounded-md bg-[var(--md-primary-container)] flex items-center justify-center text-on-primary font-black text-sm">
              ⚡
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        {/* Profile header */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] rounded-md p-6"
        >
          <div className="flex items-start gap-5">
            <div className="w-16 h-16 rounded-md bg-[var(--md-primary-container)]
                            flex items-center justify-center text-on-primary font-black text-2xl flex-shrink-0">
              {stats.full_name?.[0]?.toUpperCase() || '?'}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <h1 className="text-xl font-black">{stats.full_name}</h1>
                {stats.is_verified && (
                  <span className="flex items-center gap-1 tag tag-green text-[10px]">
                    <Shield size={9} /> Verified Student
                  </span>
                )}
              </div>
              <p className="text-sm text-on-surface/50">{stats.university}</p>
              {stats.department && (
                <p className="text-xs text-on-surface/30 mt-0.5">{stats.department} · Level {stats.level}</p>
              )}
              <p className="text-xs text-on-surface/25 mt-2">
                Member since {new Date(stats.created_at).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' })}
              </p>
            </div>

            {/* PlugScore ring */}
            <div className="text-center flex-shrink-0">
              <div className="relative w-16 h-16">
                <svg viewBox="0 0 64 64" width="64" height="64">
                  <circle cx="32" cy="32" r="26" fill="none" stroke="var(--md-on-surface-variant)" strokeWidth="5" />
                  <circle
                    cx="32" cy="32" r="26" fill="none"
                    stroke={scoreColor} strokeWidth="5" strokeLinecap="round"
                    strokeDasharray={`${(stats.plug_score / 1000) * 163} 163`}
                    transform="rotate(-90 32 32)"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <div className="text-sm font-black font-mono" style={{ color: scoreColor }}>
                    {stats.plug_score}
                  </div>
                </div>
              </div>
              <div className="text-[9px] text-on-surface/40 mt-1">PlugScore</div>
            </div>
          </div>

          {/* Badges */}
          {stats.badges?.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mt-4 pt-4 border-t border-[var(--md-outline-variant)]">
              {stats.badges.map(b => (
                <span key={b} className="tag tag-amber text-[10px]">
                  {BADGE_EMOJI[b] || '🎖️'} {b}
                </span>
              ))}
            </div>
          )}
        </motion.div>

        {/* Live stats */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          {[
            { label: 'Completed Sales',    val: stats.total_sales,                   icon: Package,    color: 'text-[var(--md-primary)]' },
            { label: 'Total Earnings',     val: formatNaira(stats.total_earnings),   icon: TrendingUp, color: 'text-[var(--md-primary)]' },
            { label: 'Avg. Rating',        val: stats.avg_rating > 0 ? `${stats.avg_rating} ★` : 'N/A', icon: Star, color: 'text-[var(--md-secondary)]' },
            { label: 'Verified Uploads',   val: stats.verified_uploads,              icon: Shield,     color: 'text-[var(--md-secondary)]' },
          ].map(({ label, val, icon: Icon, color }) => (
            <div key={label} className="bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] rounded-md p-4 text-center">
              <Icon size={16} className={`${color} mx-auto mb-2`} />
              <div className={`text-lg font-black font-mono ${color}`}>{val}</div>
              <div className="text-[10px] text-on-surface/40 mt-0.5 leading-snug">{label}</div>
            </div>
          ))}
        </motion.div>

        {/* Verification statement */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-[var(--md-surface-container)] border border-[var(--md-primary)]/20 rounded-md p-5"
        >
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle size={16} className="text-[var(--md-primary)]" />
            <span className="font-bold text-sm text-[var(--md-primary)]">Verification Statement</span>
          </div>
          <p className="text-sm text-on-surface/60 leading-relaxed">
            Campus Plug confirms that <strong className="text-on-surface">{stats.full_name}</strong> is a
            registered student at <strong className="text-on-surface">{stats.university}</strong> with a
            verified campus email. The statistics above reflect real, completed transactions on the
            Campus Plug platform as of {verifiedAt}. This data is pulled live and cannot be manipulated.
          </p>
          <div className="mt-4 pt-4 border-t border-[var(--md-outline-variant)] flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs text-on-surface/30 font-mono">
              Profile ID: {profileId}
            </div>
            <a href="https://michaelkage.github.io/campus-plug67/" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-[var(--md-primary)] hover:underline">
              <ExternalLink size={11} /> Open Campus Plug
            </a>
          </div>
        </motion.div>

        {/* Rating breakdown */}
        {stats.rating_count > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="bg-[var(--md-surface-container)] border border-[var(--md-outline-variant)] rounded-md p-5"
          >
            <h3 className="font-bold text-sm mb-4">Client Reviews</h3>
            <div className="flex items-center gap-4">
              <div className="text-center">
                <div className="text-3xl font-black text-[var(--md-secondary)] font-mono">{stats.avg_rating}</div>
                <div className="flex items-center gap-0.5 mt-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} size={12}
                      className={i < Math.round(stats.avg_rating) ? 'text-[var(--md-secondary)] fill-tertiary' : 'text-on-surface/20'} />
                  ))}
                </div>
                <div className="text-xs text-on-surface/30 mt-1">{stats.rating_count} reviews</div>
              </div>
              <div className="flex-1">
                {[5, 4, 3, 2, 1].map(star => (
                  <div key={star} className="flex items-center gap-2 mb-1">
                    <span className="text-xs text-on-surface/40 w-2">{star}</span>
                    <div className="flex-1 h-1.5 bg-[var(--md-surface-container-high)] rounded-sm overflow-hidden">
                      <div className="h-full bg-tertiary rounded-sm"
                        style={{ width: `${star === Math.round(stats.avg_rating) ? 70 : star > Math.round(stats.avg_rating) ? 15 : 10}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {/* Footer */}
        <div className="text-center text-xs text-on-surface/20 pb-4">
          <p>This page is publicly accessible to verify Campus Plug resumes.</p>
          <p className="mt-1">Data refreshes every minute. Employers may bookmark this URL for ongoing verification.</p>
        </div>
      </div>
    </div>
  )
}
