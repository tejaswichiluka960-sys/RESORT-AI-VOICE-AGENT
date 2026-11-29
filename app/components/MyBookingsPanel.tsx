"use client";

import { useState } from "react";
import BookingPayment, { type BookingSummary } from "./BookingPayment";

type BookingRow = {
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
  payment_reference: string | null;
};

export default function MyBookingsPanel() {
  const [phone, setPhone] = useState("");
  const [bookingCode, setBookingCode] = useState("");
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function lookup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setStatus("");
    const params = new URLSearchParams();
    if (phone.trim()) params.set("phone", phone.trim());
    if (bookingCode.trim()) params.set("bookingCode", bookingCode.trim());
    try {
      const response = await fetch(`/api/bookings?${params.toString()}`, { cache: "no-store" });
      const payload = (await response.json()) as { ok?: boolean; bookings?: BookingRow[]; error?: { message?: string } };
      if (!response.ok || !payload.ok) throw new Error(payload.error?.message ?? "Bookings could not be loaded.");
      setBookings(payload.bookings ?? []);
      setStatus(payload.bookings?.length ? "Bookings loaded." : "No matching bookings found.");
    } catch (lookupError) {
      setError(lookupError instanceof Error ? lookupError.message : "Bookings could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="my-bookings" aria-labelledby="my-bookings-heading">
      <div className="my-bookings-heading">
        <div>
          <p className="eyebrow">My bookings</p>
          <h2 id="my-bookings-heading">Find your booking and ticket</h2>
          <p>Use the phone number from your booking or your booking code.</p>
        </div>
      </div>
      <form className="my-bookings-form" onSubmit={lookup}>
        <label>Phone number<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="9876543210" /></label>
        <span className="my-bookings-or">or</span>
        <label>Booking code<input value={bookingCode} onChange={(event) => setBookingCode(event.target.value)} placeholder="RAM-2027-00001" /></label>
        <button type="submit" disabled={busy || (!phone.trim() && !bookingCode.trim())}>{busy ? "Searching…" : "Find bookings"}</button>
      </form>
      {status && <p className="my-bookings-status" role="status">{status}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {bookings.map((booking) => (
        <BookingPayment
          key={booking.id}
          booking={{
            bookingId: booking.id,
            bookingCode: booking.booking_code,
            guestName: booking.guest_name,
            roomType: booking.room_type,
            checkIn: booking.check_in,
            checkOut: booking.check_out,
            guests: booking.guests,
            total: Number(booking.total),
            advanceDue: Number(booking.advance_due),
            paymentStatus: booking.payment_status,
            paymentReference: booking.payment_reference,
          }}
        />
      ))}
    </section>
  );
}
