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
    roomType: roomTypeSchema.optional(),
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
  availableRooms?: Array<{
    roomType: string;
    pricePerNight: number;
    total: number;
    advanceDue: number;
    capacity: number;
  }>;
  reason?: "ROOM_NOT_FOUND" | "CAPACITY_EXCEEDED" | "INVENTORY_MISSING" | "SOLD_OUT";
};

export async function checkAvailability(
  input: unknown,
  db: Pick<DbPool, "query"> = getDbPool(),
): Promise<CheckAvailabilityResult> {
  const parsed = parseToolInput(checkAvailabilityInputSchema, input);
  const nights = nightsBetween(parsed.checkIn, parsed.checkOut);
  if (!parsed.roomType) {
    const rooms = await db.query<RoomRow>(
      "SELECT type, price_per_night, base_guests, capacity FROM rooms ORDER BY price_per_night",
    );
    const availableRooms: NonNullable<CheckAvailabilityResult["availableRooms"]> = [];
    for (const room of rooms.rows) {
      const result = await checkAvailability({ ...parsed, roomType: room.type }, db);
      if (result.available && result.total !== null && result.priceBreakdown) {
        availableRooms.push({
          roomType: room.type,
          pricePerNight: result.pricePerNight,
          total: result.total,
          advanceDue: result.priceBreakdown.advanceDue,
          capacity: room.capacity,
        });
      }
    }
    return {
      available: availableRooms.length > 0,
      roomType: "any",
      checkIn: parsed.checkIn,
      checkOut: parsed.checkOut,
      guests: parsed.guests,
      nights,
      pricePerNight: 0,
      total: null,
      unitsAvailable: availableRooms.length,
      availableRooms,
      ...(availableRooms.length ? {} : { reason: "SOLD_OUT" as const }),
    };
  }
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

  const inventoryResult = await db.query<InventoryRow>(
    `SELECT date, units_available
       FROM inventory
      WHERE room_type = $1
        AND date >= $2::date
        AND date < $3::date
      ORDER BY date`,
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

  const unitsAvailable = Math.max(0, Math.min(...inventoryResult.rows.map((row) => row.units_available)));
  const available = inventoryResult.rows.every((row) => row.units_available > 0);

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
  bookingCode: string;
  status: BookingRow["status"];
  roomType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  total: number;
  advanceDue: number;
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

    const soldOut = inventoryResult.rows.some((row) => row.units_available <= 0);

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
    await client.query(
      `UPDATE inventory
          SET units_available = units_available - 1
        WHERE room_type = $1
          AND date >= $2::date
          AND date < $3::date
          AND units_available > 0`,
      [parsed.roomType, parsed.checkIn, parsed.checkOut],
    );
    const bookingResult = await client.query<BookingRow>(
      `INSERT INTO bookings (
         call_id, guest_name, phone, email, room_type,
         check_in, check_out, guests, total, advance_due, status
       )
       VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, $10, 'confirmed')
       RETURNING id, booking_code, status, room_type, check_in, check_out, guests, total, advance_due`,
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
        priceBreakdown.advanceDue,
      ],
    );
    const booking = queryRow(bookingResult.rows, "Booking could not be created.");

    await client.query("COMMIT");

    return {
      bookingId: booking.id,
      bookingCode: booking.booking_code ?? booking.id,
      status: booking.status,
      roomType: booking.room_type,
      checkIn: booking.check_in,
      checkOut: booking.check_out,
      guests: booking.guests,
      total: Number(booking.total),
      advanceDue: Number(booking.advance_due ?? priceBreakdown.advanceDue),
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
  bookingId: z.string().uuid().optional(),
  phone: z.string().trim().min(5).max(40).optional(),
}).refine((value) => value.bookingId || value.phone, "Provide a booking ID or phone number.");

export async function getBooking(
  input: unknown,
  db: Pick<DbPool, "query"> = getDbPool(),
): Promise<BookingRow> {
  const parsed = parseToolInput(getBookingInputSchema, input);
  const result = await db.query<BookingRow>(
    `SELECT id, booking_code, call_id, guest_name, phone, email, room_type,
            check_in, check_out, guests, total, advance_due, status,
            created_at, updated_at
       FROM bookings
      WHERE ($1::uuid IS NOT NULL AND id = $1::uuid)
         OR ($2::text IS NOT NULL AND phone = $2::text)
      ORDER BY created_at DESC
      LIMIT 1`,
    [parsed.bookingId ?? null, parsed.phone ?? null],
  );

  return queryRow(result.rows, "Booking not found for the supplied details.");
}

export const cancelBookingInputSchema = z.object({
  bookingId: z.string().uuid(),
  confirmed: z.boolean(),
});

export type CancelBookingResult = BookingRow & {
  cancellationCharge: number;
  refundEligible: boolean;
};

export async function cancelBooking(
  input: unknown,
  db: DbPool = getDbPool(),
): Promise<CancelBookingResult> {
  const parsed = parseToolInput(cancelBookingInputSchema, input);

  if (!parsed.confirmed) {
    throw new ToolError(
      "CONFIRMATION_REQUIRED",
      "The caller must explicitly confirm the cancellation.",
    );
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<BookingRow>(
      `SELECT id, booking_code, call_id, guest_name, phone, email, room_type,
              check_in, check_out, guests, total, advance_due, status,
              created_at, updated_at
         FROM bookings
        WHERE id = $1 AND status = 'confirmed'
        FOR UPDATE`,
      [parsed.bookingId],
    );
    const booking = queryRow(result.rows, `Confirmed booking not found: ${parsed.bookingId}.`);
    const roomResult = await client.query<RoomRow>(
      "SELECT type, price_per_night, capacity FROM rooms WHERE type = $1",
      [booking.room_type],
    );
    const room = queryRow(roomResult.rows, `Room type not found: ${booking.room_type}.`);
    const checkInMs = Date.parse(`${booking.check_in}T14:00:00.000Z`);
    const hoursUntilCheckIn = (checkInMs - Date.now()) / (60 * 60 * 1000);
    const refundEligible = hoursUntilCheckIn > 48;
    const cancellationCharge = refundEligible ? 0 : Number(room.price_per_night);

    const updated = await client.query<BookingRow>(
      `UPDATE bookings
          SET status = 'cancelled', updated_at = NOW()
        WHERE id = $1
        RETURNING id, booking_code, call_id, guest_name, phone, email, room_type,
                  check_in, check_out, guests, total, advance_due, status,
                  created_at, updated_at`,
      [parsed.bookingId],
    );
    await client.query(
      `UPDATE inventory
          SET units_available = units_available + 1
        WHERE room_type = $1
          AND date >= $2::date
          AND date < $3::date`,
      [booking.room_type, booking.check_in, booking.check_out],
    );
    await client.query("COMMIT");
    return { ...queryRow(updated.rows, "Booking cancellation failed."), cancellationCharge, refundEligible };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
