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
  p_provider_amount bigint,
  p_provider_currency text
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
