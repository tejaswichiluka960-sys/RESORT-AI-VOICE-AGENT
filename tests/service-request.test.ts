import { describe, expect, it } from "vitest";
import { createServiceRequest } from "../lib/tools/service-request";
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

describe("service requests", () => {
  it("records a restaurant request using the approved service window", async () => {
    const db = new FakeDb([
      [],
      [{
        id: "1",
        call_id: callId,
        category: "restaurant",
        service: "restaurant_dinner",
        requested_date: "2030-05-10",
        requested_time: "20:00",
        party_size: 4,
        guest_name: "Guest",
        notes: "Vegetarian table",
        status: "requested",
      }],
    ]);

    await expect(createServiceRequest({
      callId,
      category: "restaurant",
      service: "restaurant_dinner",
      requestedDate: "2030-05-10",
      requestedTime: "20:00",
      partySize: 4,
      guestName: "Guest",
      notes: "Vegetarian table",
    }, db)).resolves.toMatchObject({
      category: "restaurant",
      service: "restaurant_dinner",
      requestedTime: "20:00",
      status: "requested",
    });
    expect(db.queries).toHaveLength(2);
  });

  it("uses the fixed approved time for a Sunday cooking class", async () => {
    const db = new FakeDb([
      [],
      [{
        id: "2",
        call_id: callId,
        category: "activity",
        service: "cooking_class",
        requested_date: "2030-01-06",
        requested_time: "11:00",
        party_size: 2,
        guest_name: null,
        notes: null,
        status: "requested",
      }],
    ]);

    await expect(createServiceRequest({
      callId,
      category: "activity",
      service: "cooking_class",
      requestedDate: "2030-01-06",
      partySize: 2,
    }, db)).resolves.toMatchObject({ requestedTime: "11:00", service: "cooking_class" });
  });

  it("rejects a service outside its approved time", async () => {
    const db = new FakeDb([]);

    await expect(createServiceRequest({
      callId,
      category: "activity",
      service: "kayaking",
      requestedDate: "2030-05-10",
      requestedTime: "17:00",
      partySize: 2,
    }, db)).rejects.toMatchObject({ code: "SERVICE_TIME_UNAVAILABLE" });
    expect(db.queries).toHaveLength(0);
  });
});
