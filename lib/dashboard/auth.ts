import { createHmac, timingSafeEqual } from "node:crypto";

export const DASHBOARD_COOKIE = "resort_dashboard_session";
const TOKEN_MAX_AGE_SECONDS = 60 * 60 * 12;

function secret(): string | undefined {
  return process.env.DASHBOARD_PASSWORD || undefined;
}

export function dashboardAuthConfigured(): boolean {
  return Boolean(secret());
}

export function createDashboardToken(now = Math.floor(Date.now() / 1000)): string {
  const value = `${now}`;
  const signature = createHmac("sha256", secret() ?? "missing-secret").update(value).digest("hex");
  return `${value}.${signature}`;
}

export function isDashboardTokenValid(token: string | undefined): boolean {
  const configuredSecret = secret();
  if (!configuredSecret || !token) return false;
  const [timestampText, signature] = token.split(".");
  const timestamp = Number(timestampText);
  if (!timestamp || !signature || Math.floor(Date.now() / 1000) - timestamp > TOKEN_MAX_AGE_SECONDS) return false;
  const expected = createHmac("sha256", configuredSecret).update(timestampText).digest("hex");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function dashboardCookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: TOKEN_MAX_AGE_SECONDS };
}
