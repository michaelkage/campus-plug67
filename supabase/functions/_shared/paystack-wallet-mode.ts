export function walletFundingModeError(
  secret: string | undefined,
  allowTestMode: string | undefined,
): string | null {
  if (!secret) return "Payment service unavailable";
  if (secret.startsWith("sk_test_")) {
    return allowTestMode === "true"
      ? null
      : "Test-mode wallet funding is disabled on this environment. Use the isolated staging project.";
  }
  if (secret.startsWith("sk_live_")) return null;
  return "Payment service unavailable";
}
