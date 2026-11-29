import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDbPool } from "../../../../lib/db/client";

export const runtime = "nodejs";

const paymentInputSchema = z.object({
  bookingId: z.string().uuid(),
});

type BookingPaymentRow = {
  id: string;
  booking_code: string;
  guest_name: string;
  room_type: string;
  check_in: string;
  check_out: string;
  guests: number;
  total: string | number;
  advance_due: string | number;
  payment_status: "pending" | "paid";
  advance_paid: string | number;
  payment_reference: string | null;
  paid_at: string | null;
  status: "pending" | "confirmed" | "cancelled";
};

export async function POST(request: Request): Promise<Response> {
  try {
    const input = paymentInputSchema.parse(await request.json());
    const db = getDbPool();
    const existing = await db.query<BookingPaymentRow>(
      `SELECT id::text, booking_code, guest_name, room_type,
              check_in::text, check_out::text, guests, total, advance_due,
              payment_status, advance_paid, payment_reference, paid_at, status
         FROM bookings
        WHERE id = $1`,
      [input.bookingId],
    );
    const booking = existing.rows[0];

    if (!booking) {
      return NextResponse.json({ ok: false, error: { code: "NOT_FOUND", message: "Booking not found." } }, { status: 404 });
    }
    if (booking.status !== "confirmed") {
      return NextResponse.json({ ok: false, error: { code: "BOOKING_NOT_PAYABLE", message: "Only confirmed bookings can receive a payment." } }, { status: 409 });
    }
    if (booking.payment_status === "paid") {
      return NextResponse.json({ ok: true, demo: true, alreadyPaid: true, result: booking });
    }

    const updated = await db.query<BookingPaymentRow>(
      `UPDATE bookings
          SET payment_status = 'paid',
              advance_paid = advance_due,
              payment_reference = $2,
              paid_at = NOW(),
              updated_at = NOW()
        WHERE id = $1
          AND status = 'confirmed'
          AND payment_status = 'pending'
      RETURNING id::text, booking_code, guest_name, room_type,
                check_in::text, check_out::text, guests, total, advance_due,
                payment_status, advance_paid, payment_reference, paid_at, status`,
      [input.bookingId, `DEMO-${randomUUID().slice(0, 8).toUpperCase()}`],
    );
    const result = updated.rows[0];
    if (!result) {
      const retry = await db.query<BookingPaymentRow>(
        `SELECT id::text, booking_code, guest_name, room_type,
                check_in::text, check_out::text, guests, total, advance_due,
                payment_status, advance_paid, payment_reference, paid_at, status
           FROM bookings
          WHERE id = $1`,
        [input.bookingId],
      );
      return NextResponse.json({ ok: true, demo: true, alreadyPaid: true, result: retry.rows[0] });
    }

    return NextResponse.json({ ok: true, demo: true, alreadyPaid: false, result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "A valid booking ID is required." } }, { status: 400 });
    }
    return NextResponse.json({ ok: false, error: { code: "PAYMENT_FAILED", message: "The demo payment could not be completed." } }, { status: 500 });
  }
}
