import { ToolError, amountToCents, centsToAmount } from "./shared";

const GST_RATE = 0.12;
const PEAK_SURCHARGE_RATE = 0.2;
const LONG_STAY_DISCOUNT_RATE = 0.1;
const EXTRA_ADULT_RATE = 800;
const EXTRA_CHILD_RATE = 400;

export type GuestBreakdown = {
  adults: number;
  childrenUnder5: number;
  children5To12: number;
};

export type PriceCalculation = {
  nights: number;
  peakNights: number;
  roomSubtotal: number;
  peakSurcharge: number;
  longStayDiscount: number;
  extraPersonCharges: number;
  taxableSubtotal: number;
  gst: number;
  total: number;
  advanceDue: number;
  guests: number;
  adults: number;
  childrenUnder5: number;
  children5To12: number;
};

function isPeakNight(date: string): boolean {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return (month === 12 && day >= 20) || (month === 1 && day <= 5);
}

function dateForNight(checkIn: string, offset: number): string {
  const date = new Date(`${checkIn}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function resolveGuestBreakdown(
  guests: number,
  input: Partial<GuestBreakdown> = {},
): GuestBreakdown {
  const childrenUnder5 = input.childrenUnder5 ?? 0;
  const children5To12 = input.children5To12 ?? 0;
  const adults = input.adults ?? guests - childrenUnder5 - children5To12;

  if (adults < 1 || childrenUnder5 < 0 || children5To12 < 0) {
    throw new ToolError("INVALID_GUEST_BREAKDOWN", "Guest counts are invalid.");
  }

  if (adults + childrenUnder5 + children5To12 !== guests) {
    throw new ToolError(
      "INVALID_GUEST_BREAKDOWN",
      "Adults and children counts must add up to the total guests.",
    );
  }

  return { adults, childrenUnder5, children5To12 };
}

export function calculatePrice(input: {
  pricePerNight: number | string;
  baseGuests: number;
  capacity: number;
  checkIn: string;
  nights: number;
  guests: number;
  adults?: number;
  childrenUnder5?: number;
  children5To12?: number;
}): PriceCalculation {
  const breakdown = resolveGuestBreakdown(input.guests, input);

  if (input.guests > input.capacity) {
    throw new ToolError(
      "CAPACITY_EXCEEDED",
      `This room accommodates up to ${input.capacity} guests.`,
    );
  }

  const rateCents = amountToCents(input.pricePerNight);
  const roomSubtotalCents = rateCents * input.nights;
  const peakNights = Array.from({ length: input.nights }, (_, offset) =>
    isPeakNight(dateForNight(input.checkIn, offset)) ? 1 : 0,
  ).reduce<number>((sum, value) => sum + value, 0);
  const peakSurchargeCents = Math.round(
    rateCents * peakNights * PEAK_SURCHARGE_RATE,
  );
  const longStayDiscountCents =
    input.nights >= 3
      ? Math.round(roomSubtotalCents * LONG_STAY_DISCOUNT_RATE)
      : 0;

  const extraGuests = Math.max(0, input.guests - input.baseGuests);
  const freeExtraChildren = Math.min(breakdown.childrenUnder5, extraGuests);
  const paidExtraSlots = extraGuests - freeExtraChildren;
  const extraAdults = Math.min(
    Math.max(0, breakdown.adults - input.baseGuests),
    paidExtraSlots,
  );
  const extraOlderChildren = Math.max(0, paidExtraSlots - extraAdults);
  const extraPerNightCents =
    extraAdults * EXTRA_ADULT_RATE * 100 +
    extraOlderChildren * EXTRA_CHILD_RATE * 100;
  const extraPersonChargesCents = extraPerNightCents * input.nights;
  const taxableSubtotalCents =
    roomSubtotalCents +
    peakSurchargeCents -
    longStayDiscountCents +
    extraPersonChargesCents;
  const gstCents = Math.round(taxableSubtotalCents * GST_RATE);

  return {
    nights: input.nights,
    peakNights,
    roomSubtotal: centsToAmount(roomSubtotalCents),
    peakSurcharge: centsToAmount(peakSurchargeCents),
    longStayDiscount: centsToAmount(longStayDiscountCents),
    extraPersonCharges: centsToAmount(extraPersonChargesCents),
    taxableSubtotal: centsToAmount(taxableSubtotalCents),
    gst: centsToAmount(gstCents),
    total: centsToAmount(taxableSubtotalCents + gstCents),
    advanceDue: Math.round(centsToAmount(taxableSubtotalCents + gstCents) * 0.3),
    guests: input.guests,
    ...breakdown,
  };
}
