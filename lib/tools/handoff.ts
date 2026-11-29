import { z } from "zod";
import { getDbPool } from "../db/client";
import { parseToolInput, ToolError, type DbQueryable } from "./shared";

export const handoffReasonSchema = z.enum([
  "complaint",
  "refund_or_dispute",
  "manager_request",
  "group_booking",
  "medical_emergency",
  "repeated_misunderstanding",
  "unanswered_question",
]);

export const createHandoffInputSchema = z.object({
  callId: z.string().uuid(),
  reason: handoffReasonSchema,
  summary: z.string().trim().min(1).max(2000),
});

export type HandoffResult = {
  id: string;
  callId: string;
  reason: z.infer<typeof handoffReasonSchema>;
  summary: string;
  status: "queued" | "assigned" | "resolved";
};

export async function createHandoff(
  input: unknown,
  db: DbQueryable = getDbPool(),
): Promise<HandoffResult> {
  const parsed = parseToolInput(createHandoffInputSchema, input);
  const existing = await db.query<HandoffResult>(
    `SELECT id::text, call_id::text AS "callId", reason, summary, status
       FROM handoffs
      WHERE call_id = $1
        AND reason = $2
        AND status <> 'resolved'
      ORDER BY created_at DESC
      LIMIT 1`,
    [parsed.callId, parsed.reason],
  );

  if (existing.rows[0]) return existing.rows[0];

  const result = await db.query<HandoffResult>(
    `INSERT INTO handoffs (call_id, reason, summary)
     VALUES ($1, $2, $3)
     RETURNING id::text, call_id::text AS "callId", reason, summary, status`,
    [parsed.callId, parsed.reason, parsed.summary],
  );

  const handoff = result.rows[0];
  if (!handoff) {
    throw new ToolError("HANDOFF_FAILED", "The handoff could not be queued.");
  }

  return handoff;
}

export function detectHandoffReason(message: string): z.infer<typeof handoffReasonSchema> | undefined {
  const normalized = message.toLocaleLowerCase();

  if (/medical emergency|not breathing|ambulance|injury|hurt|bleeding/.test(normalized)) {
    return "medical_emergency";
  }

  if (/refund|dispute|charged|payment problem|money back/.test(normalized)) {
    return "refund_or_dispute";
  }

  if (/manager|human|person|staff member|speak to someone|speak to a person/.test(normalized)) {
    return "manager_request";
  }

  if (/complaint|complain|angry|upset|unhappy|terrible|bad service/.test(normalized)) {
    return "complaint";
  }

  if (/more than 10 rooms|11 rooms|12 rooms|13 rooms|14 rooms|15 rooms/.test(normalized)) {
    return "group_booking";
  }

  return undefined;
}

export function signalsMisunderstanding(message: string): boolean {
  return /i don't understand|i do not understand|not clear|repeat that|say that again|you misunderstood|wrong information|what do you mean/.test(message.toLocaleLowerCase());
}
