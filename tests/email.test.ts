import { describe, expect, it, vi } from "vitest";
import { sendBookingConfirmation } from "../lib/notify/email";

const booking = {
  bookingId: "11111111-1111-4111-8111-111111111111",
  bookingCode: "RAM-2027-00001",
  status: "confirmed" as const,
  roomType: "Garden Room",
  checkIn: "2027-01-10",
  checkOut: "2027-01-12",
  guests: 2,
  total: 10080,
  advanceDue: 3024,
  currency: "INR" as const,
  guestName: "Asha Rao",
  email: "asha@example.com",
};

describe("booking confirmation email", () => {
  it("skips when the guest has no email", async () => {
    await expect(sendBookingConfirmation({ ...booking, email: null })).resolves.toEqual({
      status: "skipped_no_email",
    });
  });

  it("reports missing provider configuration without sending", async () => {
    const previousKey = process.env.RESEND_API_KEY;
    const previousFrom = process.env.RESORT_FROM_EMAIL;
    delete process.env.RESEND_API_KEY;
    delete process.env.RESORT_FROM_EMAIL;

    await expect(sendBookingConfirmation(booking)).resolves.toEqual({
      status: "not_configured",
    });

    if (previousKey) process.env.RESEND_API_KEY = previousKey;
    if (previousFrom) process.env.RESORT_FROM_EMAIL = previousFrom;
  });

  it("sends the confirmation through Resend", async () => {
    process.env.RESEND_API_KEY = "test-key";
    process.env.RESORT_FROM_EMAIL = "Ramanji <reservations@example.com>";
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ id: "email_123" }), { status: 200 }),
    );

    await expect(sendBookingConfirmation(booking, fetcher)).resolves.toEqual({
      status: "sent",
      providerId: "email_123",
    });
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer test-key" }),
      }),
    );
  });
});
