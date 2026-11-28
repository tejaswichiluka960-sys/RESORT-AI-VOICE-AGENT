import { z } from "zod";
import { getDbPool } from "../db/client";
import { parseToolInput, ToolError, type DbQueryable } from "./shared";

const offerSchema = z.enum([
  "candlelight_dinner",
  "spa_couple_package",
  "late_checkout",
  "airport_transfer",
  "bonfire_evening",
]);

export const upsellInputSchema = z.object({
  callId: z.string().uuid(),
  offer: offerSchema,
  accepted: z.boolean().nullable(),
});

export type UpsellResult = {
  id: string;
  offer: z.infer<typeof offerSchema>;
  accepted: boolean | null;
};

export async function recordUpsell(
  input: unknown,
  db: DbQueryable = getDbPool(),
): Promise<UpsellResult> {
  const parsed = parseToolInput(upsellInputSchema, input);
  const existing = await db.query<UpsellResult>(
    `SELECT id::text, offer, accepted
       FROM upsells
      WHERE call_id = $1
      ORDER BY created_at ASC
      LIMIT 1`,
    [parsed.callId],
  );

  if (existing.rows[0]) {
    if (parsed.accepted !== null && existing.rows[0].accepted === null) {
      const updated = await db.query<UpsellResult>(
        `UPDATE upsells
            SET accepted = $2
          WHERE id = $1
          RETURNING id::text, offer, accepted`,
        [existing.rows[0].id, parsed.accepted],
      );
      if (updated.rows[0]) return updated.rows[0];
    }
    return existing.rows[0];
  }

  const created = await db.query<UpsellResult>(
    `INSERT INTO upsells (call_id, offer, accepted)
     VALUES ($1, $2, $3)
     RETURNING id::text, offer, accepted`,
    [parsed.callId, parsed.offer, parsed.accepted],
  );
  if (!created.rows[0]) {
    throw new ToolError("UPSELL_FAILED", "The upsell could not be recorded.");
  }
  return created.rows[0];
}
