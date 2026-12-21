//! Cryptographic primitives for the existing version-1 offline handoff token.
//!
//! The browser generates 32 random bytes and encodes them as unpadded base64url.
//! The server stores the lowercase SHA-256 hex digest. This crate verifies the
//! token against that commitment; it does not authorize settlement or use the
//! local clock to decide expiry.

use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HandoffTokenError {
    InvalidToken,
    InvalidCommitment,
    CommitmentMismatch,
}

const HEX: &[u8; 16] = b"0123456789abcdef";

/// Hashes a token accepted by the current Campus Plug v1 ticket format.
pub fn hash_offline_handoff_token(token: &str) -> Result<[u8; 32], HandoffTokenError> {
    let bytes = token.as_bytes();
    if !(40..=64).contains(&bytes.len())
        || !bytes
            .iter()
            .all(|byte| byte.is_ascii_alphanumeric() || *byte == b'_' || *byte == b'-')
    {
        return Err(HandoffTokenError::InvalidToken);
    }

    let digest = Sha256::digest(bytes);
    let mut output = [0_u8; 32];
    output.copy_from_slice(&digest);
    Ok(output)
}

/// Verifies a token against the lowercase SHA-256 hex commitment stored by the server.
///
/// The digest comparison is constant-time. The commitment must be exactly 64
/// lowercase hexadecimal characters, matching the current browser implementation.
pub fn verify_offline_handoff_token(
    token: &str,
    expected_hex: &str,
) -> Result<(), HandoffTokenError> {
    let actual = hash_offline_handoff_token(token)?;
    let expected = decode_lower_hex_32(expected_hex)?;
    if bool::from(actual.ct_eq(&expected)) {
        Ok(())
    } else {
        Err(HandoffTokenError::CommitmentMismatch)
    }
}

fn decode_lower_hex_32(value: &str) -> Result<[u8; 32], HandoffTokenError> {
    let bytes = value.as_bytes();
    if bytes.len() != 64 {
        return Err(HandoffTokenError::InvalidCommitment);
    }

    let mut output = [0_u8; 32];
    for (index, pair) in bytes.chunks_exact(2).enumerate() {
        let high = decode_lower_hex_nibble(pair[0])
            .ok_or(HandoffTokenError::InvalidCommitment)?;
        let low = decode_lower_hex_nibble(pair[1])
            .ok_or(HandoffTokenError::InvalidCommitment)?;
        output[index] = (high << 4) | low;
    }
    Ok(output)
}

fn decode_lower_hex_nibble(value: u8) -> Option<u8> {
    match value {
        b'0'..=b'9' => Some(value - b'0'),
        b'a'..=b'f' => Some(value - b'a' + 10),
        _ => None,
    }
}

/// Encodes a SHA-256 digest into the same lowercase hexadecimal form as the
/// existing browser implementation. The fixed-size result avoids heap allocation.
pub fn digest_to_lower_hex(digest: &[u8; 32]) -> [u8; 64] {
    let mut output = [0_u8; 64];
    for (index, byte) in digest.iter().copied().enumerate() {
        output[index * 2] = HEX[(byte >> 4) as usize];
        output[index * 2 + 1] = HEX[(byte & 0x0f) as usize];
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOKEN: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    const HASH: &str = "0f007385b6f9d4b7eeb2748605afe1a984a0a3bfa3f014d09e2a784ce9e5cd1a";

    #[test]
    fn matches_existing_browser_sha256_hex_vector() {
        let digest = hash_offline_handoff_token(TOKEN).unwrap();
        assert_eq!(digest_to_lower_hex(&digest), *HASH.as_bytes());
    }

    #[test]
    fn accepts_matching_server_commitment() {
        assert_eq!(verify_offline_handoff_token(TOKEN, HASH), Ok(()));
    }

    #[test]
    fn rejects_wrong_token_without_accepting_a_commitment() {
        assert_eq!(
            verify_offline_handoff_token(
                "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
                HASH
            ),
            Err(HandoffTokenError::CommitmentMismatch)
        );
    }

    #[test]
    fn rejects_malformed_token() {
        assert_eq!(
            hash_offline_handoff_token("not a token"),
            Err(HandoffTokenError::InvalidToken)
        );
    }

    #[test]
    fn rejects_malformed_or_noncanonical_commitment() {
        assert_eq!(
            verify_offline_handoff_token(TOKEN, "0F007385B6F9D4B7EEB2748605AFE1A984A0A3BFA3F014D09E2A784CE9E5CD1A"),
            Err(HandoffTokenError::InvalidCommitment)
        );
        assert_eq!(
            verify_offline_handoff_token(TOKEN, "abc"),
            Err(HandoffTokenError::InvalidCommitment)
        );
    }
}
