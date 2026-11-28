import { describe, expect, it } from "vitest";
import { recordUpsell } from "../lib/tools/upsell";
import type { DbQueryable } from "../lib/tools/shared";

class FakeDb implements DbQueryable {
  public readonly queries: string[] = [];

  constructor(private readonly responses: unknown[][]) {}

  async query<T>(text: string): Promise<{ rows: T[]; rowCount: number }> {
    this.queries.push(text);
    return { rows: (this.responses.shift() ?? []) as T[], rowCount: 1 };
  }
}

describe("one-time upsell tracking", () => {
  it("records the first offer", async () => {
    const db = new FakeDb([
      [],
      [{ id: "1", offer: "spa_couple_package", accepted: null }],
    ]);
    await expect(recordUpsell({
      callId: "11111111-1111-4111-8111-111111111111",
      offer: "spa_couple_package",
      accepted: null,
    }, db)).resolves.toMatchObject({ offer: "spa_couple_package", accepted: null });
    expect(db.queries).toHaveLength(2);
  });

  it("updates the pending offer decision and does not repeat a declined offer", async () => {
    const db = new FakeDb([
      [{ id: "1", offer: "spa_couple_package", accepted: null }],
      [{ id: "1", offer: "spa_couple_package", accepted: false }],
    ]);
    await expect(recordUpsell({
      callId: "11111111-1111-4111-8111-111111111111",
      offer: "spa_couple_package",
      accepted: false,
    }, db)).resolves.toMatchObject({ accepted: false });

    const reused = new FakeDb([[{ id: "1", offer: "spa_couple_package", accepted: false }]]);
    await expect(recordUpsell({
      callId: "11111111-1111-4111-8111-111111111111",
      offer: "bonfire_evening",
      accepted: null,
    }, reused)).resolves.toMatchObject({ offer: "spa_couple_package", accepted: false });
    expect(reused.queries).toHaveLength(1);
  });
});
