-- Do not initiate a Paystack refund after escrow has been released.
-- process_escrow_action('refund') only supports pre-release escrow states.
-- A post-payout refund requires a separate atomic seller recovery/debt and
-- journal-compensation workflow; allowing the provider call first would leave
-- the buyer refunded while the seller payout remains recorded as paid.

CREATE OR REPLACE FUNCTION public.claim_paystack_refund(p_transaction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
  v_reference text;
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
  IF v_tx.status NOT IN ('locked','meetup_initiated','release_requested','disputed')
     AND NOT (
       v_tx.status = 'cancelled'
       AND v_tx.refund_status IN ('failed','pending','processing','needs-attention','processed')
     ) THEN
    IF v_tx.status IN ('released','completed') THEN
      RAISE EXCEPTION 'Post-release refunds are disabled until seller payout reversal and journal compensation are supported';
    END IF;
    RAISE EXCEPTION 'Transaction cannot be refunded from its current state';
  END IF;
  IF v_tx.paystack_ref IS NULL OR length(trim(v_tx.paystack_ref)) = 0 THEN
    RAISE EXCEPTION 'Paystack reference is missing; refund cannot be initiated safely';
  END IF;

  IF v_tx.refund_status IN ('pending','processing','needs-attention','processed') THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'status', v_tx.refund_status,
      'refund_id', v_tx.paystack_refund_id,
      'request_reference', v_tx.refund_request_reference
    );
  END IF;

  -- Serialize refund claims against payout claims. Ambiguous payout attempts
  -- must be resolved before any new external refund can be created.
  IF v_tx.payout_status IN ('processing','needs_attention') THEN
    RAISE EXCEPTION 'Seller payout is still in flight or needs manual reconciliation; reconcile the Paystack transfer before refunding';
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
