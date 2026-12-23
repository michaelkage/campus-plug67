-- Seller listing management: only sellers can archive/restore their own inventory.
-- Escrow and payment state transitions remain available to verified transaction
-- actors and trusted server-side transition functions.
CREATE OR REPLACE FUNCTION public.guard_listing_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_transaction boolean;
  v_valid_wallet_transition boolean;
BEGIN
  IF auth.role() = 'service_role'
    OR current_setting('app.escrow_transition', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update a listing';
  END IF;

  -- These fields are server-owned. A seller or buyer must never be able to
  -- forge verification, ranking, analytics, promotion, or ownership metadata.
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
    OR NEW.university IS DISTINCT FROM OLD.university
    OR NEW.metadata_verified IS DISTINCT FROM OLD.metadata_verified
    OR NEW.exif_flagged IS DISTINCT FROM OLD.exif_flagged
    OR NEW.floor_override IS DISTINCT FROM OLD.floor_override
    OR NEW.emergency_token_id IS DISTINCT FROM OLD.emergency_token_id
    OR NEW.is_flash_deal IS DISTINCT FROM OLD.is_flash_deal
    OR NEW.flash_expires_at IS DISTINCT FROM OLD.flash_expires_at
    OR NEW.views IS DISTINCT FROM OLD.views
    OR NEW.view_count IS DISTINCT FROM OLD.view_count
    OR NEW.viewer_count IS DISTINCT FROM OLD.viewer_count
    OR NEW.avg_days_to_sell IS DISTINCT FROM OLD.avg_days_to_sell
    OR NEW.share_count IS DISTINCT FROM OLD.share_count
    OR NEW.plugpay_protected IS DISTINCT FROM OLD.plugpay_protected
    OR NEW.visibility_score IS DISTINCT FROM OLD.visibility_score
    OR NEW.trust_score IS DISTINCT FROM OLD.trust_score
    OR NEW.negotiation_count IS DISTINCT FROM OLD.negotiation_count
    OR NEW.is_trending IS DISTINCT FROM OLD.is_trending
    OR NEW.global_sku_id IS DISTINCT FROM OLD.global_sku_id
    OR NEW.verification_source_device IS DISTINCT FROM OLD.verification_source_device
    OR NEW.mobile_verification_required IS DISTINCT FROM OLD.mobile_verification_required
    OR NEW.mobile_verification_requested_at IS DISTINCT FROM OLD.mobile_verification_requested_at
    OR NEW.mobile_verification_completed_at IS DISTINCT FROM OLD.mobile_verification_completed_at
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'System-managed listing fields cannot be changed by clients';
  END IF;

  -- Seller self-service path: listing content can only be edited while the
  -- listing is active and has no in-flight purchase.
  IF auth.uid() = OLD.seller_id THEN
    IF OLD.status IN ('sold', 'reserved', 'pending') AND (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.title IS DISTINCT FROM OLD.title
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.images IS DISTINCT FROM OLD.images
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.subcategory IS DISTINCT FROM OLD.subcategory
      OR NEW.hostel IS DISTINCT FROM OLD.hostel
      OR NEW.listing_mode IS DISTINCT FROM OLD.listing_mode
      OR NEW.rental_daily_rate_kobo IS DISTINCT FROM OLD.rental_daily_rate_kobo
      OR NEW.rental_security_deposit_kobo IS DISTINCT FROM OLD.rental_security_deposit_kobo
      OR NEW.rental_min_days IS DISTINCT FROM OLD.rental_min_days
      OR NEW.rental_max_days IS DISTINCT FROM OLD.rental_max_days
    ) THEN
      RAISE EXCEPTION 'Sold, reserved and pending listings are locked';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NOT (
        (OLD.status = 'active' AND NEW.status = 'deleted')
        OR (OLD.status IN ('deleted','removed') AND NEW.status = 'active')
      ) THEN
        RAISE EXCEPTION 'Listing status is managed by the transaction system';
      END IF;

      SELECT EXISTS (
        SELECT 1
        FROM public.transactions t
        WHERE t.listing_id = OLD.id
          AND t.status IN ('pending','locked','meetup_initiated','release_requested','disputed')
      ) INTO v_active_transaction;

      IF v_active_transaction THEN
        RAISE EXCEPTION 'Listing has an active transaction and cannot be archived or restored';
      END IF;
    ELSIF OLD.status = 'active' AND (
      NEW.title IS DISTINCT FROM OLD.title
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.price IS DISTINCT FROM OLD.price
      OR NEW.images IS DISTINCT FROM OLD.images
      OR NEW.category IS DISTINCT FROM OLD.category
      OR NEW.subcategory IS DISTINCT FROM OLD.subcategory
      OR NEW.hostel IS DISTINCT FROM OLD.hostel
      OR NEW.listing_mode IS DISTINCT FROM OLD.listing_mode
      OR NEW.rental_daily_rate_kobo IS DISTINCT FROM OLD.rental_daily_rate_kobo
      OR NEW.rental_security_deposit_kobo IS DISTINCT FROM OLD.rental_security_deposit_kobo
      OR NEW.rental_min_days IS DISTINCT FROM OLD.rental_min_days
      OR NEW.rental_max_days IS DISTINCT FROM OLD.rental_max_days
    ) THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.transactions t
        WHERE t.listing_id = OLD.id
          AND t.status IN ('pending','locked','meetup_initiated','release_requested','disputed')
      ) INTO v_active_transaction;
      IF v_active_transaction THEN
        RAISE EXCEPTION 'Listing has an active transaction and cannot be edited';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  -- A buyer may only cause the wallet escrow RPC's proven reservation,
  -- release or refund transitions. They cannot edit seller listing content.
  IF NEW.title IS DISTINCT FROM OLD.title
    OR NEW.description IS DISTINCT FROM OLD.description
    OR NEW.price IS DISTINCT FROM OLD.price
    OR NEW.images IS DISTINCT FROM OLD.images
    OR NEW.category IS DISTINCT FROM OLD.category
    OR NEW.subcategory IS DISTINCT FROM OLD.subcategory
    OR NEW.hostel IS DISTINCT FROM OLD.hostel
    OR NEW.listing_mode IS DISTINCT FROM OLD.listing_mode
    OR NEW.rental_daily_rate_kobo IS DISTINCT FROM OLD.rental_daily_rate_kobo
    OR NEW.rental_security_deposit_kobo IS DISTINCT FROM OLD.rental_security_deposit_kobo
    OR NEW.rental_min_days IS DISTINCT FROM OLD.rental_min_days
    OR NEW.rental_max_days IS DISTINCT FROM OLD.rental_max_days THEN
    RAISE EXCEPTION 'Only the listing owner may edit listing content';
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.transactions t
    WHERE t.listing_id = OLD.id
      AND t.buyer_id = auth.uid()
      AND t.seller_id = OLD.seller_id
      AND t.payment_method = 'campus_wallet'
      AND (
        (OLD.status = 'active' AND NEW.status = 'reserved'
          AND t.status = 'locked'
          AND EXISTS (
            SELECT 1 FROM public.wallet_escrow_holds h
            WHERE h.transaction_id = t.id AND h.status = 'held'
          ))
        OR
        (OLD.status = 'reserved' AND NEW.status = 'active'
          AND t.status = 'cancelled'
          AND EXISTS (
            SELECT 1 FROM public.wallet_escrow_holds h
            WHERE h.transaction_id = t.id AND h.status = 'refunded'
          ))
        OR
        (OLD.status = 'reserved' AND NEW.status = 'sold'
          AND t.status = 'released'
          AND EXISTS (
            SELECT 1 FROM public.wallet_escrow_holds h
            WHERE h.transaction_id = t.id AND h.status = 'released'
          ))
        OR
        (OLD.status = 'sold' AND NEW.status = 'active'
          AND t.status = 'cancelled'
          AND EXISTS (
            SELECT 1 FROM public.wallet_escrow_holds h
            WHERE h.transaction_id = t.id AND h.status = 'refunded'
          ))
      )
  ) INTO v_valid_wallet_transition;

  IF NOT v_valid_wallet_transition THEN
    RAISE EXCEPTION 'Listing status transition is not authorized by a valid transaction';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS listings_guard_lifecycle ON public.listings;
CREATE TRIGGER listings_guard_lifecycle
BEFORE UPDATE ON public.listings
FOR EACH ROW
EXECUTE FUNCTION public.guard_listing_lifecycle();

REVOKE ALL ON FUNCTION public.guard_listing_lifecycle() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_listing_lifecycle() TO authenticated, service_role;
