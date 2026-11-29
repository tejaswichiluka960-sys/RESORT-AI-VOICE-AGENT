import { z } from "zod";
import { getDbPool } from "../db/client";
import { parseToolInput, ToolError, type DbQueryable } from "./shared";

export const guestRequestTypeSchema = z.enum(["housekeeping", "transport", "late_checkout"]);

const isoDateSchema = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date format YYYY-MM-DD.").refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Use a real calendar date.");

const timeSchema = z.string().trim().regex(/^\d{2}:\d{2}$/, "Use the time format HH:MM.").refine((value) => {
  const [hours, minutes] = value.split(":").map(Number);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}, "Use a valid 24-hour time.");

export const guestRequestInputSchema = z.object({
  callId: z.string().uuid(),
  requestType: guestRequestTypeSchema,
  requestedDate: isoDateSchema,
  requestedTime: timeSchema.optional(),
  guestName: z.string().trim().min(1).max(120).optional(),
  notes: z.string().trim().min(1).max(1000),
});

export type GuestRequestResult = {
  id: string;
  callId: string;
  requestType: z.infer<typeof guestRequestTypeSchema>;
  requestedDate: string;
  requestedTime: string | null;
  guestName: string | null;
  notes: string;
  status: "requested" | "confirmed" | "completed" | "cancelled";
};

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function mapRow(row: {
  id: string;
  call_id: string;
  request_type: z.infer<typeof guestRequestTypeSchema>;
  requested_date: string;
  requested_time: string | null;
  guest_name: string | null;
  notes: string;
  status: GuestRequestResult["status"];
}): GuestRequestResult {
  return {
    id: row.id,
    callId: row.call_id,
    requestType: row.request_type,
    requestedDate: row.requested_date,
    requestedTime: row.requested_time,
    guestName: row.guest_name,
    notes: row.notes,
    status: row.status,
  };
}

function validateRequest(
  parsed: z.infer<typeof guestRequestInputSchema>,
): { requestedTime: string | null } {
  const today = new Date().toISOString().slice(0, 10);
  if (parsed.requestedDate < today) {
    throw new ToolError("GUEST_REQUEST_DATE_IN_PAST", "Guest requests must be for today or a future date.");
  }

  if (parsed.requestType === "transport" && !parsed.requestedTime) {
    throw new ToolError("TRANSPORT_TIME_REQUIRED", "Please provide the requested pickup or transport time.");
  }

  const requestedTime = parsed.requestType === "late_checkout"
    ? parsed.requestedTime ?? "15:00"
    : parsed.requestedTime ?? null;

  if (parsed.requestType === "late_checkout" && requestedTime && timeToMinutes(requestedTime) > timeToMinutes("15:00")) {
    throw new ToolError("LATE_CHECKOUT_LIMIT", "Late checkout is available until 15:00. After 15:00, a full night is charged and the request needs human confirmation.");
  }

  return { requestedTime };
}

export async function createGuestRequest(
  input: unknown,
  db: DbQueryable = getDbPool(),
): Promise<GuestRequestResult> {
  const parsed = parseToolInput(guestRequestInputSchema, input);
  const { requestedTime } = validateRequest(parsed);
  const existing = await db.query<Parameters<typeof mapRow>[0]>(
    `SELECT id::text, call_id::text, request_type, requested_date::text,
            to_char(requested_time, 'HH24:MI') AS requested_time,
            guest_name, notes, status
       FROM guest_requests
      WHERE call_id = $1
        AND request_type = $2
        AND requested_date = $3::date
        AND requested_time IS NOT DISTINCT FROM $4::time
        AND status <> 'cancelled'
      ORDER BY created_at DESC
      LIMIT 1`,
    [parsed.callId, parsed.requestType, parsed.requestedDate, requestedTime],
  );

  if (existing.rows[0]) return mapRow(existing.rows[0]);

  const created = await db.query<Parameters<typeof mapRow>[0]>(
    `INSERT INTO guest_requests
       (call_id, request_type, requested_date, requested_time, guest_name, notes)
     VALUES ($1, $2, $3::date, $4::time, $5, $6)
     RETURNING id::text, call_id::text, request_type, requested_date::text,
               to_char(requested_time, 'HH24:MI') AS requested_time,
               guest_name, notes, status`,
    [parsed.callId, parsed.requestType, parsed.requestedDate, requestedTime, parsed.guestName ?? null, parsed.notes],
  );

  if (!created.rows[0]) {
    throw new ToolError("GUEST_REQUEST_FAILED", "The guest request could not be recorded.");
  }

  return mapRow(created.rows[0]);
}
