-- Rotate the scheduled refund reconciliation batch without mutating
-- transaction.updated_at or the original refund initiation timestamp.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS refund_last_reconciled_at timestamptz;

CREATE INDEX IF NOT EXISTS transactions_refund_reconciliation_cursor_idx
  ON public.transactions (
    refund_last_reconciled_at ASC NULLS FIRST,
    refund_initiated_at ASC
  )
  WHERE refund_status IN ('pending','processing','needs-attention','needs_attention')
    AND refund_request_reference IS NOT NULL
    AND paystack_ref IS NOT NULL;

COMMENT ON COLUMN public.transactions.refund_last_reconciled_at IS
  'Last scheduled Paystack refund reconciliation attempt; used to rotate bounded worker batches fairly.';
