//! Versioned offline handoff ticket parsing and commitment binding.
use serde::Deserialize;
use subtle::ConstantTimeEq;

use crate::{hash_offline_handoff_token, HandoffTokenError};

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct OfflineHandoffTicket {
    pub v: u8,
    pub voucher_id: String,
    pub transaction_id: String,
    pub token: String,
    pub expires_at: String,
    pub buyer_id: String,
    pub seller_id: String,
    pub amount: i64,
    pub safe_zone_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OfflineHandoffCommitment<'a> {
    pub voucher_id: &'a str,
    pub transaction_id: &'a str,
    pub token_hash: &'a str,
    pub expires_at: &'a str,
    pub buyer_id: &'a str,
    pub seller_id: &'a str,
    pub amount: i64,
    pub safe_zone_id: &'a str,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TicketError {
    InvalidJson,
    UnsupportedVersion,
    CommitmentMismatch,
    InvalidToken(HandoffTokenError),
    InvalidCommitment,
    InvalidExpiry,
}

/// Parses the v1 QR and binds every security-relevant field to the buyer's
/// previously fetched server commitment. Local time is deliberately not used:
/// voucher expiry is enforced by PostgreSQL when the receipt is synchronized.
pub fn verify_offline_handoff_ticket(
    raw: &str,
    commitment: &OfflineHandoffCommitment<'_>,
) -> Result<OfflineHandoffTicket, TicketError> {
    let ticket: OfflineHandoffTicket =
        serde_json::from_str(raw).map_err(|_| TicketError::InvalidJson)?;

    if ticket.v != 1 {
        return Err(TicketError::UnsupportedVersion);
    }

    if ticket.voucher_id != commitment.voucher_id
        || ticket.transaction_id != commitment.transaction_id
        || ticket.buyer_id != commitment.buyer_id
        || ticket.seller_id != commitment.seller_id
        || ticket.safe_zone_id != commitment.safe_zone_id
        || ticket.amount != commitment.amount
        || ticket.expires_at != commitment.expires_at
    {
        return Err(TicketError::CommitmentMismatch);
    }

    time::OffsetDateTime::parse(&ticket.expires_at, &time::format_description::well_known::Rfc3339)
        .map_err(|_| TicketError::InvalidExpiry)?;

    let digest = hash_offline_handoff_token(&ticket.token).map_err(TicketError::InvalidToken)?;
    let expected = crate::offline_handoff::decode_lower_hex_32(commitment.token_hash)
        .map_err(|_| TicketError::InvalidCommitment)?;
    if !bool::from(digest.ct_eq(&expected)) {
        return Err(TicketError::CommitmentMismatch);
    }

    Ok(ticket)
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOKEN: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    const HASH: &str = "0f007385b6f9d4b7eeb2748605afe1a984a0a3bfa3f014d09e2a784ce9e5cd1a";
    const RAW: &str = r#"{"v":1,"voucher_id":"voucher-1","transaction_id":"tx-1","token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","expires_at":"2026-12-21T22:00:00+00:00","buyer_id":"buyer-1","seller_id":"seller-1","amount":125000,"safe_zone_id":"zone-1"}"#;

    fn commitment() -> OfflineHandoffCommitment<'static> {
        OfflineHandoffCommitment {
            voucher_id: "voucher-1",
            transaction_id: "tx-1",
            token_hash: HASH,
            expires_at: "2026-12-21T22:00:00+00:00",
            buyer_id: "buyer-1",
            seller_id: "seller-1",
            amount: 125000,
            safe_zone_id: "zone-1",
        }
    }

    #[test]
    fn accepts_ticket_matching_all_server_bound_fields() {
        let ticket = verify_offline_handoff_ticket(RAW, &commitment()).unwrap();
        assert_eq!(ticket.token, TOKEN);
        assert_eq!(ticket.amount, 125000);
    }

    #[test]
    fn rejects_invalid_json_and_unknown_version() {
        assert_eq!(
            verify_offline_handoff_ticket("{", &commitment()),
            Err(TicketError::InvalidJson)
        );
        let raw = RAW.replace("\"v\":1", "\"v\":2");
        assert_eq!(
            verify_offline_handoff_ticket(&raw, &commitment()),
            Err(TicketError::UnsupportedVersion)
        );
    }

    #[test]
    fn rejects_each_changed_bound_field() {
        for raw in [
            RAW.replace("voucher-1", "voucher-2"),
            RAW.replace("tx-1", "tx-2"),
            RAW.replace("buyer-1", "buyer-2"),
            RAW.replace("seller-1", "seller-2"),
            RAW.replace("zone-1", "zone-2"),
            RAW.replace("125000", "125001"),
            RAW.replace("22:00:00", "22:00:01"),
        ] {
            assert_eq!(
                verify_offline_handoff_ticket(&raw, &commitment()),
                Err(TicketError::CommitmentMismatch)
            );
        }
    }

    #[test]
    fn rejects_invalid_expiry_metadata_without_using_local_time() {
        let raw = RAW.replace("2026-12-21T22:00:00+00:00", "not-a-timestamp");
        let mut expected = commitment();
        expected.expires_at = "not-a-timestamp";
        assert_eq!(verify_offline_handoff_ticket(&raw, &expected), Err(TicketError::InvalidExpiry));
    }

    #[test]
    fn rejects_token_that_does_not_match_commitment() {
        let raw = RAW.replace(TOKEN, "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB");
        assert_eq!(
            verify_offline_handoff_ticket(&raw, &commitment()),
            Err(TicketError::CommitmentMismatch)
        );
    }
}
