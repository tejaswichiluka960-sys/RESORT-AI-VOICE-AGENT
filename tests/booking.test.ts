import { describe, expect, it } from "vitest";
import {
  checkAvailability,
  createBooking,
  type CreateBookingResult,
} from "../lib/tools/booking";
import { calculatePrice } from "../lib/tools/pricing";
import { type DbClient, type DbPool } from "../lib/tools/shared";

type QueryResponse = { rows: unknown[]; rowCount: number };

class FakeQuery implements Pick<DbPool, "query"> {
  constructor(private readonly responses: unknown[][]) {}

  async query<T>(_text: string, _values?: unknown[]): Promise<{ rows: T[]; rowCount: number }> {
    return {
      rows: (this.responses.shift() ?? []) as T[],
      rowCount: 0,
    };
  }
}

class FakeClient implements DbClient {
  public readonly statements: string[] = [];

  constructor(private readonly responses: unknown[][]) {}

  async query<T>(text: string, _values?: unknown[]): Promise<QueryResponse & { rows: T[] }> {
    this.statements.push(text);
    return {
      rows: (this.responses.shift() ?? []) as T[],
      rowCount: 0,
    };
  }

  release(): void {}
}

class FakePool extends FakeQuery implements DbPool {
  constructor(
    responses: unknown[][],
    private readonly client: FakeClient,
  ) {
    super(responses);
  }

  async connect(): Promise<DbClient> {
    return this.client;
  }
}

const validBooking = {
  confirmed: true,
  roomType: "Standard Room",
  checkIn: "2026-12-10",
  checkOut: "2026-12-12",
  guests: 2,
  guestName: "Asha Rao",
  phone: "+919999999999",
  email: "asha@example.com",
};

describe("checkAvailability", () => {
  it("calculates nights and total from server-side room pricing", async () => {
    const db = new FakeQuery([
      [{ type: "Standard Room", price_per_night: "5000.00", capacity: 2 }],
      [
        { date: "2026-12-10", units_available: 3, booked_units: 0 },
        { date: "2026-12-11", units_available: 3, booked_units: 1 },
      ],
    ]);

    await expect(checkAvailability(validBooking, db)).resolves.toMatchObject({
      available: true,
      nights: 2,
      pricePerNight: 5000,
      total: 11200,
      unitsAvailable: 2,
    });
  });

  it("reports sold out dates instead of allowing an overlap", async () => {
    const db = new FakeQuery([
      [{ type: "Standard Room", price_per_night: "5000.00", capacity: 2 }],
      [
        { date: "2026-12-10", units_available: 1, booked_units: 1 },
        { date: "2026-12-11", units_available: 1, booked_units: 0 },
      ],
    ]);

    await expect(checkAvailability(validBooking, db)).resolves.toMatchObject({
      available: false,
      reason: "SOLD_OUT",
      total: null,
    });
  });
});

describe("createBooking", () => {
  it("requires explicit caller confirmation before touching the database", async () => {
    const db = new FakePool([], new FakeClient([]));

    await expect(
      createBooking({ ...validBooking, confirmed: false }, db),
    ).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
    });
  });

  it("creates a confirmed booking after locking inventory and checking overlap", async () => {
    const client = new FakeClient([
      [],
      [{ type: "Standard Room", price_per_night: "5000.00", capacity: 2 }],
      [
        { date: "2026-12-10", units_available: 3 },
        { date: "2026-12-11", units_available: 3 },
      ],
      [
        { date: "2026-12-10", booked_units: 0 },
        { date: "2026-12-11", booked_units: 1 },
      ],
      [
        {
          id: "11111111-1111-4111-8111-111111111111",
          status: "confirmed",
          room_type: "Standard Room",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
          guests: 2,
          total: "11200.00",
        },
      ],
      [],
    ]);
    const db = new FakePool([], client);

    const result = await createBooking(validBooking, db);

    expect(result).toEqual<CreateBookingResult>({
      bookingId: "11111111-1111-4111-8111-111111111111",
      status: "confirmed",
      roomType: "Standard Room",
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      guests: 2,
      total: 11200,
      currency: "INR",
    });
    expect(client.statements[0]).toBe("BEGIN");
    expect(client.statements.at(-1)).toBe("COMMIT");
  });

  it("rolls back when the final available unit is already booked", async () => {
    const client = new FakeClient([
      [],
      [{ type: "Standard Room", price_per_night: "5000.00", capacity: 2 }],
      [
        { date: "2026-12-10", units_available: 1 },
        { date: "2026-12-11", units_available: 1 },
      ],
      [
        { date: "2026-12-10", booked_units: 1 },
        { date: "2026-12-11", booked_units: 0 },
      ],
    ]);
    const db = new FakePool([], client);

    await expect(createBooking(validBooking, db)).rejects.toMatchObject({
      code: "SOLD_OUT",
    });
    expect(client.statements.at(-1)).toBe("ROLLBACK");
  });
});

describe("Ramanji pricing rules", () => {
  it("applies long-stay discount and GST", () => {
    const result = calculatePrice({
      pricePerNight: 6000,
      baseGuests: 2,
      capacity: 3,
      checkIn: "2027-02-10",
      nights: 3,
      guests: 2,
    });

    expect(result.roomSubtotal).toBe(18000);
    expect(result.longStayDiscount).toBe(1800);
    expect(result.gst).toBe(1944);
    expect(result.total).toBe(18144);
  });

  it("applies peak surcharge and age-based extra guest pricing", () => {
    const result = calculatePrice({
      pricePerNight: 9500,
      baseGuests: 2,
      capacity: 4,
      checkIn: "2026-12-20",
      nights: 2,
      guests: 4,
      adults: 3,
      childrenUnder5: 0,
      children5To12: 1,
    });

    expect(result.peakNights).toBe(2);
    expect(result.peakSurcharge).toBe(3800);
    expect(result.extraPersonCharges).toBe(2400);
    expect(result.total).toBe(28224);
  });
});
