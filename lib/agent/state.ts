import type { QueryResult } from "pg";
import { getDbPool } from "../db/client";
import type { AgentMessage, AgentToolCall } from "./types";
import type { DbQueryable } from "../tools/shared";

type StoredTurn = {
  role: "user" | "assistant" | "system" | "tool";
  text: string;
  tool_calls: unknown;
  stage_timings: unknown;
};

export type CallStatePatch = {
  intent?: string;
  checkIn?: string;
  checkOut?: string;
  adults?: number;
  children?: unknown[];
  roomType?: string;
  guestName?: string;
  phone?: string | null;
  email?: string | null;
  quote?: unknown;
  confirmed?: boolean;
  bookingId?: string;
  upsellOffered?: boolean;
  handoffReason?: string;
  outcome?: string;
};

export async function updateCallState(
  callId: string,
  patch: CallStatePatch,
  db: DbQueryable = getDbPool(),
): Promise<void> {
  const assignments: string[] = [];
  const values: unknown[] = [];
  const add = (column: string, value: unknown, cast = "") => {
    values.push(cast === "jsonb" ? JSON.stringify(value) : value);
    assignments.push(`${column} = $${values.length}${cast ? `::${cast}` : ""}`);
  };

  if (patch.intent !== undefined) add("intent", patch.intent);
  if (patch.checkIn !== undefined) add("check_in", patch.checkIn);
  if (patch.checkOut !== undefined) add("check_out", patch.checkOut);
  if (patch.adults !== undefined) add("adults", patch.adults);
  if (patch.children !== undefined) add("children", patch.children, "jsonb");
  if (patch.roomType !== undefined) add("room_type", patch.roomType);
  if (patch.guestName !== undefined) add("guest_name", patch.guestName);
  if (patch.phone !== undefined) add("phone", patch.phone);
  if (patch.email !== undefined) add("email", patch.email);
  if (patch.quote !== undefined) add("quote", patch.quote, "jsonb");
  if (patch.confirmed !== undefined) add("confirmed", patch.confirmed);
  if (patch.bookingId !== undefined) add("booking_id", patch.bookingId);
  if (patch.upsellOffered !== undefined) add("upsell_offered", patch.upsellOffered);
  if (patch.handoffReason !== undefined) add("handoff_reason", patch.handoffReason);
  if (patch.outcome !== undefined) add("outcome", patch.outcome);
  if (!assignments.length) return;

  values.push(callId);
  await db.query(`UPDATE calls SET ${assignments.join(", ")} WHERE id = $${values.length}`, values);
}

export async function ensureCall(
  requestedCallId: string | undefined,
  language: string,
  db: DbQueryable = getDbPool(),
): Promise<string> {
  if (requestedCallId) {
    const existing = await db.query<{ id: string }>(
      "SELECT id FROM calls WHERE id = $1",
      [requestedCallId],
    );

    if (existing.rows[0]) {
      return existing.rows[0].id;
    }

    const created = await db.query<{ id: string }>(
      `INSERT INTO calls (id, language)
       VALUES ($1, $2)
       RETURNING id`,
      [requestedCallId, language],
    );
    return created.rows[0].id;
  }

  const created = await db.query<{ id: string }>(
    `INSERT INTO calls (language)
     VALUES ($1)
     RETURNING id`,
    [language],
  );
  return created.rows[0].id;
}

export async function loadTurns(
  callId: string,
  db: DbQueryable = getDbPool(),
): Promise<StoredTurn[]> {
  const result = await db.query<StoredTurn>(
    `SELECT role, text, tool_calls, stage_timings
       FROM turns
      WHERE call_id = $1
      ORDER BY id ASC`,
    [callId],
  );
  return result.rows;
}

export async function persistTurn(
  callId: string,
  role: StoredTurn["role"],
  text: string,
  toolCalls: unknown[] = [],
  stageTimings: Record<string, number> = {},
  db: DbQueryable = getDbPool(),
): Promise<void> {
  await db.query(
    `INSERT INTO turns (call_id, role, text, tool_calls, stage_timings)
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)`,
    [callId, role, text, JSON.stringify(toolCalls), JSON.stringify(stageTimings)],
  );
}

export function turnsToMessages(turns: StoredTurn[]): AgentMessage[] {
  const messages: AgentMessage[] = [];

  for (const turn of turns) {
    if (turn.role === "user") {
      messages.push({ role: "user", content: turn.text });
      continue;
    }

    if (turn.role === "assistant") {
      const toolCalls = Array.isArray(turn.tool_calls)
        ? (turn.tool_calls as AgentToolCall[])
        : undefined;
      messages.push({
        role: "assistant",
        content: turn.text || null,
        ...(toolCalls?.length ? { tool_calls: toolCalls } : {}),
      });
      continue;
    }

    if (turn.role === "tool") {
      const toolMeta = Array.isArray(turn.tool_calls)
        ? (turn.tool_calls[0] as { tool_call_id?: string } | undefined)
        : undefined;
      if (toolMeta?.tool_call_id) {
        messages.push({
          role: "tool",
          tool_call_id: toolMeta.tool_call_id,
          content: turn.text,
        });
      }
    }
  }

  return messages;
}

export type { StoredTurn };
