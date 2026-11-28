import { getDbPool } from "../db/client";
import { calculatePrice, type PriceCalculation } from "./pricing";
import {
  amountToCents,
  centsToAmount,
  dateRangeSchema,
  nightsBetween,
  parseToolInput,
  queryRow,
  ToolError,
  type BookingRow,
  type DbClient,
  type DbPool,
  type InventoryRow,
  type OccupancyRow,
  type RoomRow,
} from "./shared";
import { z } from "zod";

const roomTypeSchema = z.string().trim().min(1).max(80);
const guestsSchema = z.coerce.number().int().min(1).max(20);
const optionalGuestCount = z.coerce.number().int().min(0).max(20).optional();

const bookingDateRangeSchema = dateRangeSchema.superRefine((value, context) => {
  const today = new Date().toISOString().slice(0, 10);
  const nights = nightsBetween(value.checkIn, value.checkOut);

  if (value.checkIn < today) {
    context.addIssue({
      code: "custom",
      path: ["checkIn"],
      message: "Check-in must be today or later.",
    });
  }

  if (nights > 14) {
    context.addIssue({
      code: "custom",
      path: ["checkOut"],
      message: "The AI can handle stays of up to 14 nights.",
    });
  }
});

const guestBreakdownFields = {
  adults: optionalGuestCount,
  childrenUnder5: optionalGuestCount,
  children5To12: optionalGuestCount,
};

export const checkAvailabilityInputSchema = z
  .object({
    roomType: roomTypeSchema,
    guests: guestsSchema,
    ...guestBreakdownFields,
  })
  .and(bookingDateRangeSchema);

export type CheckAvailabilityInput = z.input<
  typeof checkAvailabilityInputSchema
>;

export type CheckAvailabilityResult = {
  available: boolean;
  roomType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  nights: number;
  pricePerNight: number;
  total: number | null;
  unitsAvailable: number;
  priceBreakdown?: PriceCalculation;
  reason?: "ROOM_NOT_FOUND" | "CAPACITY_EXCEEDED" | "INVENTORY_MISSING" | "SOLD_OUT";
};

export async function checkAvailability(
  input: unknown,
  db: Pick<DbPool, "query"> = getDbPool(),
): Promise<CheckAvailabilityResult> {
  const parsed = parseToolInput(checkAvailabilityInputSchema, input);
  const nights = nightsBetween(parsed.checkIn, parsed.checkOut);
  const roomResult = await db.query<RoomRow>(
    `SELECT type, price_per_night, capacity
            ,base_guests
       FROM rooms
      WHERE type = $1`,
    [parsed.roomType],
  );

  const room = roomResult.rows[0];

  if (!room) {
    return {
      available: false,
      roomType: parsed.roomType,
      checkIn: parsed.checkIn,
      checkOut: parsed.checkOut,
      guests: parsed.guests,
      nights,
      pricePerNight: 0,
      total: null,
      unitsAvailable: 0,
      reason: "ROOM_NOT_FOUND",
    };
  }

  const pricePerNightCents = amountToCents(room.price_per_night);

  if (parsed.guests > room.capacity) {
    return {
      available: false,
      roomType: room.type,
      checkIn: parsed.checkIn,
      checkOut: parsed.checkOut,
      guests: parsed.guests,
      nights,
      pricePerNight: centsToAmount(pricePerNightCents),
      total: null,
      unitsAvailable: 0,
      reason: "CAPACITY_EXCEEDED",
    };
  }

  const priceBreakdown = calculatePrice({
    pricePerNight: room.price_per_night,
    baseGuests: room.base_guests ?? room.capacity,
    capacity: room.capacity,
    checkIn: parsed.checkIn,
    nights,
    guests: parsed.guests,
    adults: parsed.adults,
    childrenUnder5: parsed.childrenUnder5,
    children5To12: parsed.children5To12,
  });

  const inventoryResult = await db.query<InventoryRow & OccupancyRow>(
    `SELECT i.date,
            i.units_available,
            COUNT(b.id)::int AS booked_units
       FROM inventory i
       LEFT JOIN bookings b
         ON b.room_type = i.room_type
        AND b.status = 'confirmed'
        AND b.check_in <= i.date
        AND b.check_out > i.date
      WHERE i.room_type = $1
        AND i.date >= $2::date
        AND i.date < $3::date
      GROUP BY i.date, i.units_available
      ORDER BY i.date`,
    [parsed.roomType, parsed.checkIn, parsed.checkOut],
  );

  if (inventoryResult.rows.length !== nights) {
    return {
      available: false,
      roomType: room.type,
      checkIn: parsed.checkIn,
      checkOut: parsed.checkOut,
      guests: parsed.guests,
      nights,
      pricePerNight: centsToAmount(pricePerNightCents),
      total: null,
      unitsAvailable: 0,
      reason: "INVENTORY_MISSING",
    };
  }

  const unitsAvailable = Math.max(
    0,
    Math.min(
      ...inventoryResult.rows.map(
        (row) => row.units_available - Number(row.booked_units),
      ),
    ),
  );
  const available = inventoryResult.rows.every(
    (row) => row.units_available - Number(row.booked_units) > 0,
  );

  return {
    available,
    roomType: room.type,
    checkIn: parsed.checkIn,
    checkOut: parsed.checkOut,
    guests: parsed.guests,
    nights,
    pricePerNight: centsToAmount(pricePerNightCents),
    total: available
      ? priceBreakdown.total
      : null,
    unitsAvailable,
    priceBreakdown,
    ...(available ? {} : { reason: "SOLD_OUT" as const }),
  };
}

