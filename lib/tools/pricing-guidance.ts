import { z } from "zod";
import { getDbPool } from "../db/client";
import { checkAvailability, type CheckAvailabilityResult } from "./booking";
import { calculatePrice, type PriceCalculation } from "./pricing";
import { dateRangeSchema, nightsBetween, parseToolInput, ToolError, type DbQueryable } from "./shared";

const roomTypeSchema = z.string().trim().min(1).max(80);
const guestsSchema = z.coerce.number().int().min(1).max(20);
const optionalGuestCount = z.coerce.number().int().min(0).max(20).optional();

export const pricingGuidanceInputSchema = z.object({
  roomType: roomTypeSchema,
  guests: guestsSchema,
  adults: optionalGuestCount,
  childrenUnder5: optionalGuestCount,
  children5To12: optionalGuestCount,
  searchDays: z.coerce.number().int().min(1).max(14).default(7),
}).and(dateRangeSchema);

export type PricingGuidanceResult = {
  roomType: string;
  requested: {
    checkIn: string;
    checkOut: string;
    nights: number;
    available: boolean;
    total: number | null;
    priceBreakdown?: PriceCalculation;
  };
  explanation: {
    summary: string;
    factors: string[];
  };
  cheaperDates: Array<{
    checkIn: string;
    checkOut: string;
    total: number;
    savings: number | null;
    reason: string;
  }>;
};

function addDays(value: string, offset: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function explainBreakdown(breakdown: PriceCalculation): { summary: string; factors: string[] } {
  const factors = [
    `Room rate for ${breakdown.nights} night${breakdown.nights === 1 ? "" : "s"}: INR ${breakdown.roomSubtotal.toLocaleString("en-IN")}.`,
  ];

  if (breakdown.peakSurcharge > 0) {
    factors.push(`Peak-season surcharge: INR ${breakdown.peakSurcharge.toLocaleString("en-IN")} for ${breakdown.peakNights} peak night${breakdown.peakNights === 1 ? "" : "s"}.`);
  }
  if (breakdown.longStayDiscount > 0) {
    factors.push(`Long-stay discount: minus INR ${breakdown.longStayDiscount.toLocaleString("en-IN")} for 3 or more nights.`);
  }
  if (breakdown.extraPersonCharges > 0) {
    factors.push(`Extra-person charges: INR ${breakdown.extraPersonCharges.toLocaleString("en-IN")}.`);
  }
  factors.push(`GST at 12%: INR ${breakdown.gst.toLocaleString("en-IN")}.`);

  return {
    summary: `The estimated total is INR ${breakdown.total.toLocaleString("en-IN")}, including GST.`,
    factors,
  };
}

function alternativeReason(
  baseline: CheckAvailabilityResult,
  alternative: CheckAvailabilityResult,
): string {
  const baselineBreakdown = baseline.priceBreakdown;
  const alternativeBreakdown = alternative.priceBreakdown;
  if (baselineBreakdown && alternativeBreakdown && alternativeBreakdown.peakNights < baselineBreakdown.peakNights) {
    return "Avoids some peak-season nights.";
  }
  if (baselineBreakdown && alternativeBreakdown && alternativeBreakdown.longStayDiscount > baselineBreakdown.longStayDiscount) {
    return "Qualifies for a larger long-stay discount.";
  }
  return "Lower available total for the same room and guest count.";
}

export function explainPriceCalculation(breakdown: PriceCalculation): { summary: string; factors: string[] } {
  return explainBreakdown(breakdown);
}

export async function getPricingGuidance(
  input: unknown,
  db: DbQueryable = getDbPool(),
): Promise<PricingGuidanceResult> {
  const parsed = parseToolInput(pricingGuidanceInputSchema, input);
  const today = new Date().toISOString().slice(0, 10);
  if (parsed.checkIn < today) {
    throw new ToolError("PRICING_DATE_IN_PAST", "Pricing guidance requires today or a future check-in date.");
  }

  const nights = nightsBetween(parsed.checkIn, parsed.checkOut);
  const availabilityInput = {
    roomType: parsed.roomType,
    checkIn: parsed.checkIn,
    checkOut: parsed.checkOut,
    guests: parsed.guests,
    adults: parsed.adults,
    childrenUnder5: parsed.childrenUnder5,
    children5To12: parsed.children5To12,
  };
  const requested = await checkAvailability(availabilityInput, db);
  const cheaperDates: PricingGuidanceResult["cheaperDates"] = [];

  for (let offset = -parsed.searchDays; offset <= parsed.searchDays; offset += 1) {
    if (offset === 0) continue;
    const checkIn = addDays(parsed.checkIn, offset);
    if (checkIn < today) continue;
    const checkOut = addDays(parsed.checkOut, offset);
    const alternative = await checkAvailability({ ...availabilityInput, checkIn, checkOut }, db);
    if (!alternative.available || alternative.total === null) continue;
    if (requested.total !== null && alternative.total >= requested.total) continue;

    cheaperDates.push({
      checkIn,
      checkOut,
      total: alternative.total,
      savings: requested.total === null ? null : requested.total - alternative.total,
      reason: alternativeReason(requested, alternative),
    });
  }

  cheaperDates.sort((left, right) => left.total - right.total);

  return {
    roomType: parsed.roomType,
    requested: {
      checkIn: parsed.checkIn,
      checkOut: parsed.checkOut,
      nights,
      available: requested.available,
      total: requested.total,
      priceBreakdown: requested.priceBreakdown,
    },
    explanation: requested.priceBreakdown
      ? explainBreakdown(requested.priceBreakdown)
      : { summary: "A complete price is not available for those dates.", factors: [] },
    cheaperDates: cheaperDates.slice(0, 3),
  };
}

export function createPricingPreview(input: {
  pricePerNight: number;
  baseGuests: number;
  capacity: number;
  checkIn: string;
  nights: number;
  guests: number;
  adults?: number;
  childrenUnder5?: number;
  children5To12?: number;
}): { summary: string; factors: string[] } {
  return explainBreakdown(calculatePrice(input));
}
