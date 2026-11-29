import type { CreateBookingResult } from "../tools/booking";

export type BookingEmailInput = CreateBookingResult & {
  guestName: string;
  email: string | null | undefined;
};

export type EmailDeliveryResult = {
  status: "sent" | "skipped_no_email" | "not_configured" | "failed";
  providerId?: string;
  message?: string;
};

type EmailFetcher = typeof fetch;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

export async function sendBookingConfirmation(
  input: BookingEmailInput,
  fetcher: EmailFetcher = fetch,
): Promise<EmailDeliveryResult> {
  if (!input.email) return { status: "skipped_no_email" };

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESORT_FROM_EMAIL;
  if (!apiKey || !from) return { status: "not_configured" };

  const guestName = escapeHtml(input.guestName);
  const roomType = escapeHtml(input.roomType);
  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.email],
      subject: `Ramanji, Unique Resort booking confirmation ${input.bookingId}`,
      html: `
        <h2>Booking confirmed</h2>
        <p>Dear ${guestName},</p>
        <p>Your booking at Ramanji, Unique Resort is confirmed.</p>
        <p><strong>Booking ID:</strong> ${escapeHtml(input.bookingCode || input.bookingId)}<br />
        <strong>Room:</strong> ${roomType}<br />
        <strong>Check-in:</strong> ${escapeHtml(input.checkIn)}<br />
        <strong>Check-out:</strong> ${escapeHtml(input.checkOut)}<br />
        <strong>Guests:</strong> ${input.guests}<br />
        <strong>Total:</strong> INR ${input.total.toLocaleString("en-IN")}<br />
        <strong>Advance due:</strong> INR ${input.advanceDue.toLocaleString("en-IN")}</p>
        <p>Please bring a valid government photo ID at check-in.</p>
      `,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("Booking confirmation email failed", response.status, errorText.slice(0, 500));
    return { status: "failed", message: `Email provider returned HTTP ${response.status}.` };
  }

  const payload = (await response.json()) as { id?: string };
  return { status: "sent", ...(payload.id ? { providerId: payload.id } : {}) };
}
