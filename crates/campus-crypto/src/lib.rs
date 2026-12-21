#![forbid(unsafe_code)]

mod offline_handoff;

pub use offline_handoff::{
    digest_to_lower_hex, hash_offline_handoff_token, verify_offline_handoff_token,
    HandoffTokenError,
};
