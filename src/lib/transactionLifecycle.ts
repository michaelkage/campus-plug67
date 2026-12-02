export const TRANSACTION_STATUSES = [
  'pending',
  'locked',
  'meetup_initiated',
  'release_requested',
  'disputed',
  'released',
  'cancelled',
  // Legacy persisted value. Terminal for transitions, but not proof of payout.
  'completed',
] as const

export type TransactionStatus = typeof TRANSACTION_STATUSES[number]
export type TransactionPayoutStatus = 'not_applicable' | 'pending' | 'approved_for_settlement' | 'processing' | 'needs_attention' | 'paid' | 'failed' | string

export type TransactionLifecycleInput = {
  status?: string | null
  handshake_receipt_buffer?: string | null
  auto_release_at?: string | null
  escrow_status?: string | null
  payout_status?: TransactionPayoutStatus | null
  payout_failure_reason?: string | null
  refund_status?: string | null
  payment_method?: string | null
}

export type TransactionLifecycle = {
  status: TransactionStatus | 'unknown'
  phase: 'payment' | 'protected' | 'meetup' | 'inspection' | 'seller_release_window' | 'dispute' | 'resolution' | 'cancelled' | 'unknown'
  title: string
  description: string
  tone: 'neutral' | 'info' | 'warning' | 'danger' | 'success'
  handoffConfirmed: boolean
  inspectionDeadline: string | null
  payout: {
    status: string
    title: string
    description: string
    settled: boolean
  }
  canDispute: boolean
  terminal: boolean
}

const TERMINAL_STATUSES = new Set(['released', 'cancelled', 'completed'])
const DISPUTABLE_STATUSES = new Set(['locked', 'meetup_initiated', 'release_requested'])

export function canOpenTransactionDispute(
  tx: TransactionLifecycleInput | null | undefined,
  now = Date.now(),
): boolean {
  if (!tx || !DISPUTABLE_STATUSES.has(tx.status ?? '')) return false
  if (tx.status !== 'release_requested' || !tx.auto_release_at) return true
  const deadline = new Date(tx.auto_release_at).getTime()
  return Number.isFinite(deadline) && deadline > now
}

function payoutPresentation(tx: TransactionLifecycleInput) {
  const status = tx.payout_status ?? 'not_applicable'
  if (status === 'paid') {
    if (tx.payment_method === 'campus_wallet') {
      return {
        status,
        title: 'Campus Wallet credited',
        description: "The seller's Campus Wallet was credited with PlugCredit. No external bank payout occurred.",
        settled: true,
      }
    }
    return { status, title: 'Bank transfer successful', description: 'Paystack marked the bank transfer successful. The recipient bank may take additional time to post the funds.', settled: true }
  }
  if (status === 'failed') {
    return { status, title: 'Payout needs attention', description: 'The transaction is resolved, but the payout failed and needs reconciliation.', settled: false }
  }
  if (status === 'needs_attention') {
    return {
      status,
      title: 'Payout needs manual approval',
      description: tx.payout_failure_reason || 'Paystack requires merchant approval or manual reconciliation before the seller can be paid.',
      settled: false,
    }
  }
  if (status === 'processing' || status === 'approved_for_settlement') {
    return { status, title: 'Payout processing', description: 'The transaction is resolved. The payment provider is still processing the seller payout.', settled: false }
  }
  return { status, title: 'Settlement status unavailable', description: 'Check the latest server settlement record before treating the seller as paid.', settled: false }
}

