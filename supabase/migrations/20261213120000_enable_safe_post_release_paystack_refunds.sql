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
