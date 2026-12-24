//! Pure transaction lifecycle derivation.
//!
//! This module intentionally describes state; it does not authorize or execute
//! financial transitions. PostgreSQL remains authoritative for escrow,
//! dispute, payout, refund and ledger mutations.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransactionStatus {
    Pending,
    Locked,
    MeetupInitiated,
    ReleaseRequested,
    Disputed,
    Released,
    Cancelled,
    /// Legacy persisted value. Terminal for transitions, but not proof of payout.
    Completed,
    Unknown,
}

impl TransactionStatus {
    pub fn parse(value: Option<&str>) -> Self {
        match value {
            Some("pending") => Self::Pending,
            Some("locked") => Self::Locked,
            Some("meetup_initiated") => Self::MeetupInitiated,
            Some("release_requested") => Self::ReleaseRequested,
            Some("disputed") => Self::Disputed,
            Some("released") => Self::Released,
            Some("cancelled") => Self::Cancelled,
            Some("completed") => Self::Completed,
            _ => Self::Unknown,
        }
    }

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Locked => "locked",
            Self::MeetupInitiated => "meetup_initiated",
            Self::ReleaseRequested => "release_requested",
            Self::Disputed => "disputed",
            Self::Released => "released",
            Self::Cancelled => "cancelled",
            Self::Completed => "completed",
            Self::Unknown => "unknown",
        }
    }

    pub const fn is_terminal(self) -> bool {
        matches!(self, Self::Released | Self::Cancelled | Self::Completed)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Deadline {
    /// No deadline was persisted.
    NotSet,
    /// Valid Unix timestamp in milliseconds.
    At(i64),
    /// A deadline value was present but could not be parsed.
    Invalid,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PayoutStatus {
    NotApplicable,
    Pending,
    ApprovedForSettlement,
    Processing,
    NeedsAttention,
    Paid,
    Failed,
    Unknown,
}

impl PayoutStatus {
    pub fn parse(value: Option<&str>) -> Self {
        match value.unwrap_or("not_applicable") {
            "not_applicable" => Self::NotApplicable,
            "pending" => Self::Pending,
            "approved_for_settlement" => Self::ApprovedForSettlement,
            "processing" => Self::Processing,
            "needs_attention" => Self::NeedsAttention,
            "paid" => Self::Paid,
            "failed" => Self::Failed,
            _ => Self::Unknown,
        }
    }

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::NotApplicable => "not_applicable",
            Self::Pending => "pending",
            Self::ApprovedForSettlement => "approved_for_settlement",
            Self::Processing => "processing",
            Self::NeedsAttention => "needs_attention",
            Self::Paid => "paid",
            Self::Failed => "failed",
            Self::Unknown => "unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransactionPhase {
    Payment,
    Protected,
    Meetup,
    Inspection,
    SellerReleaseWindow,
    Dispute,
    Resolution,
    Cancelled,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    Neutral,
    Info,
    Warning,
    Danger,
    Success,
}

#[derive(Debug, Clone, Copy)]
pub struct TransactionLifecycleInput<'a> {
    pub status: Option<&'a str>,
    pub handshake_receipt_buffer: Option<&'a str>,
    pub auto_release_at: Deadline,
    pub payout_status: Option<&'a str>,
    pub payout_failure_reason: Option<&'a str>,
    pub refund_status: Option<&'a str>,
    pub payment_method: Option<&'a str>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PayoutPresentation {
    pub status: PayoutStatus,
    pub title: &'static str,
    pub description: String,
    pub settled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransactionLifecycle {
    pub status: TransactionStatus,
    pub phase: TransactionPhase,
    pub title: &'static str,
    pub description: String,
    pub tone: Tone,
    pub handoff_confirmed: bool,
    pub inspection_deadline: Deadline,
    pub payout: PayoutPresentation,
    pub can_dispute: bool,
    pub terminal: bool,
}

const DISPUTABLE: [TransactionStatus; 3] = [
    TransactionStatus::Locked,
    TransactionStatus::MeetupInitiated,
    TransactionStatus::ReleaseRequested,
];

pub fn can_open_transaction_dispute(
    status: TransactionStatus,
    deadline: Deadline,
    now_ms: i64,
) -> bool {
    if !DISPUTABLE.contains(&status) {
        return false;
    }

    match (status, deadline) {
        (TransactionStatus::ReleaseRequested, Deadline::At(deadline_ms)) => deadline_ms > now_ms,
        (TransactionStatus::ReleaseRequested, Deadline::Invalid) => false,
        _ => true,
    }
}

fn payout_presentation(input: &TransactionLifecycleInput<'_>) -> PayoutPresentation {
    let status = PayoutStatus::parse(input.payout_status);
    match status {
        PayoutStatus::Paid if input.payment_method == Some("campus_wallet") => {
            PayoutPresentation {
                status,
                title: "Campus Wallet credited",
                description: "The seller's Campus Wallet was credited with PlugCredit. No external bank payout occurred.".to_owned(),
                settled: true,
            }
        }
        PayoutStatus::Paid => PayoutPresentation {
            status,
            title: "Bank transfer successful",
            description: "Paystack marked the bank transfer successful. The recipient bank may take additional time to post the funds.".to_owned(),
            settled: true,
        },
        PayoutStatus::Failed => PayoutPresentation {
            status,
            title: "Payout needs attention",
            description: "The transaction is resolved, but the payout failed and needs reconciliation.".to_owned(),
            settled: false,
        },
        PayoutStatus::NeedsAttention => PayoutPresentation {
            status,
            title: "Payout needs manual approval",
            description: input.payout_failure_reason.unwrap_or(
                "Paystack requires merchant approval or manual reconciliation before the seller can be paid.",
            ).to_owned(),
            settled: false,
        },
        PayoutStatus::Processing | PayoutStatus::ApprovedForSettlement => PayoutPresentation {
            status,
            title: "Payout processing",
            description: "The transaction is resolved. The payment provider is still processing the seller payout.".to_owned(),
            settled: false,
        },
        PayoutStatus::NotApplicable | PayoutStatus::Pending | PayoutStatus::Unknown => {
            PayoutPresentation {
                status,
                title: "Settlement status unavailable",
                description:
            "Check the latest server settlement record before treating the seller as paid.".to_owned(),
                settled: false,
            }
        }
    }
}

pub fn derive_transaction_lifecycle(
    input: Option<&TransactionLifecycleInput<'_>>,
    now_ms: i64,
) -> TransactionLifecycle {
    let status = TransactionStatus::parse(input.and_then(|tx| tx.status));
    let handoff_confirmed =
        input.and_then(|tx| tx.handshake_receipt_buffer).is_some_and(|value| !value.is_empty());
    let deadline = input.map_or(Deadline::NotSet, |tx| tx.auto_release_at);
    let payout = match input {
        Some(tx) => payout_presentation(tx),
        None => PayoutPresentation {
            status: PayoutStatus::NotApplicable,
            title: "Settlement status unavailable",
            description:
                "Check the latest server settlement record before treating the seller as paid."
                    .to_owned(),
            settled: false,
        },
    };
    let base = TransactionLifecycle {
        status,
        phase: TransactionPhase::Unknown,
        title: "Transaction status unavailable",
        description: "The server status could not be mapped to a known transaction stage. No financial action should be inferred.".to_owned(),
        tone: Tone::Neutral,
        handoff_confirmed,
        inspection_deadline: deadline,
        payout: payout.clone(),
        can_dispute: can_open_transaction_dispute(status, deadline, now_ms),
        terminal: status.is_terminal(),
    };

    match status {
        TransactionStatus::Pending => TransactionLifecycle {
            phase: TransactionPhase::Payment,
            title: "Awaiting payment verification",
            description: "The transaction is created. The purchase is not protected until payment is confirmed.".to_owned(),
            tone: Tone::Warning,
            ..base
        },
        TransactionStatus::Locked => TransactionLifecycle {
            phase: TransactionPhase::Protected,
            title: "Funds protected in escrow",
            description: "Payment is confirmed and the funds remain locked while the parties arrange the handoff.".to_owned(),
            tone: Tone::Info,
            ..base
        },
        TransactionStatus::MeetupInitiated => TransactionLifecycle {
            phase: TransactionPhase::Meetup,
            title: "Meetup in progress",
            description: "The seller has started the meetup. Complete the verified handoff before any payout can occur.".to_owned(),
            tone: Tone::Info,
            ..base
        },
        TransactionStatus::ReleaseRequested if handoff_confirmed => {
            let expired = matches!(deadline, Deadline::At(deadline) if deadline <= now_ms);
            TransactionLifecycle {
                phase: TransactionPhase::Inspection,
                title: if expired {
                    "Inspection window ended · settlement pending"
                } else {
                    "Handoff confirmed · inspection in progress"
                },
                description: if expired {
                    "The inspection deadline has passed. The server settlement process must still confirm the payout.".to_owned()
                } else {
                    "The QR handoff is recorded. Funds remain locked during the two-hour inspection window; either participant can open a dispute before it expires. QR confirmation is not a payout.".to_owned()
                },
                tone: if expired { Tone::Warning } else { Tone::Info },
                ..base
            }
        }
        TransactionStatus::ReleaseRequested => TransactionLifecycle {
            phase: TransactionPhase::SellerReleaseWindow,
            title: "Seller requested release",
            description: "The seller requested release. Either participant may dispute during the configured window. If no dispute is filed, server settlement is triggered at the deadline; seller payout confirmation follows separately.".to_owned(),
            tone: Tone::Warning,
            ..base
        },
        TransactionStatus::Disputed => TransactionLifecycle {
            phase: TransactionPhase::Dispute,
            title: "Dispute under review",
            description: "Automatic settlement is paused while the dispute is resolved. Funds remain protected pending the authoritative verdict.".to_owned(),
            tone: Tone::Danger,
            can_dispute: false,
            ..base
        },
        TransactionStatus::Released | TransactionStatus::Completed => TransactionLifecycle {
            phase: TransactionPhase::Resolution,
            title: if payout.settled {
                "Transaction settled"
            } else {
                "Transaction resolved · payout pending"
            },
            description: if payout.settled {
                "The transaction has been resolved and seller settlement is recorded.".to_owned()
            } else if payout.status == PayoutStatus::NeedsAttention {
                payout.description.clone()
            } else {
                "The transaction resolution is recorded, but seller payout is not yet confirmed. Do not treat this as paid.".to_owned()
            },
            tone: if payout.settled { Tone::Success } else { Tone::Warning },
            ..base
        },
        TransactionStatus::Cancelled => {
            let (title, description, tone) = match input.and_then(|tx| tx.refund_status) {
                Some("processed") => (
                    "Transaction cancelled · refund complete",
                    "Paystack confirmed that the buyer refund was processed. Bank posting may still take additional time.".to_owned(),
                    Tone::Success,
                ),
                Some("pending" | "processing") => (
                    "Refund in progress",
                    "Paystack has accepted the refund request, but the refund is not complete yet. The listing stays unavailable until the provider confirms processing.".to_owned(),
                    Tone::Warning,
                ),
                Some("needs-attention" | "needs_attention") => (
                    "Refund needs attention",
                    "Paystack needs additional customer bank details before the refund can continue. The refund is not complete and requires support follow-up.".to_owned(),
                    Tone::Warning,
                ),
                Some("failed") => (
                    "Refund failed · retry required",
                    "Paystack could not complete the refund. The buyer has not been refunded; the provider failure must be reconciled and a new refund attempt made.".to_owned(),
                    Tone::Danger,
                ),
                _ => (
                    "Transaction cancelled",
                    "The transaction is cancelled. Check the refund record for confirmation that money has returned to the buyer.".to_owned(),
                    Tone::Neutral,
                ),
            };
            TransactionLifecycle {
                phase: TransactionPhase::Cancelled,
                title,
                description,
                tone,
                ..base
            }
        }
        TransactionStatus::Unknown => base,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(status: &'static str) -> TransactionLifecycleInput<'static> {
        TransactionLifecycleInput {
            status: Some(status),
            handshake_receipt_buffer: None,
            auto_release_at: Deadline::NotSet,
            payout_status: None,
            payout_failure_reason: None,
            refund_status: None,
            payment_method: None,
        }
    }

    #[test]
    fn released_is_not_equivalent_to_paid() {
        let tx = input("released");
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert_eq!(state.phase, TransactionPhase::Resolution);
        assert!(!state.payout.settled);
        assert_eq!(state.title, "Transaction resolved · payout pending");
    }

    #[test]
    fn wallet_credit_is_settlement_without_bank_transfer() {
        let mut tx = input("released");
        tx.payout_status = Some("paid");
        tx.payment_method = Some("campus_wallet");
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert!(state.payout.settled);
        assert_eq!(state.payout.title, "Campus Wallet credited");
    }

    #[test]
    fn external_paid_state_is_distinguished_from_wallet_credit() {
        let mut tx = input("released");
        tx.payout_status = Some("paid");
        tx.payment_method = Some("paystack");
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert!(state.payout.settled);
        assert_eq!(state.payout.title, "Bank transfer successful");
    }

    #[test]
    fn handoff_confirmation_starts_protected_inspection_not_payout() {
        let mut tx = input("release_requested");
        tx.handshake_receipt_buffer = Some("receipt");
        tx.auto_release_at = Deadline::At(7_200_000);
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert_eq!(state.phase, TransactionPhase::Inspection);
        assert!(!state.payout.settled);
        assert!(state.can_dispute);
    }

    #[test]
    fn expired_inspection_is_still_not_proof_of_settlement() {
        let mut tx = input("release_requested");
        tx.handshake_receipt_buffer = Some("receipt");
        tx.auto_release_at = Deadline::At(1_000);
        let state = derive_transaction_lifecycle(Some(&tx), 1_001);
        assert_eq!(state.title, "Inspection window ended · settlement pending");
        assert!(!state.can_dispute);
        assert!(!state.payout.settled);
    }

    #[test]
    fn invalid_release_deadline_does_not_open_dispute_window() {
        assert!(!can_open_transaction_dispute(
            TransactionStatus::ReleaseRequested,
            Deadline::Invalid,
            1_000
        ));
    }

    #[test]
    fn locked_and_meetup_states_remain_disputable() {
        assert!(can_open_transaction_dispute(TransactionStatus::Locked, Deadline::NotSet, 1_000));
        assert!(can_open_transaction_dispute(
            TransactionStatus::MeetupInitiated,
            Deadline::NotSet,
            1_000
        ));
    }

    #[test]
    fn terminal_legacy_status_is_not_unknown() {
        let tx = input("completed");
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert_eq!(state.status, TransactionStatus::Completed);
        assert!(state.terminal);
    }

    #[test]
    fn unknown_status_is_non_terminal_and_non_authorizing() {
        let tx = input("future_status");
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert_eq!(state.status, TransactionStatus::Unknown);
        assert!(!state.terminal);
        assert!(!state.can_dispute);
    }

    #[test]
    fn dispute_disables_further_dispute_action() {
        let tx = input("disputed");
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert_eq!(state.phase, TransactionPhase::Dispute);
        assert!(!state.can_dispute);
    }

    #[test]
    fn payout_attention_preserves_provider_failure_reason() {
        let mut tx = input("released");
        tx.payout_status = Some("needs_attention");
        tx.payout_failure_reason = Some("Recipient account requires verification");
        let state = derive_transaction_lifecycle(Some(&tx), 1_000);
        assert_eq!(state.description, "Recipient account requires verification");
    }
}
