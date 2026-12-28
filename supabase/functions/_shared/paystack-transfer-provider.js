/**
 * Shared, side-effect-free Paystack transfer verification contract.
 * Used by both the payout worker and read-only reconciler.
 */
function providerRecipientCode(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof value.recipient_code === "string") return value.recipient_code;
  return null;
}

export async function verifyPaystackTransfer({ reference, expectedAmount, expectedCurrency = "NGN", expectedRecipientCode, secret, fetchImpl = fetch, timeoutMs = 15_000 }) {
  if (typeof reference !== "string" || !reference.trim() || typeof secret !== "string" || !secret || typeof expectedRecipientCode !== "string" || !expectedRecipientCode || !Number.isSafeInteger(Number(expectedAmount)) || Number(expectedAmount) <= 0) {
    return { ok: false, kind: "invalid_request", providerStatus: "unknown" };
  }
  let response;
  try {
    response = await fetchImpl("https://api.paystack.co/transfer/verify/" + encodeURIComponent(reference), {
      headers: { Authorization: "Bearer " + secret },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, kind: "unreachable", providerStatus: "unknown" };
  }
  if (response.status === 404) return { ok: false, kind: "not_found", providerStatus: "unknown" };
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.status !== true || !payload?.data || typeof payload.data !== "object") {
    return { ok: false, kind: "provider_error", providerStatus: "unknown" };
  }
  const data = payload.data;
  const providerStatus = typeof data.status === "string" ? data.status.toLowerCase() : "unknown";
  const amount = Number(data.amount);
  const currency = String(data.currency ?? "").toUpperCase();
  const actualRecipientCode = providerRecipientCode(data.recipient);
  if (data.reference !== reference || !Number.isSafeInteger(amount) || amount !== Number(expectedAmount) || currency !== String(expectedCurrency).toUpperCase() || actualRecipientCode !== expectedRecipientCode) {
    return { ok: false, kind: "mismatch", providerStatus, data };
  }
  return { ok: true, kind: "verified", providerStatus, amount, currency, recipientCode: actualRecipientCode, data };
}
