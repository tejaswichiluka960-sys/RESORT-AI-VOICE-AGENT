"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export type BookingSummary = {
  bookingId: string;
  bookingCode: string;
  guestName?: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  total: number;
  advanceDue: number;
  paymentStatus: "pending" | "paid";
  paymentReference?: string | null;
};

function money(value: number): string {
  return `INR ${value.toLocaleString("en-IN")}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  })[character] ?? character);
}

export function downloadBookingTicket(booking: BookingSummary): void {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ramanji Booking ${escapeHtml(booking.bookingCode)}</title><style>body{font-family:Arial,sans-serif;color:#1f2a2a;max-width:680px;margin:40px auto;padding:24px;border:1px solid #ded9ce;border-radius:16px}h1{color:#8f4527}dt{font-weight:bold;margin-top:14px}dd{margin:4px 0 0}</style></head><body><h1>Ramanji, Unique Resort</h1><p>Booking confirmation ticket</p><dl><dt>Booking code</dt><dd>${escapeHtml(booking.bookingCode)}</dd><dt>Guest</dt><dd>${escapeHtml(booking.guestName ?? "Guest")}</dd><dt>Room</dt><dd>${escapeHtml(booking.roomType)}</dd><dt>Stay</dt><dd>${escapeHtml(booking.checkIn)} to ${escapeHtml(booking.checkOut)}</dd><dt>Guests</dt><dd>${booking.guests}</dd><dt>Total</dt><dd>${money(booking.total)}</dd><dt>Advance paid</dt><dd>${money(booking.advanceDue)}</dd></dl><p>Keep this ticket for check-in. Remaining balance is payable at check-in.</p></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `ramanji-booking-${booking.bookingCode}.html`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function BookingPayment({ booking }: { booking: BookingSummary }) {
  const [payment, setPayment] = useState<BookingSummary>(booking);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function simulatePayment() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/payments/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: payment.bookingId }),
      });
      const payload = (await response.json()) as { ok?: boolean; result?: Record<string, unknown>; error?: { message?: string } };
      if (!response.ok || !payload.ok || !payload.result) throw new Error(payload.error?.message ?? "Demo payment failed.");
      const result = payload.result;
      setPayment((current) => ({
        ...current,
        paymentStatus: "paid",
        paymentReference: typeof result.payment_reference === "string" ? result.payment_reference : current.paymentReference,
      }));
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : "Demo payment failed.");
    } finally {
      setBusy(false);
    }
  }

  const qrValue = `upi://pay?pa=ramanji-demo@upi&pn=Ramanji%20Unique%20Resort&am=${payment.advanceDue}&cu=INR&tn=${encodeURIComponent(payment.bookingCode)}`;

  return (
    <section className="payment-card" aria-label={`Payment for booking ${payment.bookingCode}`}>
      <div>
        <span className="message-label">{payment.paymentStatus === "paid" ? "Payment complete" : "Advance payment"}</span>
        <h3>{payment.paymentStatus === "paid" ? "Booking ticket ready" : "Pay the advance to receive your ticket"}</h3>
        <p>Booking <strong>{payment.bookingCode}</strong> · Advance due <strong>{money(payment.advanceDue)}</strong></p>
        {payment.paymentStatus === "paid" ? (
          <>
            <p className="payment-success">Demo payment received. Reference: {payment.paymentReference ?? "Demo payment"}</p>
            <button className="payment-button" type="button" onClick={() => downloadBookingTicket(payment)}>Download booking ticket</button>
          </>
        ) : (
          <>
            <p className="payment-demo-note">Demo only: no real money is charged. Scan the QR or use the button below to simulate payment.</p>
            <button className="payment-button" type="button" onClick={simulatePayment} disabled={busy}>{busy ? "Processing…" : "Simulate UPI payment"}</button>
            {error && <p className="error-message" role="alert">{error}</p>}
          </>
        )}
      </div>
      {payment.paymentStatus === "pending" && (
        <div className="payment-qr" aria-label="Demo UPI payment QR code">
          <QRCodeSVG value={qrValue} size={156} includeMargin bgColor="#fffdf8" fgColor="#1f2a2a" level="M" />
          <small>Demo UPI QR</small>
        </div>
      )}
    </section>
  );
}
