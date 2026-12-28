import assert from "node:assert/strict";
import { verifyPaystackTransfer } from "../supabase/functions/_shared/paystack-transfer-provider.js";

const expected = { reference: "cp_tr_test/01", expectedAmount: 125000, expectedCurrency: "NGN", expectedRecipientCode: "RCP_123ABC", secret: "sk_test_placeholder" };
const response = (status, payload) => ({ status, ok: status >= 200 && status < 300, json: async () => payload });
const payload = (overrides = {}) => ({ status: true, data: { reference: expected.reference, amount: expected.expectedAmount, currency: "NGN", status: "success", recipient: { recipient_code: expected.expectedRecipientCode }, transfer_code: "TRF_test", id: 12345, ...overrides } });
async function run(mock) {
  let called;
  const result = await verifyPaystackTransfer({ ...expected, fetchImpl: async (url, init) => { called = { url, init }; return mock; } });
  return { result, called };
}

const success = await run(response(200, payload()));
assert.equal(success.result.kind, "verified");
assert.equal(success.result.amount, 125000);
assert.equal(success.result.recipientCode, expected.expectedRecipientCode);
assert.equal(success.called.url, "https://api.paystack.co/transfer/verify/cp_tr_test%2F01");
assert.equal(success.called.init.headers.Authorization, "Bearer sk_test_placeholder");

for (const status of ["pending", "success", "failed", "reversed", "otp"]) {
  const result = await verifyPaystackTransfer({ ...expected, fetchImpl: async () => response(200, payload({ status })) });
  assert.equal(result.kind, "verified");
  assert.equal(result.providerStatus, status);
}
for (const overrides of [{ reference: "wrong" }, { amount: 124999 }, { amount: Number.MAX_SAFE_INTEGER + 1 }, { currency: "USD" }, { recipient: { recipient_code: "RCP_OTHER" } }, { recipient: "RCP_OTHER" }]) {
  const result = await verifyPaystackTransfer({ ...expected, fetchImpl: async () => response(200, payload(overrides)) });
  assert.equal(result.kind, "mismatch");
}
assert.equal((await verifyPaystackTransfer({ ...expected, fetchImpl: async () => response(404, {}) })).kind, "not_found");
assert.equal((await verifyPaystackTransfer({ ...expected, fetchImpl: async () => response(503, { status: false }) })).kind, "provider_error");
assert.equal((await verifyPaystackTransfer({ ...expected, fetchImpl: async () => ({ status: 200, ok: true, json: async () => { throw new Error("bad json"); } }) })).kind, "provider_error");
assert.equal((await verifyPaystackTransfer({ ...expected, fetchImpl: async () => { throw new Error("offline"); } })).kind, "unreachable");
assert.equal((await verifyPaystackTransfer({ ...expected, expectedAmount: 0 })).kind, "invalid_request");
console.log("Paystack transfer provider contract regression checks passed.");
