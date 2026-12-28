import assert from "node:assert/strict";
import { verifyPaystackCharge } from "../supabase/functions/_shared/paystack-provider.js";

const expected = {
  reference: "CP/contract test-001",
  expectedAmount: 25_000,
  expectedCurrency: "NGN",
  secret: "test-secret-only",
};

function providerResponse(data, { ok = true, status = true } = {}) {
  return {
    ok,
    json: async () => ({ status, data }),
  };
}

async function run() {
  let requestedUrl = "";
  let requestedAuthorization = "";
  const success = await verifyPaystackCharge({
    ...expected,
    fetchImpl: async (url, options) => {
      requestedUrl = url;
      requestedAuthorization = options.headers.Authorization;
      return providerResponse({
        status: "success",
        amount: 25_000,
        reference: expected.reference,
        currency: "NGN",
      });
    },
  });
  assert.deepEqual(success, {
    ok: true,
    kind: "verified",
    providerStatus: "success",
    amount: 25_000,
    reference: expected.reference,
    currency: "NGN",
  });
  assert.equal(requestedUrl, "https://api.paystack.co/transaction/verify/CP%2Fcontract%20test-001");
  assert.equal(requestedAuthorization, "Bearer test-secret-only");

  const pending = await verifyPaystackCharge({
    ...expected,
    fetchImpl: async () => providerResponse({ status: "pending" }),
  });
  assert.deepEqual(pending, { ok: false, kind: "not_successful", providerStatus: "pending" });

  const failed = await verifyPaystackCharge({
    ...expected,
    fetchImpl: async () => providerResponse({ status: "failed" }),
  });
  assert.equal(failed.kind, "not_successful");
  assert.equal(failed.providerStatus, "failed");

  for (const data of [
    { status: "success", amount: 24_999, reference: expected.reference, currency: "NGN" },
    { status: "success", amount: 25_000, reference: "another-reference", currency: "NGN" },
    { status: "success", amount: 25_000, reference: expected.reference, currency: "USD" },
    { status: "success", amount: Number.MAX_SAFE_INTEGER + 1, reference: expected.reference, currency: "NGN" },
  ]) {
    const mismatch = await verifyPaystackCharge({
      ...expected,
      fetchImpl: async () => providerResponse(data),
    });
    assert.equal(mismatch.kind, "mismatch");
    assert.equal(mismatch.ok, false);
  }

  const providerError = await verifyPaystackCharge({
    ...expected,
    fetchImpl: async () => providerResponse({ status: "pending" }, { ok: false }),
  });
  assert.equal(providerError.kind, "provider_error");

  const rejectedProviderPayload = await verifyPaystackCharge({
    ...expected,
    fetchImpl: async () => providerResponse({ status: "success" }, { status: false }),
  });
  assert.equal(rejectedProviderPayload.kind, "provider_error");

  const malformedPayload = await verifyPaystackCharge({
    ...expected,
    fetchImpl: async () => ({ ok: true, json: async () => { throw new Error("invalid JSON"); } }),
  });
  assert.equal(malformedPayload.kind, "provider_error");
  assert.equal(malformedPayload.providerStatus, "unknown");

  const unreachable = await verifyPaystackCharge({
    ...expected,
    fetchImpl: async () => { throw new Error("network unavailable"); },
  });
  assert.deepEqual(unreachable, { ok: false, kind: "unreachable", providerStatus: "unknown" });

  const invalidRequest = await verifyPaystackCharge({
    ...expected,
    expectedAmount: Number.NaN,
    fetchImpl: async () => { throw new Error("must not be called"); },
  });
  assert.equal(invalidRequest.kind, "invalid_request");

  console.log("Paystack provider contract regression passed (success, pending, failed, mismatch, malformed response, provider error and network failure).");
}

await run();
