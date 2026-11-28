import { z } from "zod";
import { cookies } from "next/headers";
import { createDashboardToken, DASHBOARD_COOKIE, dashboardAuthConfigured, dashboardCookieOptions } from "../../../../lib/dashboard/auth";

const inputSchema = z.object({ password: z.string().min(1).max(200) });
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  if (!dashboardAuthConfigured()) return Response.json({ error: "AUTH_NOT_CONFIGURED" }, { status: 503 });
  let input: z.infer<typeof inputSchema>;
  try { input = inputSchema.parse(await request.json()); } catch { return Response.json({ error: "INVALID_INPUT" }, { status: 400 }); }
  if (input.password !== process.env.DASHBOARD_PASSWORD) return Response.json({ error: "INVALID_PASSWORD" }, { status: 401 });
  const cookieStore = await cookies();
  cookieStore.set(DASHBOARD_COOKIE, createDashboardToken(), dashboardCookieOptions());
  return Response.json({ authenticated: true });
}
