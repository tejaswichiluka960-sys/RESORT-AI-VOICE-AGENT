import { describe, expect, it } from "vitest";
import { getPricingGuidance, explainPriceCalculation } from "../lib/tools/pricing-guidance";

class FakeDb {
  constructor(private readonly responses: unknown[][]) {}

  async query<T>(): Promise<{ rows: T[]; rowCount: number }> {
    return { rows: (this.responses.shift() ?? []) as T[], rowCount: 0 };
  }
}

describe("pricing guidance", () => {
  it("explains the approved calculation factors", () => {
    const explanation = explainPriceCalculation({
      nights: 3,
      peakNights: 0,
      roomSubtotal: 18000,
      peakSurcharge: 0,
      longStayDiscount: 1800,
      extraPersonCharges: 0,
      taxableSubtotal: 16200,
      gst: 1944,
      total: 18144,
      advanceDue: 5443,
      guests: 2,
      adults: 2,
      childrenUnder5: 0,
      children5To12: 0,
    });

    expect(explanation.summary).toContain("18,144");
    expect(explanation.factors.join(" ")).toContain("Long-stay discount");
    expect(explanation.factors.join(" ")).toContain("GST at 12%");
  });

  it("suggests an available non-peak alternative with savings", async () => {
    const db = new FakeDb([
      [{ type: "Garden Room", price_per_night: "5000.00", capacity: 2, base_guests: 2 }],
      [{ date: "2027-01-05", units_available: 2 }, { date: "2027-01-06", units_available: 2 }],
      [{ type: "Garden Room", price_per_night: "5000.00", capacity: 2, base_guests: 2 }],
      [{ date: "2027-01-04", units_available: 2 }, { date: "2027-01-05", units_available: 2 }],
      [{ type: "Garden Room", price_per_night: "5000.00", capacity: 2, base_guests: 2 }],
      [{ date: "2027-01-06", units_available: 2 }, { date: "2027-01-07", units_available: 2 }],
    ]);

    await expect(getPricingGuidance({
      roomType: "Garden Room",
      checkIn: "2027-01-05",
      checkOut: "2027-01-07",
      guests: 2,
      searchDays: 1,
    }, db)).resolves.toMatchObject({
      requested: { total: 12320 },
      cheaperDates: [{ checkIn: "2027-01-06", checkOut: "2027-01-08", total: 11200, savings: 1120 }],
    });
  });
});
