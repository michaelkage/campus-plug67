-- Consolidated forward-only M17 financial operations hardening.
-- Fair refund reconciliation, immutable provider mismatch evidence,
-- read-only admin visibility, and guarded post-release refund finalization.
-- The historical intermediate block-only migration is intentionally omitted;
-- this migration installs only the final guarded state.

-- ===== Source section 1 =====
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


-- ===== Source section 2 =====
-- Preserve both the approved payout and the exact provider values when
-- an operator reviews a Paystack mismatch. Expected values remain the inputs
-- to the authoritative payout recorder; observed values are audit-only.
ALTER TABLE public.seller_payout_operator_audit
  ADD COLUMN IF NOT EXISTS provider_amount_kobo bigint,
  ADD COLUMN IF NOT EXISTS provider_currency text;

CREATE OR REPLACE FUNCTION public.record_paystack_transfer_with_operator_audit(
  p_reference text,
  p_status text,
  p_amount bigint,
  p_currency text,
  p_recipient_code text,
  p_transfer_code text,
  p_provider_transfer_id text,
  p_message text,
  p_operator_id uuid,
  p_action text,
  p_provider_http_status integer,
  p_provider_status text,
  p_note text,
  p_provider_amount bigint DEFAULT NULL,
  p_provider_currency text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_transfer public.seller_payout_transfers%ROWTYPE;
  v_tx public.transactions%ROWTYPE;
  v_result jsonb;
  v_note text := trim(COALESCE(p_note, ''));
  v_action text := lower(COALESCE(p_action, ''));
  v_provider_status text := lower(trim(COALESCE(p_provider_status, '')));
BEGIN
  IF COALESCE(auth.jwt() ->> 'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required';
  END IF;
  IF p_reference IS NULL OR p_operator_id IS NULL
     OR v_action NOT IN ('provider_status_reconciled','provider_mismatch_reviewed')
     OR p_provider_http_status NOT BETWEEN 200 AND 299
     OR length(v_note) < 20 OR length(v_note) > 500
     OR length(v_provider_status) < 1 OR length(v_provider_status) > 40
     OR p_amount IS NULL OR p_amount <= 0
     OR upper(COALESCE(p_currency,'')) <> 'NGN' THEN
    RAISE EXCEPTION 'Invalid operator reconciliation audit details';
  END IF;
  IF (v_action = 'provider_status_reconciled' AND lower(COALESCE(p_status,'')) = 'needs_attention')
     OR (v_action = 'provider_mismatch_reviewed' AND lower(COALESCE(p_status,'')) <> 'needs_attention') THEN
    RAISE EXCEPTION 'Operator audit action does not match the recorded provider outcome';
  END IF;

  SELECT * INTO v_transfer
    FROM public.seller_payout_transfers
   WHERE reference = p_reference
   FOR UPDATE;
  IF NOT FOUND OR v_transfer.status <> 'needs_attention' THEN
    RAISE EXCEPTION 'Only a payout requiring manual attention can be operator-reconciled';
  END IF;

  SELECT * INTO v_tx
    FROM public.transactions
   WHERE id = v_transfer.transaction_id
   FOR UPDATE;
  IF NOT FOUND OR v_tx.seller_id <> v_transfer.seller_id
     OR v_tx.status NOT IN ('released','completed')
     OR v_tx.payment_verified IS DISTINCT FROM true
     OR v_tx.payout_status IS DISTINCT FROM 'needs_attention'
     OR v_tx.payout_reference IS DISTINCT FROM v_transfer.reference
     OR COALESCE(v_tx.payment_method,'paystack') = 'campus_wallet' THEN
    RAISE EXCEPTION 'Payout transaction no longer matches the operator reconciliation target';
  END IF;

  v_result := public.record_paystack_transfer(
    p_reference,p_status,p_amount,p_currency,p_recipient_code,
    p_transfer_code,p_provider_transfer_id,p_message
  );

  INSERT INTO public.seller_payout_operator_audit (
    transfer_id,transaction_id,operator_id,action,provider_reference,
    provider_http_status,provider_status,provider_transfer_code,
    provider_transfer_id,amount_kobo,currency,provider_amount_kobo,provider_currency,note
  ) VALUES (
    v_transfer.id,v_tx.id,p_operator_id,v_action,v_transfer.reference,
    p_provider_http_status,v_provider_status,p_transfer_code,
    p_provider_transfer_id,p_amount,upper(p_currency),p_provider_amount,upper(COALESCE(p_provider_currency,'')),v_note
  );

  RETURN jsonb_build_object(
    'success',true,
    'result',v_result,
    'audit_recorded',true,
    'audit_action',v_action
  );
END;
$function$;


REVOKE ALL ON FUNCTION public.record_paystack_transfer_with_operator_audit(
  text,text,bigint,text,text,text,text,text,uuid,text,integer,text,text,bigint,text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_paystack_transfer_with_operator_audit(
  text,text,bigint,text,text,text,text,text,uuid,text,integer,text,text,bigint,text
) TO service_role;


-- The earlier manual-404 audit schema predates provider-status reconciliation.
-- Extend it without weakening append-only evidence or the service-role boundary.
ALTER TABLE public.seller_payout_operator_audit
  ADD COLUMN IF NOT EXISTS provider_status text,
  ADD COLUMN IF NOT EXISTS provider_transfer_code text,
  ADD COLUMN IF NOT EXISTS provider_transfer_id text,
  ADD COLUMN IF NOT EXISTS amount_kobo bigint,
  ADD COLUMN IF NOT EXISTS currency text;

ALTER TABLE public.seller_payout_operator_audit
  DROP CONSTRAINT IF EXISTS seller_payout_operator_audit_action_check;
ALTER TABLE public.seller_payout_operator_audit
  ADD CONSTRAINT seller_payout_operator_audit_action_check
  CHECK (action IN ('confirmed_not_created','provider_status_reconciled','provider_mismatch_reviewed'));

ALTER TABLE public.seller_payout_operator_audit
  DROP CONSTRAINT IF EXISTS seller_payout_operator_audit_provider_http_status_check;
ALTER TABLE public.seller_payout_operator_audit
  ADD CONSTRAINT seller_payout_operator_audit_provider_http_status_check
  CHECK (provider_http_status BETWEEN 200 AND 599);

-- ===== Source section 3 =====
-- Expose both the approved payout amount and the observed provider
-- amount/currency in the read-only financial operations workbench.
CREATE OR REPLACE FUNCTION public.get_admin_financial_operations_snapshot(
  p_limit integer DEFAULT 30
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := COALESCE(p_limit, 30);
  v_result jsonb;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin required';
  END IF;
  IF v_limit < 1 OR v_limit > 100 THEN
    RAISE EXCEPTION 'Limit must be between 1 and 100';
  END IF;

  SELECT jsonb_build_object(
    'generated_at', now(),
    'counts', jsonb_build_object(
      'refund_attention', (
        SELECT count(*) FROM public.transactions t
        WHERE t.refund_status IN ('failed','needs-attention','needs_attention')
           OR (t.refund_status IN ('pending','processing')
               AND COALESCE(t.refund_initiated_at,t.updated_at,t.created_at) <= now() - interval '15 minutes')
      ),
      'failed_payment_events', (
        SELECT count(*) FROM public.payment_events p
        WHERE p.processing_status = 'failed'
      ),
      'missing_journal_postings', (
        SELECT count(*) FROM public.transactions t
        WHERE t.payment_verified IS TRUE
          AND COALESCE(t.payment_method,'paystack') <> 'campus_wallet'
          AND (
            NOT EXISTS (
              SELECT 1 FROM public.financial_journal_transactions j
              WHERE j.idempotency_key = 'paystack-escrow-funded:' || t.id::text
            )
            OR (t.status IN ('released','completed') AND NOT EXISTS (
              SELECT 1 FROM public.financial_journal_transactions j
              WHERE j.idempotency_key = 'paystack-escrow-released:' || t.id::text
            ))
            OR (t.refund_status = 'processed' AND NOT EXISTS (
              SELECT 1 FROM public.financial_journal_transactions j
              WHERE j.idempotency_key = 'paystack-escrow-refunded:' || t.id::text
            ))
            OR EXISTS (
              SELECT 1 FROM public.seller_payout_transfers p
              WHERE p.transaction_id = t.id AND p.status = 'success'
                AND NOT EXISTS (
                  SELECT 1 FROM public.financial_journal_transactions j
                  WHERE j.idempotency_key = 'paystack-payout:' || p.reference || ':success'
                )
            )
            OR EXISTS (
              SELECT 1 FROM public.seller_payout_transfers p
              WHERE p.transaction_id = t.id AND p.status = 'reversed'
                AND NOT EXISTS (
                  SELECT 1 FROM public.financial_journal_transactions j
                  WHERE j.idempotency_key = 'paystack-payout:' || p.reference || ':success'
                )
            )
            OR EXISTS (
              SELECT 1 FROM public.seller_payout_transfers p
              WHERE p.transaction_id = t.id AND p.status = 'reversed'
                AND NOT EXISTS (
                  SELECT 1 FROM public.financial_journal_transactions j
                  WHERE j.idempotency_key = 'paystack-payout:' || p.reference || ':reversed'
                )
            )
          )
      ),
      'unmirrored_wallet_entries', (
        SELECT count(*) FROM public.financial_ledger f
        WHERE f.source = 'plug_credit_ledger'
          AND f.reference_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'financial-ledger:' || f.id::text
          )
      ),
      'disputed_transactions', (
        SELECT count(*) FROM public.transactions WHERE status = 'disputed'
      ),
      'journal_balance_imbalances', (
        SELECT count(*) FROM public.financial_journal_trial_balance WHERE imbalance <> 0
      ),
      'payout_attention', (
        SELECT count(*)
        FROM public.seller_payout_transfers p
        JOIN public.transactions t ON t.id = p.transaction_id
        WHERE (
          p.status IN ('needs_attention','blocked','rejected','abandoned','reversed')
          OR (p.status = 'failed' AND t.payout_status = 'failed')
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.seller_payout_transfers newer
          WHERE newer.transaction_id = p.transaction_id
            AND newer.attempt_number > p.attempt_number
        )
      ),
      'stale_payout_attempts', (
        SELECT count(*) FROM public.seller_payout_transfers p
        WHERE p.status IN ('processing','pending')
          AND GREATEST(p.updated_at, COALESCE(p.last_reconciled_at,p.created_at)) <= now() - interval '15 minutes'
          AND (p.lease_expires_at IS NULL OR p.lease_expires_at <= now())
      ),
      'payout_operator_audits', (
        SELECT count(*) FROM public.seller_payout_operator_audit
      )
    ),
    'refund_attention', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC)
      FROM (
        SELECT t.id, t.buyer_id, t.seller_id, t.amount AS amount_kobo,
               t.status, t.refund_status, t.paystack_ref, t.paystack_refund_id,
               t.refund_failure_reason, t.refund_initiated_at, t.updated_at
        FROM public.transactions t
        WHERE t.refund_status IN ('failed','needs-attention','needs_attention')
           OR (t.refund_status IN ('pending','processing')
               AND COALESCE(t.refund_initiated_at,t.updated_at,t.created_at) <= now() - interval '15 minutes')
        ORDER BY t.updated_at DESC
        LIMIT v_limit
      ) x
    ), '[]'::jsonb),
    'payment_failures', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.received_at DESC)
      FROM (
        SELECT p.provider, p.event_id, p.event_type, p.reference,
               p.transaction_id, p.amount, p.currency, p.processing_status,
               p.failure_reason, p.received_at
        FROM public.payment_events p
        WHERE p.processing_status = 'failed'
        ORDER BY p.received_at DESC
        LIMIT v_limit
      ) x
    ), '[]'::jsonb),
    'missing_journal', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC)
      FROM (
        SELECT t.id AS transaction_id, 'paystack_funding_not_posted'::text AS issue,
               t.amount AS amount_kobo, t.status, t.paystack_ref, t.created_at
        FROM public.transactions t
        WHERE t.payment_verified IS TRUE
          AND COALESCE(t.payment_method,'paystack') <> 'campus_wallet'
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'paystack-escrow-funded:' || t.id::text
          )
        UNION ALL
        SELECT t.id, 'paystack_release_not_posted',
               t.amount, t.status, t.paystack_ref, t.created_at
        FROM public.transactions t
        WHERE t.payment_verified IS TRUE
          AND COALESCE(t.payment_method,'paystack') <> 'campus_wallet'
          AND t.status IN ('released','completed')
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'paystack-escrow-released:' || t.id::text
          )
        UNION ALL
        SELECT t.id, 'paystack_refund_not_posted',
               t.amount, t.status, t.paystack_ref, t.created_at
        FROM public.transactions t
        WHERE t.payment_verified IS TRUE
          AND COALESCE(t.payment_method,'paystack') <> 'campus_wallet'
          AND t.refund_status = 'processed'
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'paystack-escrow-refunded:' || t.id::text
          )
        UNION ALL
        SELECT p.transaction_id, 'paystack_payout_success_not_posted',
               p.amount_kobo, p.status, p.reference, p.created_at
        FROM public.seller_payout_transfers p
        WHERE p.status = 'success'
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'paystack-payout:' || p.reference || ':success'
          )
        UNION ALL
        SELECT p.transaction_id, 'paystack_payout_reversal_success_not_posted',
               p.amount_kobo, p.status, p.reference, p.created_at
        FROM public.seller_payout_transfers p
        WHERE p.status = 'reversed'
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'paystack-payout:' || p.reference || ':success'
          )
        UNION ALL
        SELECT p.transaction_id, 'paystack_payout_reversal_not_posted',
               p.amount_kobo, p.status, p.reference, p.created_at
        FROM public.seller_payout_transfers p
        WHERE p.status = 'reversed'
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'paystack-payout:' || p.reference || ':reversed'
          )
        ORDER BY created_at DESC
        LIMIT v_limit
      ) x
    ), '[]'::jsonb),
    'unmirrored_wallet_entries', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC)
      FROM (
        SELECT f.id AS ledger_entry_id, f.user_id, f.amount,
               f.currency, f.direction, f.reference_id, f.created_at
        FROM public.financial_ledger f
        WHERE f.source = 'plug_credit_ledger'
          AND f.reference_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.financial_journal_transactions j
            WHERE j.idempotency_key = 'financial-ledger:' || f.id::text
          )
        ORDER BY f.created_at DESC
        LIMIT v_limit
      ) x
    ), '[]'::jsonb),
    'payout_attention', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC)
      FROM (
        SELECT p.id AS transfer_id, p.transaction_id, p.seller_id,
               p.attempt_number, p.reference, p.amount_kobo, p.status,
               p.failure_reason, p.provider_message, t.payout_status,
               p.created_at, p.updated_at
        FROM public.seller_payout_transfers p
        JOIN public.transactions t ON t.id = p.transaction_id
        WHERE (
          p.status IN ('needs_attention','blocked','rejected','abandoned','reversed')
          OR (p.status = 'failed' AND t.payout_status = 'failed')
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.seller_payout_transfers newer
          WHERE newer.transaction_id = p.transaction_id
            AND newer.attempt_number > p.attempt_number
        )
        ORDER BY p.updated_at DESC
        LIMIT v_limit
      ) x
    ), '[]'::jsonb),
    'stale_payouts', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.updated_at ASC)
      FROM (
        SELECT p.id AS transfer_id, p.transaction_id, p.seller_id,
               p.attempt_number, p.reference, p.amount_kobo, p.status,
               p.provider_status, p.provider_message, p.created_at, p.updated_at
        FROM public.seller_payout_transfers p
        WHERE p.status IN ('processing','pending')
          AND GREATEST(p.updated_at, COALESCE(p.last_reconciled_at,p.created_at)) <= now() - interval '15 minutes'
          AND (p.lease_expires_at IS NULL OR p.lease_expires_at <= now())
        ORDER BY p.updated_at ASC
        LIMIT v_limit
      ) x
    ), '[]'::jsonb),
    'payout_operator_audit', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC)
      FROM (
        SELECT a.id, a.transfer_id, a.transaction_id, a.operator_id,
               a.action, a.provider_reference, a.provider_http_status,
               a.provider_status, a.provider_transfer_code, a.provider_transfer_id,
               a.amount_kobo, a.currency, a.provider_amount_kobo,
               a.provider_currency, a.note, a.created_at
        FROM public.seller_payout_operator_audit a
        ORDER BY a.created_at DESC
        LIMIT v_limit
      ) x
    ), '[]'::jsonb),
    'journal_balance', COALESCE((
      SELECT jsonb_agg(to_jsonb(b))
      FROM public.financial_journal_trial_balance b
      WHERE b.imbalance <> 0
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;


REVOKE ALL ON FUNCTION public.get_admin_financial_operations_snapshot(integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_financial_operations_snapshot(integer)
  TO authenticated, service_role;


-- ===== Source section 4 =====
-- Permit post-release Paystack refunds only while seller funds remain on-platform
-- or a prior transfer has conclusively failed/reversed. Refund and payout claims
-- serialize on the transaction row; the refund claim quarantines the transaction
-- from any later payout claim before the provider request is made.

CREATE OR REPLACE FUNCTION public.claim_paystack_refund(p_transaction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
  v_reference text;
  v_post_release boolean;
BEGIN
  SELECT * INTO v_tx
    FROM public.transactions
   WHERE id = p_transaction_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction % not found', p_transaction_id;
  END IF;
  IF COALESCE(v_tx.payment_method, 'paystack') = 'campus_wallet' THEN
    RAISE EXCEPTION 'Campus Wallet transactions do not use Paystack refunds';
  END IF;

  v_post_release := v_tx.status IN ('released','completed');
  IF v_tx.status NOT IN ('locked','meetup_initiated','release_requested','disputed')
     AND NOT v_post_release
     AND NOT (
       v_tx.status = 'cancelled'
       AND v_tx.refund_status IN ('failed','pending','processing','needs-attention','processed')
     ) THEN
    RAISE EXCEPTION 'Transaction cannot be refunded from its current state';
  END IF;
  IF v_tx.paystack_ref IS NULL OR length(trim(v_tx.paystack_ref)) = 0 THEN
    RAISE EXCEPTION 'Paystack reference is missing; refund cannot be initiated safely';
  END IF;

  -- Existing requests are idempotently replayable. The transaction row lock
  -- prevents a payout worker from claiming the same transaction concurrently.
  IF v_tx.refund_status IN ('pending','processing','needs-attention','processed') THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'status', v_tx.refund_status,
      'refund_id', v_tx.paystack_refund_id,
      'request_reference', v_tx.refund_request_reference
    );
  END IF;

  IF v_post_release THEN
    -- A released escrow may be refunded only if no bank payout is currently
    -- ambiguous or successful. A success must first be authoritatively
    -- reversed; failed/reversed attempts are safe because the funds returned
    -- to Paystack clearing and the journal restored the seller payable.
    IF v_tx.payout_status IS DISTINCT FROM 'approved_for_settlement'
       AND v_tx.payout_status IS DISTINCT FROM 'failed'
       OR EXISTS (
         SELECT 1
           FROM public.seller_payout_transfers AS payout
          WHERE payout.transaction_id = v_tx.id
            AND payout.status IN ('processing','pending','needs_attention','success')
       ) THEN
      RAISE EXCEPTION 'Post-release refund requires an unpaid or conclusively reversed seller payout';
    END IF;
    IF EXISTS (
      SELECT 1
        FROM public.jury_cases AS dispute
       WHERE dispute.transaction_id = v_tx.id
         AND COALESCE(dispute.status,'open') NOT IN ('closed','decided')
    ) THEN
      RAISE EXCEPTION 'An open dispute must be resolved before a post-release refund';
    END IF;
  ELSE
    -- Ambiguous payout attempts must be reconciled before any new external
    -- refund can be created, including pre-release administrative refunds.
    IF v_tx.payout_status IN ('processing','needs_attention') THEN
      RAISE EXCEPTION 'Seller payout is still in flight or needs manual reconciliation; reconcile the Paystack transfer before refunding';
    END IF;
  END IF;

  v_reference := 'cp_rf_' || replace(gen_random_uuid()::text, '-', '');
  UPDATE public.transactions
     SET refund_status = 'processing',
         refund_initiated_at = clock_timestamp(),
         refund_request_reference = v_reference,
         paystack_refund_id = NULL,
         refund_processed_at = NULL,
         refund_failure_reason = NULL,
         updated_at = clock_timestamp()
   WHERE id = p_transaction_id;

  RETURN jsonb_build_object(
    'claimed', true,
    'status', 'processing',
    'refund_id', NULL,
    'request_reference', v_reference
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_paystack_refund(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_paystack_refund(uuid) TO service_role;

-- Separate finalizer for released transactions: process_escrow_action intentionally
-- remains restricted to the pre-release escrow state machine. This RPC only
-- cancels after a persisted Paystack refund claim and repeats all payout guards
-- under the transaction row lock.
CREATE OR REPLACE FUNCTION public.finalize_post_release_paystack_refund(
  p_transaction_id uuid,
  p_operator_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_tx public.transactions%ROWTYPE;
BEGIN
  IF COALESCE(auth.jwt() ->> 'role','') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required';
  END IF;
  IF p_operator_id IS NULL THEN
    RAISE EXCEPTION 'Verified operator identity is required';
  END IF;

  SELECT * INTO v_tx
    FROM public.transactions
   WHERE id = p_transaction_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction % not found', p_transaction_id;
  END IF;

  IF v_tx.status = 'cancelled'
     AND v_tx.refund_status IN ('pending','processing','needs-attention','processed') THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_finalized', true,
      'transaction_id', v_tx.id,
      'status', v_tx.status
    );
  END IF;

  IF v_tx.status NOT IN ('released','completed')
     OR COALESCE(v_tx.payment_method,'paystack') = 'campus_wallet'
     OR v_tx.payment_verified IS DISTINCT FROM true
     OR v_tx.refund_status IS NULL
     OR v_tx.refund_status NOT IN ('pending','processing','needs-attention','processed')
     OR (v_tx.payout_status IS DISTINCT FROM 'approved_for_settlement'
         AND v_tx.payout_status IS DISTINCT FROM 'failed')
     OR EXISTS (
       SELECT 1
         FROM public.seller_payout_transfers AS payout
        WHERE payout.transaction_id = v_tx.id
          AND payout.status IN ('processing','pending','needs_attention','success')
     ) THEN
    RAISE EXCEPTION 'Post-release refund is not eligible for safe escrow cancellation';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.jury_cases AS dispute
     WHERE dispute.transaction_id = v_tx.id
       AND COALESCE(dispute.status,'open') NOT IN ('closed','decided')
  ) THEN
    RAISE EXCEPTION 'An open dispute must be resolved before a post-release refund';
  END IF;

  PERFORM set_config('app.escrow_transition','true',true);
  UPDATE public.transactions
     SET status = 'cancelled',
         cancelled_at = COALESCE(cancelled_at,clock_timestamp()),
         updated_at = clock_timestamp()
   WHERE id = v_tx.id;

  UPDATE public.listings AS listing
     SET status = 'active',
         updated_at = clock_timestamp()
   WHERE listing.id = v_tx.listing_id
     AND listing.status IN ('reserved','sold')
     AND v_tx.refund_status = 'processed'
     AND NOT EXISTS (
       SELECT 1
         FROM public.transactions AS other
        WHERE other.listing_id = listing.id
          AND other.id <> v_tx.id
          AND other.status IN ('pending','locked','meetup_initiated','release_requested','disputed')
     );

  INSERT INTO public.audit_logs(user_id,entity_type,entity_id,action,metadata)
  VALUES (
    p_operator_id,
    'transaction',
    v_tx.id,
    'post_release_paystack_refund_finalized',
    jsonb_build_object(
      'previous_status',v_tx.status,
      'payout_status',v_tx.payout_status,
      'refund_status',v_tx.refund_status,
      'payout_reference',v_tx.payout_reference,
      'refund_request_reference',v_tx.refund_request_reference
    )
  );

  RETURN jsonb_build_object(
    'success',true,
    'transaction_id',v_tx.id,
    'status','cancelled',
    'refund_status',v_tx.refund_status,
    'payout_status',v_tx.payout_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.finalize_post_release_paystack_refund(uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_post_release_paystack_refund(uuid,uuid)
  TO service_role;

COMMENT ON FUNCTION public.claim_paystack_refund(uuid) IS
  'Claims Paystack refunds atomically with payout processing; post-release claims require no successful or ambiguous seller payout.';
COMMENT ON FUNCTION public.finalize_post_release_paystack_refund(uuid,uuid) IS
  'Cancels a released Paystack escrow only after a persisted refund request and while seller payout is unpaid or conclusively reversed.';