export function deriveTransactionLifecycle(
  tx: TransactionLifecycleInput | null | undefined,
  now = Date.now(),
): TransactionLifecycle {
  const status = TRANSACTION_STATUSES.includes(tx?.status as TransactionStatus)
    ? tx!.status as TransactionStatus
    : 'unknown'
  const handoffConfirmed = Boolean(tx?.handshake_receipt_buffer)
  const inspectionDeadline = tx?.auto_release_at ?? null
  const payout = payoutPresentation(tx ?? {})

  const base: Pick<TransactionLifecycle, 'status' | 'handoffConfirmed' | 'inspectionDeadline' | 'payout' | 'canDispute' | 'terminal'> = {
    status,
    handoffConfirmed,
    inspectionDeadline,
    payout,
    canDispute: canOpenTransactionDispute(tx, now),
    terminal: TERMINAL_STATUSES.has(status),
  }

  switch (status) {
    case 'pending':
      return { ...base, phase: 'payment', title: 'Awaiting payment verification', description: 'The transaction is created. The purchase is not protected until payment is confirmed.', tone: 'warning' }
    case 'locked':
      return { ...base, phase: 'protected', title: 'Funds protected in escrow', description: 'Payment is confirmed and the funds remain locked while the parties arrange the handoff.', tone: 'info' }
    case 'meetup_initiated':
      return { ...base, phase: 'meetup', title: 'Meetup in progress', description: 'The seller has started the meetup. Complete the verified handoff before any payout can occur.', tone: 'info' }
    case 'release_requested':
      if (handoffConfirmed) {
        const expired = inspectionDeadline ? new Date(inspectionDeadline).getTime() <= now : false
        return {
          ...base,
          phase: 'inspection',
          title: expired ? 'Inspection window ended · settlement pending' : 'Handoff confirmed · inspection in progress',
          description: expired
            ? 'The inspection deadline has passed. The server settlement process must still confirm the payout.'
            : 'The QR handoff is recorded. Funds remain locked during the two-hour inspection window; either participant can open a dispute before it expires. QR confirmation is not a payout.',
          tone: expired ? 'warning' : 'info',
        }
      }
      return { ...base, phase: 'seller_release_window', title: 'Seller requested release', description: 'The seller requested release. Either participant may dispute during the configured window. If no dispute is filed, server settlement is triggered at the deadline; seller payout confirmation follows separately.', tone: 'warning' }
    case 'disputed':
      return { ...base, phase: 'dispute', title: 'Dispute under review', description: 'Automatic settlement is paused while the dispute is resolved. Funds remain protected pending the authoritative verdict.', tone: 'danger', canDispute: false }
    case 'released':
    case 'completed':
      return {
        ...base,
        phase: 'resolution',
        title: payout.settled ? 'Transaction settled' : 'Transaction resolved · payout pending',
        description: payout.settled
          ? 'The transaction has been resolved and seller settlement is recorded.'
          : payout.status === 'needs_attention'
            ? payout.description
            : 'The transaction resolution is recorded, but seller payout is not yet confirmed. Do not treat this as paid.',
        tone: payout.settled ? 'success' : 'warning',
      }
    case 'cancelled': {
      const refundStatus = tx?.refund_status ?? null
      if (refundStatus === 'processed') {
        return { ...base, phase: 'cancelled', title: 'Transaction cancelled · refund complete', description: 'Paystack confirmed that the buyer refund was processed. Bank posting may still take additional time.', tone: 'success' }
      }
      if (refundStatus === 'pending' || refundStatus === 'processing') {
        return { ...base, phase: 'cancelled', title: 'Refund in progress', description: 'Paystack has accepted the refund request, but the refund is not complete yet. The listing stays unavailable until the provider confirms processing.', tone: 'warning' }
      }
      if (refundStatus === 'needs-attention' || refundStatus === 'needs_attention') {
        return { ...base, phase: 'cancelled', title: 'Refund needs attention', description: 'Paystack needs additional customer bank details before the refund can continue. The refund is not complete and requires support follow-up.', tone: 'warning' }
      }
      if (refundStatus === 'failed') {
        return { ...base, phase: 'cancelled', title: 'Refund failed · retry required', description: 'Paystack could not complete the refund. The buyer has not been refunded; the provider failure must be reconciled and a new refund attempt made.', tone: 'danger' }
      }
      return { ...base, phase: 'cancelled', title: 'Transaction cancelled', description: 'The transaction is cancelled. Check the refund record for confirmation that money has returned to the buyer.', tone: 'neutral' }
    }
    default:
      return { ...base, phase: 'unknown', title: 'Transaction status unavailable', description: 'The server status could not be mapped to a known transaction stage. No financial action should be inferred.', tone: 'neutral', canDispute: false, terminal: false }
  }
}
