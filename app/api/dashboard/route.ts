import { getDbPool } from "../../../lib/db/client";
import { cookies } from "next/headers";
import { DASHBOARD_COOKIE, dashboardAuthConfigured, isDashboardTokenValid } from "../../../lib/dashboard/auth";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  const cookieStore = await cookies();
  if (!dashboardAuthConfigured() || !isDashboardTokenValid(cookieStore.get(DASHBOARD_COOKIE)?.value)) {
    return Response.json({ error: "DASHBOARD_AUTH_REQUIRED" }, { status: 401 });
  }

  try {
    const db = getDbPool();
    const [summaryResult, bookingsResult, handoffsResult] = await Promise.all([
      db.query<{
        total_calls: string;
        confirmed_bookings: string;
        cancelled_bookings: string;
        revenue: string | null;
        queued_handoffs: string;
      }>(
        `SELECT
           (SELECT COUNT(*) FROM calls)::text AS total_calls,
           (SELECT COUNT(*) FROM bookings WHERE status = 'confirmed')::text AS confirmed_bookings,
           (SELECT COUNT(*) FROM bookings WHERE status = 'cancelled')::text AS cancelled_bookings,
           (SELECT COALESCE(SUM(total), 0) FROM bookings WHERE status = 'confirmed')::text AS revenue,
           (SELECT COUNT(*) FROM handoffs WHERE status = 'queued')::text AS queued_handoffs`,
      ),
      db.query<{
        id: string;
        booking_code: string;
        guest_name: string;
        room_type: string;
        check_in: string;
        check_out: string;
        guests: number;
        total: string | number;
        advance_due: string | number;
        status: string;
      }>(
        `SELECT id::text, booking_code, guest_name, room_type, check_in::text,
                check_out::text, guests, total, advance_due, status
           FROM bookings
          ORDER BY created_at DESC
          LIMIT 10`,
      ),
      db.query<{
        id: string;
        reason: string;
        summary: string;
        status: string;
        created_at: string;
      }>(
        `SELECT id::text, reason, summary, status, created_at::text
           FROM handoffs
          WHERE status <> 'resolved'
          ORDER BY created_at DESC
          LIMIT 10`,
      ),
    ]);

    const summary = summaryResult.rows[0];
    return Response.json({
      summary: {
        totalCalls: Number(summary?.total_calls ?? 0),
        confirmedBookings: Number(summary?.confirmed_bookings ?? 0),
        cancelledBookings: Number(summary?.cancelled_bookings ?? 0),
        revenue: Number(summary?.revenue ?? 0),
        queuedHandoffs: Number(summary?.queued_handoffs ?? 0),
      },
      bookings: bookingsResult.rows,
      handoffs: handoffsResult.rows,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Dashboard query failed", error);
    return Response.json(
      { error: "DASHBOARD_UNAVAILABLE", message: "Dashboard data is unavailable." },
      { status: 503 },
    );
  }
}