export const createBookingInputSchema = z
  .object({
    confirmed: z.boolean(),
    roomType: roomTypeSchema,
    guests: guestsSchema,
    ...guestBreakdownFields,
    guestName: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(40).optional().nullable(),
    email: z.string().trim().email().max(320).optional().nullable(),
    callId: z.string().uuid().optional().nullable(),
  })
  .and(bookingDateRangeSchema);

export type CreateBookingResult = {
  bookingId: string;
  status: BookingRow["status"];
  roomType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  total: number;
  currency: "INR";
};

export async function createBooking(
  input: unknown,
  db: DbPool = getDbPool(),
): Promise<CreateBookingResult> {
  const parsed = parseToolInput(createBookingInputSchema, input);

  if (!parsed.confirmed) {
    throw new ToolError(
      "CONFIRMATION_REQUIRED",
      "The caller must explicitly confirm the room, dates, guests, and total before booking.",
    );
  }

  const nights = nightsBetween(parsed.checkIn, parsed.checkOut);
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const roomResult = await client.query<RoomRow>(
      `SELECT type, price_per_night, base_guests, capacity
         FROM rooms
        WHERE type = $1`,
      [parsed.roomType],
    );
    const room = queryRow(roomResult.rows, `Room type not found: ${parsed.roomType}.`);

    if (parsed.guests > room.capacity) {
      throw new ToolError(
        "CAPACITY_EXCEEDED",
        `${room.type} accommodates up to ${room.capacity} guests.`,
      );
    }

    const inventoryResult = await client.query<InventoryRow>(
      `SELECT date, units_available
         FROM inventory
        WHERE room_type = $1
          AND date >= $2::date
          AND date < $3::date
        ORDER BY date
        FOR UPDATE`,
      [parsed.roomType, parsed.checkIn, parsed.checkOut],
    );

    if (inventoryResult.rows.length !== nights) {
      throw new ToolError(
        "INVENTORY_MISSING",
        "Inventory is not configured for every requested night.",
      );
    }

    const occupancyResult = await client.query<OccupancyRow>(
      `SELECT i.date, COUNT(b.id)::int AS booked_units
         FROM inventory i
         LEFT JOIN bookings b
           ON b.room_type = i.room_type
          AND b.status = 'confirmed'
          AND b.check_in <= i.date
          AND b.check_out > i.date
        WHERE i.room_type = $1
          AND i.date >= $2::date
          AND i.date < $3::date
        GROUP BY i.date
        ORDER BY i.date`,
      [parsed.roomType, parsed.checkIn, parsed.checkOut],
    );

    const occupancyByDate = new Map(
      occupancyResult.rows.map((row) => [row.date, Number(row.booked_units)]),
    );
    const soldOut = inventoryResult.rows.some(
      (row) =>
        row.units_available - (occupancyByDate.get(row.date) ?? 0) <= 0,
    );

    if (soldOut) {
      throw new ToolError(
        "SOLD_OUT",
        "That room type is no longer available for every requested night.",
      );
    }

    const priceBreakdown = calculatePrice({
      pricePerNight: room.price_per_night,
      baseGuests: room.base_guests ?? room.capacity,
      capacity: room.capacity,
      checkIn: parsed.checkIn,
      nights,
      guests: parsed.guests,
      adults: parsed.adults,
      childrenUnder5: parsed.childrenUnder5,
      children5To12: parsed.children5To12,
    });
    const bookingResult = await client.query<BookingRow>(
      `INSERT INTO bookings (
         call_id, guest_name, phone, email, room_type,
         check_in, check_out, guests, total, status
       )
       VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, 'confirmed')
       RETURNING id, status, room_type, check_in, check_out, guests, total`,
      [
        parsed.callId ?? null,
        parsed.guestName,
        parsed.phone ?? null,
        parsed.email ?? null,
        parsed.roomType,
        parsed.checkIn,
        parsed.checkOut,
        parsed.guests,
        priceBreakdown.total,
      ],
    );
    const booking = queryRow(bookingResult.rows, "Booking could not be created.");

    await client.query("COMMIT");

    return {
      bookingId: booking.id,
      status: booking.status,
      roomType: booking.room_type,
      checkIn: booking.check_in,
      checkOut: booking.check_out,
      guests: booking.guests,
      total: Number(booking.total),
      currency: "INR",
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export const getBookingInputSchema = z.object({
  bookingId: z.string().uuid(),
});

export async function getBooking(
  input: unknown,
  db: Pick<DbPool, "query"> = getDbPool(),
): Promise<BookingRow> {
  const parsed = parseToolInput(getBookingInputSchema, input);
  const result = await db.query<BookingRow>(
    `SELECT id, call_id, guest_name, phone, email, room_type,
            check_in, check_out, guests, total, status,
            created_at, updated_at
       FROM bookings
      WHERE id = $1`,
    [parsed.bookingId],
  );

  return queryRow(result.rows, `Booking not found: ${parsed.bookingId}.`);
}

export const cancelBookingInputSchema = z.object({
  bookingId: z.string().uuid(),
  confirmed: z.boolean(),
});

export async function cancelBooking(
  input: unknown,
  db: Pick<DbPool, "query"> = getDbPool(),
): Promise<BookingRow> {
  const parsed = parseToolInput(cancelBookingInputSchema, input);

  if (!parsed.confirmed) {
    throw new ToolError(
      "CONFIRMATION_REQUIRED",
      "The caller must explicitly confirm the cancellation.",
    );
  }

  const result = await db.query<BookingRow>(
    `UPDATE bookings
        SET status = 'cancelled', updated_at = NOW()
      WHERE id = $1
        AND status = 'confirmed'
      RETURNING id, call_id, guest_name, phone, email, room_type,
                check_in, check_out, guests, total, status,
                created_at, updated_at`,
    [parsed.bookingId],
  );

  return queryRow(
    result.rows,
    `Confirmed booking not found: ${parsed.bookingId}.`,
  );
}
