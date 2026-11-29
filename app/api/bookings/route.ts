import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "../../../lib/db/client";

export const runtime = "nodejs";

const lookupSchema = z.object({
  phone: z.string().trim().min(5).max(40).optional(),
  bookingCode: z.string().trim().min(5).max(40).optional(),
}).refine((value) => value.phone || value.bookingCode, "Phone number or booking code is required.");

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const parsed = lookupSchema.safeParse({
    phone: url.searchParams.get("phone") ?? undefined,
    bookingCode: url.searchParams.get("bookingCode") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "Enter your phone number or booking code." } }, { status: 400 });
  }

  const db = getDbPool();
  const result = await db.query(
    `SELECT id::text, booking_code, guest_name, room_type,
            check_in::text, check_out::text, guests, total, advance_due,
            payment_status, advance_paid, payment_reference, paid_at, status,
            created_at
       FROM bookings
      WHERE ($1::text IS NOT NULL AND phone = $1)
         OR ($2::text IS NOT NULL AND booking_code = $2)
      ORDER BY created_at DESC
      LIMIT 20`,
    [parsed.data.phone ?? null, parsed.data.bookingCode ?? null],
  );

  return NextResponse.json({ ok: true, bookings: result.rows });
}
