/**
 * Shared Paystack charge verification contract.
 *
 * Kept provider-only and side-effect-free so Edge Functions and deterministic
 * Node regression tests exercise the same response parsing and validation.
 */
export async function verifyPaystackCharge({
  reference,
  expectedAmount,
  expectedCurrency = "NGN",
  secret,
  fetchImpl = fetch,
  timeoutMs = 10_000,
}) {
  if (!reference || !secret || !Number.isSafeInteger(Number(expectedAmount)) || Number(expectedAmount) <= 0) {
    return { ok: false, kind: "invalid_request", providerStatus: "unknown" };
  }

  let response;
  try {
    response = await fetchImpl(
      "https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference),
      {
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
  } catch {
    return { ok: false, kind: "unreachable", providerStatus: "unknown" };
  }

  const payload = await response.json().catch(() => null);
  const providerStatus = typeof payload?.data?.status === "string"
    ? payload.data.status
    : "unknown";

  if (!response.ok || payload?.status !== true) {
    return { ok: false, kind: "provider_error", providerStatus };
  }

  if (providerStatus !== "success") {
    return { ok: false, kind: "not_successful", providerStatus };
  }

  const amount = Number(payload?.data?.amount);
  const verifiedReference = payload?.data?.reference;
  const currency = String(payload?.data?.currency || "");
  if (
    !Number.isSafeInteger(amount) ||
    amount !== Number(expectedAmount) ||
    verifiedReference !== reference ||
    currency !== expectedCurrency
  ) {
    return { ok: false, kind: "mismatch", providerStatus };
  }

  return { ok: true, kind: "verified", providerStatus, amount, reference: verifiedReference, currency };
}
