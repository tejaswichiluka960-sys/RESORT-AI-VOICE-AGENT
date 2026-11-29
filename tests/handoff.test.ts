import { describe, expect, it } from "vitest";
import { createHandoff, detectHandoffReason, signalsMisunderstanding } from "../lib/tools/handoff";
import type { DbQueryable } from "../lib/tools/shared";

class FakeDb implements DbQueryable {
  public readonly queries: string[] = [];

  constructor(private readonly responses: unknown[][]) {}

  async query<T>(text: string): Promise<{ rows: T[]; rowCount: number }> {
    this.queries.push(text);
    return { rows: (this.responses.shift() ?? []) as T[], rowCount: 1 };
  }
}

describe("handoff detection", () => {
  it("detects refund and manager requests", () => {
    expect(detectHandoffReason("I want a refund and need to speak to the manager.")).toBe("refund_or_dispute");
    expect(detectHandoffReason("I am upset about this service.")).toBe("complaint");
    expect(detectHandoffReason("Please call an ambulance.")).toBe("medical_emergency");
    expect(detectHandoffReason("I need 12 rooms for my group.")).toBe("group_booking");
  });

  it("does not classify an ordinary question as a handoff", () => {
    expect(detectHandoffReason("What time is breakfast?")).toBeUndefined();
  });

  it("recognizes repeated misunderstanding signals", () => {
    expect(signalsMisunderstanding("I do not understand, please repeat that.")).toBe(true);
    expect(signalsMisunderstanding("What time is breakfast?")).toBe(false);
  });
});

describe("createHandoff", () => {
  it("reuses an unresolved handoff for the same call and reason", async () => {
    const existing = {
      id: "1",
      callId: "11111111-1111-4111-8111-111111111111",
      reason: "complaint",
      summary: "Existing complaint",
      status: "queued",
    };
    const db = new FakeDb([[existing]]);

    await expect(
      createHandoff({
        callId: existing.callId,
        reason: "complaint",
        summary: "New wording",
      }, db),
    ).resolves.toEqual(existing);
    expect(db.queries).toHaveLength(1);
  });

  it("inserts a new queued handoff", async () => {
    const db = new FakeDb([
      [],
      [{
        id: "2",
        callId: "11111111-1111-4111-8111-111111111111",
        reason: "manager_request",
        summary: "Please call me",
        status: "queued",
      }],
    ]);

    await expect(
      createHandoff({
        callId: "11111111-1111-4111-8111-111111111111",
        reason: "manager_request",
        summary: "Please call me",
      }, db),
    ).resolves.toMatchObject({ status: "queued", reason: "manager_request" });
    expect(db.queries).toHaveLength(2);
  });
});
