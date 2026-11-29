import { z, ZodError } from "zod";

export type DbQueryResult<T> = {
  rows: T[];
  rowCount: number | null;
};

export interface DbQueryable {
  query<T>(text: string, values?: unknown[]): Promise<DbQueryResult<T>>;
}

export interface DbClient extends DbQueryable {
  release(): void;
}

export interface DbPool extends DbQueryable {
  connect(): Promise<DbClient>;
}

export class ToolError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ToolError";
  }
}

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use dates in YYYY-MM-DD format.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return date.toISOString().slice(0, 10) === value;
  }, "Use a real calendar date.");

export const dateRangeSchema = z
  .object({
    checkIn: isoDate,
    checkOut: isoDate,
  })
  .superRefine((value, context) => {
    if (value.checkOut <= value.checkIn) {
      context.addIssue({
        code: "custom",
        path: ["checkOut"],
        message: "Check-out must be after check-in.",
      });
    }
  });

export function parseToolInput<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
): z.infer<TSchema> {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new ToolError(
        "INVALID_INPUT",
        error.issues.map((issue) => issue.message).join(" "),
        error.issues,
      );
    }

    throw error;
  }
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  const start = Date.parse(`${checkIn}T00:00:00.000Z`);
  const end = Date.parse(`${checkOut}T00:00:00.000Z`);
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

export function amountToCents(value: unknown): number {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount < 0) {
    throw new ToolError("INVALID_PRICE", "The room price is invalid.");
  }

  return Math.round(amount * 100);
}

export function centsToAmount(cents: number): number {
  return cents / 100;
}

export function queryRow<T>(rows: T[], message: string): T {
  const row = rows[0];

  if (!row) {
    throw new ToolError("NOT_FOUND", message);
  }

  return row;
}

export type RoomRow = {
  type: string;
  price_per_night: string | number;
  base_guests?: number;
  capacity: number;
};

export type InventoryRow = {
  date: string;
  units_available: number;
};

export type OccupancyRow = {
  date: string;
  booked_units: number;
};

export type BookingRow = {
  id: string;
  booking_code?: string;
  call_id: string | null;
  guest_name: string;
  phone: string | null;
  email: string | null;
  room_type: string;
  check_in: string;
  check_out: string;
  guests: number;
  total: string | number;
  advance_due?: string | number;
  status: "pending" | "confirmed" | "cancelled";
  created_at: string;
  updated_at: string;
};
