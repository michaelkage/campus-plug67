import { useState } from 'react'
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'

function formatKobo(value) {
  return (Number(value || 0) / 100).toLocaleString('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 2,
  })
}

async function readFunctionError(error) {
  const context = error?.context
  if (context) {
    const payload = await context.clone().json().catch(() => null)
    if (typeof payload?.error === 'string') return payload.error
  }
  return error?.message || 'Payout verification failed'
}

export default function PayoutRecoveryPanel({ data, loading, onRefresh }) {
  const [notes, setNotes] = useState({})
  const [confirmations, setConfirmations] = useState({})
  const [notFound, setNotFound] = useState({})
  const [busy, setBusy] = useState({})

  const verify = async (row, confirmNotCreated = false) => {
    const reference = String(row.reference || '').trim()
    const note = String(notes[reference] || '').trim()
    if (!reference) {
      toast.error('This payout has no provider reference and cannot be reconciled.')
      return
    }
    if (note.length < 20 || note.length > 500) {
      toast.error('Add an audit note between 20 and 500 characters.')
      return
    }
    if (confirmNotCreated && confirmations[reference] !== true) {
      toast.error('Confirm that you independently checked this exact reference in Paystack.')
      return
    }

    setBusy(current => ({ ...current, [reference]: true }))
    try {
      const { data: result, error } = await supabase.functions.invoke(
        'resolve-paystack-payout-attention',
        { body: { reference, note, confirm_not_created: confirmNotCreated } },
      )
      if (error) {
        const message = await readFunctionError(error)
        if (message.toLowerCase().includes('paystack returned no transfer')) {
          setNotFound(current => ({ ...current, [reference]: true }))
        }
        throw new Error(message)
      }
      if (result?.error) throw new Error(result.error)

      setNotFound(current => ({ ...current, [reference]: false }))
      setConfirmations(current => ({ ...current, [reference]: false }))
      setNotes(current => ({ ...current, [reference]: '' }))
      toast.success(
        result?.resolution === 'provider_confirmed_not_created'
          ? 'Paystack confirmed no transfer exists. The decision is audited; retry eligibility remains server-controlled.'
          : result?.resolution === 'manual_review'
            ? 'Provider details did not match. The payout remains in manual review.'
            : 'Paystack status verified and recorded. No new transfer was created.',
      )
      await onRefresh?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Payout verification failed')
    } finally {
      setBusy(current => ({ ...current, [reference]: false }))
    }
  }

  const queue = data?.payout_attention || []
  const audit = data?.payout_operator_audit || []

  return (
    <div className="space-y-4">
      <section className="surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-black">Seller payout recovery</h3>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[var(--md-on-surface)]/55">
              Verification checks the exact Paystack reference, amount, NGN currency and original beneficiary.
              This control never creates or resends a transfer. Confirming that no transfer exists requires a fresh
              provider 404, a 30-minute minimum age, no recorded provider transfer IDs and an operator note.
            </p>
          </div>
          <button type="button" className="btn-secondary min-h-11 text-sm" onClick={() => void onRefresh?.()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''}/> Refresh payouts
          </button>
        </div>

        {loading && !data ? (
          <p className="py-8 text-center text-sm text-on-surface-variant" role="status">Loading payout attempts…</p>
        ) : queue.length === 0 ? (
          <p className="py-8 text-center text-sm text-on-surface-variant" role="status">No seller payouts currently require attention.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {queue.map(row => {
              const reference = String(row.reference || '')
              const note = String(notes[reference] || '')
              const isBusy = busy[reference] === true
              const eligible = row.status === 'needs_attention'
              return (
                <article key={row.transfer_id} className="rounded-lg border border-[var(--md-outline-variant)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black uppercase">{String(row.status || 'unknown').replaceAll('_', ' ')}</span>
                        {eligible && <span className="rounded-sm bg-error/10 px-2 py-1 text-[10px] font-bold text-error">Manual attention</span>}
                      </div>
                      <p className="mt-2 break-all font-mono text-xs">{reference || 'Missing provider reference'}</p>
                      <p className="mt-1 text-[11px] text-on-surface/50">Transaction {row.transaction_id}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm font-black">{formatKobo(row.amount_kobo)}</p>
                      <p className="mt-1 text-[11px] text-on-surface/45">Attempt {row.attempt_number} · Updated {row.updated_at ? new Date(row.updated_at).toLocaleString() : 'unknown'}</p>
                    </div>
                  </div>
                  {(row.failure_reason || row.provider_message) && (
                    <p className="mt-3 rounded-md bg-surface-container p-3 text-xs text-on-surface/65">
                      {row.failure_reason || row.provider_message}
                    </p>
                  )}
                  {eligible ? (
                    <div className="mt-3 space-y-2">
                      <label className="block space-y-1 text-xs font-semibold">
                        Operator audit note
                        <textarea
                          className="input min-h-20 w-full resize-y"
                          value={note}
                          maxLength={500}
                          onChange={event => setNotes(current => ({ ...current, [reference]: event.target.value }))}
                          placeholder="Record what you checked. Do not include bank account numbers, OTPs or secrets."
                          aria-label={`Audit note for payout ${reference}`}
                          disabled={isBusy}
                        />
                      </label>
                      <button type="button" className="btn-secondary min-h-11 text-xs" onClick={() => void verify(row)} disabled={isBusy || note.trim().length < 20}>
                        <RefreshCw size={14} className={isBusy ? 'animate-spin' : ''}/> Verify with Paystack
                      </button>
                      {notFound[reference] === true && (
                        <div className="rounded-md border border-error/25 p-3">
                          <p className="mb-2 text-xs leading-relaxed text-on-surface/70">
                            Paystack returned 404. Before confirming, independently inspect this exact reference in the correct Paystack Dashboard environment.
                          </p>
                          <label className="flex items-start gap-2 text-xs leading-relaxed">
                            <input
                              type="checkbox"
                              className="mt-0.5"
                              checked={confirmations[reference] === true}
                              onChange={event => setConfirmations(current => ({ ...current, [reference]: event.target.checked }))}
                              disabled={isBusy}
                            />
                            <span>I independently checked this exact reference in the correct Paystack Dashboard environment and confirmed no transfer exists. I understand retry eligibility remains controlled by the server.</span>
                          </label>
                          <button
                            type="button"
                            className="btn-primary mt-3 min-h-11 text-xs"
                            onClick={() => void verify(row, true)}
                            disabled={isBusy || note.trim().length < 20 || confirmations[reference] !== true}
                          >
                            <ShieldCheck size={14}/> Confirm no transfer exists
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-on-surface/50">
                      This status is visible for monitoring. Manual recovery is only available after the server marks an attempt as needs attention.
                    </p>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className="surface overflow-hidden">
        <div className="border-b border-[var(--md-outline-variant)] p-5">
          <div className="flex items-center gap-2"><AlertTriangle size={16} className="text-primary"/><h3 className="font-black">Recent payout operator audit</h3></div>
          <p className="mt-1 text-xs text-on-surface/45">Append-only history of provider-confirmed recovery decisions.</p>
        </div>
        {audit.length === 0 ? (
          <p className="p-5 text-sm text-on-surface-variant" role="status">No manual payout recovery decisions recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-[var(--md-outline-variant)]"><th className="p-3">Reference</th><th className="p-3">Action</th><th className="p-3">Operator</th><th className="p-3">Provider result</th><th className="p-3">Approved amount</th><th className="p-3">Observed amount</th><th className="p-3">Audit note</th><th className="p-3">Recorded</th></tr></thead>
              <tbody>{audit.map(item => (
                <tr key={item.id} className="border-b border-[var(--md-outline-variant)]">
                  <td className="p-3 font-mono">{item.provider_reference}</td>
                  <td className="p-3 whitespace-nowrap">{String(item.action || '').replaceAll('_', ' ')}</td>
                  <td className="p-3 font-mono">{item.operator_id}</td>
                  <td className="p-3 whitespace-nowrap">{item.provider_http_status} · {item.provider_status || 'unknown'}</td>
                  <td className="p-3 whitespace-nowrap">{item.amount_kobo == null ? '—' : formatKobo(item.amount_kobo)} {item.currency || ''}</td>
                  <td className="p-3 whitespace-nowrap">{item.provider_amount_kobo == null ? '—' : formatKobo(item.provider_amount_kobo)} {item.provider_currency || ''}</td>
                  <td className="p-3 min-w-64 whitespace-pre-wrap">{item.note}</td>
                  <td className="p-3 whitespace-nowrap">{new Date(item.created_at).toLocaleString()}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
