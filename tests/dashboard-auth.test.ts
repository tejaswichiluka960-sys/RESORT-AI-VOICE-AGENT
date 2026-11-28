import { describe, expect, it, vi } from "vitest";
import { createDashboardToken, isDashboardTokenValid } from "../lib/dashboard/auth";

describe("dashboard session token", () => {
  it("validates a token created with the configured password", () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "test-dashboard-password");
    const token = createDashboardToken(Math.floor(Date.now() / 1000));
    expect(isDashboardTokenValid(token)).toBe(true);
    vi.unstubAllEnvs();
  });

  it("rejects a token when the password is missing", () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "test-dashboard-password");
    const token = createDashboardToken(Math.floor(Date.now() / 1000));
    vi.stubEnv("DASHBOARD_PASSWORD", "different-password");
    expect(isDashboardTokenValid(token)).toBe(false);
    vi.unstubAllEnvs();
  });
});
