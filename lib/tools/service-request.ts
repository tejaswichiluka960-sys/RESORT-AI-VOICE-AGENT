import { z } from "zod";
import { getDbPool } from "../db/client";
import { parseToolInput, ToolError, type DbQueryable } from "./shared";

export const serviceCategorySchema = z.enum(["spa", "restaurant", "activity"]);
export const serviceNameSchema = z.enum([
  "spa_couple_package",
  "spa_single_massage",
  "restaurant_breakfast",
  "restaurant_lunch",
  "restaurant_dinner",
  "guided_nature_walk",
  "kayaking",
  "bonfire_evening",
  "cooking_class",
]);

const isoDateSchema = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date format YYYY-MM-DD.").refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.toISOString().slice(0, 10) === value;
}, "Use a real calendar date.");

const timeSchema = z.string().trim().regex(/^\d{2}:\d{2}$/, "Use the time format HH:MM.").refine((value) => {
  const [hours, minutes] = value.split(":").map(Number);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}, "Use a valid 24-hour time.");

export const serviceRequestInputSchema = z.object({
  callId: z.string().uuid(),
  category: serviceCategorySchema,
  service: serviceNameSchema,
  requestedDate: isoDateSchema,
  requestedTime: timeSchema.optional(),
  partySize: z.number().int().min(1).max(20),
  guestName: z.string().trim().min(1).max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});

type ServiceDefinition = {
  category: z.infer<typeof serviceCategorySchema>;
  label: string;
  defaultTime?: string;
  fixedTime?: string;
  allowedDays?: number[];
  openingTime?: string;
  closingTime?: string;
};

export const serviceCatalog: Record<z.infer<typeof serviceNameSchema>, ServiceDefinition> = {
  spa_couple_package: { category: "spa", label: "spa couple package", openingTime: "10:00", closingTime: "20:00" },
  spa_single_massage: { category: "spa", label: "single 60-minute massage", openingTime: "10:00", closingTime: "20:00" },
  restaurant_breakfast: { category: "restaurant", label: "breakfast", openingTime: "07:30", closingTime: "10:30" },
  restaurant_lunch: { category: "restaurant", label: "restaurant lunch", openingTime: "12:30", closingTime: "15:30" },
  restaurant_dinner: { category: "restaurant", label: "restaurant dinner", openingTime: "19:00", closingTime: "23:00" },
  guided_nature_walk: { category: "activity", label: "guided nature walk", fixedTime: "06:30", defaultTime: "06:30" },
  kayaking: { category: "activity", label: "kayaking", fixedTime: "16:00", defaultTime: "16:00" },
  bonfire_evening: { category: "activity", label: "bonfire evening", fixedTime: "19:30", defaultTime: "19:30", allowedDays: [5, 6] },
  cooking_class: { category: "activity", label: "cooking class", fixedTime: "11:00", defaultTime: "11:00", allowedDays: [0] },
};

export type ServiceRequestResult = {
  id: string;
  callId: string;
  category: z.infer<typeof serviceCategorySchema>;
  service: z.infer<typeof serviceNameSchema>;
  label: string;
  requestedDate: string;
  requestedTime: string;
  partySize: number;
  guestName: string | null;
  notes: string | null;
  status: "requested" | "confirmed" | "cancelled";
};

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatTime(value: string): string {
  return value.length === 5 ? value : `${value}:00`;
}

function validateServiceRequest(
  parsed: z.infer<typeof serviceRequestInputSchema>,
): { definition: ServiceDefinition; requestedTime: string } {
  const definition = serviceCatalog[parsed.service];
  if (definition.category !== parsed.category) {
    throw new ToolError("SERVICE_CATEGORY_MISMATCH", `${definition.label} is not a ${parsed.category} service.`);
  }

  const requestedTime = parsed.requestedTime ?? definition.defaultTime;
  if (!requestedTime) {
    throw new ToolError("SERVICE_TIME_REQUIRED", `Please provide a time for the ${definition.label}.`);
  }

  if (definition.fixedTime && requestedTime !== definition.fixedTime) {
    throw new ToolError("SERVICE_TIME_UNAVAILABLE", `${definition.label} is available at ${definition.fixedTime} only.`);
  }

  if (definition.openingTime && definition.closingTime) {
    const time = timeToMinutes(requestedTime);
    if (time < timeToMinutes(definition.openingTime) || time >= timeToMinutes(definition.closingTime)) {
      throw new ToolError("SERVICE_TIME_UNAVAILABLE", `${definition.label} is available from ${definition.openingTime} to ${definition.closingTime}.`);
    }
  }

  const weekday = new Date(`${parsed.requestedDate}T00:00:00.000Z`).getUTCDay();
  if (definition.allowedDays && !definition.allowedDays.includes(weekday)) {
    const days = definition.allowedDays.map((day) => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day]).join(" or ");
    throw new ToolError("SERVICE_DAY_UNAVAILABLE", `${definition.label} is available on ${days} only.`);
  }

  const today = new Date().toISOString().slice(0, 10);
  if (parsed.requestedDate < today) {
    throw new ToolError("SERVICE_DATE_IN_PAST", "Service requests must be for today or a future date.");
  }

  return { definition, requestedTime };
}

function mapRow(row: {
  id: string;
  call_id: string;
  category: z.infer<typeof serviceCategorySchema>;
  service: z.infer<typeof serviceNameSchema>;
  requested_date: string;
  requested_time: string;
  party_size: number;
  guest_name: string | null;
  notes: string | null;
  status: "requested" | "confirmed" | "cancelled";
}): ServiceRequestResult {
  return {
    id: row.id,
    callId: row.call_id,
    category: row.category,
    service: row.service,
    label: serviceCatalog[row.service].label,
    requestedDate: row.requested_date,
    requestedTime: formatTime(row.requested_time),
    partySize: row.party_size,
    guestName: row.guest_name,
    notes: row.notes,
    status: row.status,
  };
}

export async function createServiceRequest(
  input: unknown,
  db: DbQueryable = getDbPool(),
): Promise<ServiceRequestResult> {
  const parsed = parseToolInput(serviceRequestInputSchema, input);
  const { definition, requestedTime } = validateServiceRequest(parsed);
  const existing = await db.query<Parameters<typeof mapRow>[0]>(
    `SELECT id::text, call_id::text, category, service, requested_date::text,
            to_char(requested_time, 'HH24:MI') AS requested_time,
            party_size, guest_name, notes, status
       FROM service_requests
      WHERE call_id = $1
        AND service = $2
        AND requested_date = $3::date
        AND requested_time = $4::time
        AND status <> 'cancelled'
      ORDER BY created_at DESC
      LIMIT 1`,
    [parsed.callId, parsed.service, parsed.requestedDate, requestedTime],
  );

  if (existing.rows[0]) return mapRow(existing.rows[0]);

  const created = await db.query<Parameters<typeof mapRow>[0]>(
    `INSERT INTO service_requests
       (call_id, category, service, requested_date, requested_time, party_size, guest_name, notes)
     VALUES ($1, $2, $3, $4::date, $5::time, $6, $7, $8)
     RETURNING id::text, call_id::text, category, service, requested_date::text,
               to_char(requested_time, 'HH24:MI') AS requested_time,
               party_size, guest_name, notes, status`,
    [parsed.callId, parsed.category, parsed.service, parsed.requestedDate, requestedTime, parsed.partySize, parsed.guestName ?? null, parsed.notes ?? null],
  );

  if (!created.rows[0]) {
    throw new ToolError("SERVICE_REQUEST_FAILED", `The ${definition.label} request could not be recorded.`);
  }

  return mapRow(created.rows[0]);
}
