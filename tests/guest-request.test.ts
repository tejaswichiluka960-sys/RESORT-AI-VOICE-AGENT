import { describe, expect, it } from "vitest";
import { createGuestRequest } from "../lib/tools/guest-request";
import type { DbQueryable } from "../lib/tools/shared";

class FakeDb implements DbQueryable {
  public readonly queries: string[] = [];

  constructor(private readonly responses: unknown[][]) {}

  async query<T>(text: string): Promise<{ rows: T[]; rowCount: number }> {
    this.queries.push(text);
    return { rows: (this.responses.shift() ?? []) as T[], rowCount: 1 };
  }
}

const callId = "11111111-1111-4111-8111-111111111111";

describe("guest requests", () => {
  it("records housekeeping details for staff confirmation", async () => {
    const db = new FakeDb([
      [],
      [{
        id: "1",
        call_id: callId,
        request_type: "housekeeping",
        requested_date: "2030-05-10",
        requested_time: null,
        guest_name: "Guest",
        notes: "Please send two extra towels.",
        status: "requested",
      }],
    ]);

    await expect(createGuestRequest({
      callId,
      requestType: "housekeeping",
      requestedDate: "2030-05-10",
      guestName: "Guest",
      notes: "Please send two extra towels.",
    }, db)).resolves.toMatchObject({
      requestType: "housekeeping",
      requestedTime: null,
      status: "requested",
    });
  });

  it("requires a pickup time for transport", async () => {
    const db = new FakeDb([]);

    await expect(createGuestRequest({
      callId,
      requestType: "transport",
      requestedDate: "2030-05-10",
      notes: "Airport transfer to Rajiv Gandhi International Airport.",
    }, db)).rejects.toMatchObject({ code: "TRANSPORT_TIME_REQUIRED" });
    expect(db.queries).toHaveLength(0);
  });

  it("defaults late checkout to 15:00", async () => {
    const db = new FakeDb([
      [],
      [{
        id: "2",
        call_id: callId,
        request_type: "late_checkout",
        requested_date: "2030-05-10",
        requested_time: "15:00",
        guest_name: null,
        notes: "We have evening plans.",
        status: "requested",
      }],
    ]);

    await expect(createGuestRequest({
      callId,
      requestType: "late_checkout",
      requestedDate: "2030-05-10",
      notes: "We have evening plans.",
    }, db)).resolves.toMatchObject({ requestedTime: "15:00", requestType: "late_checkout" });
  });

  it("rejects late checkout after 15:00", async () => {
    const db = new FakeDb([]);

    await expect(createGuestRequest({
      callId,
      requestType: "late_checkout",
      requestedDate: "2030-05-10",
      requestedTime: "16:00",
      notes: "Please stay until 4 PM.",
    }, db)).rejects.toMatchObject({ code: "LATE_CHECKOUT_LIMIT" });
  });
});
