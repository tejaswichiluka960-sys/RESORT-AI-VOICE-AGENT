import {
  cancelBooking,
  checkAvailability,
  createBooking,
  getBooking,
} from "../tools/booking";
import { retrieveResortInfo } from "../rag/retrieve";
import { createHandoff } from "../tools/handoff";
import { sendBookingConfirmation } from "../notify/email";
import { recordUpsell } from "../tools/upsell";
import { createServiceRequest } from "../tools/service-request";
import { createGuestRequest } from "../tools/guest-request";
import { getPricingGuidance } from "../tools/pricing-guidance";
import { ToolError } from "../tools/shared";
import type { AgentToolCall, AgentToolDefinition } from "./types";

const date = {
  type: "string",
  pattern: "^\\d{4}-\\d{2}-\\d{2}$",
  description: "Calendar date in YYYY-MM-DD format.",
};

export const AGENT_TOOLS: AgentToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "getPricingGuidance",
      description: "Explain a live room quote and compare nearby available dates for a lower total. Use when the caller asks why the price changed, asks about discounts, or wants cheaper dates. Use returned prices only.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          roomType: { type: "string" },
          checkIn: date,
          checkOut: date,
          guests: { type: "integer", minimum: 1, maximum: 20 },
          adults: { type: "integer", minimum: 1, maximum: 20 },
          childrenUnder5: { type: "integer", minimum: 0, maximum: 20 },
          children5To12: { type: "integer", minimum: 0, maximum: 20 },
          searchDays: { type: "integer", minimum: 1, maximum: 14, description: "Nearby date search window on each side; default 7." },
        },
        required: ["roomType", "checkIn", "checkOut", "guests"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createGuestRequest",
      description: "Record a guest request for housekeeping, transport, or late checkout. Collect the date and request details first. This creates a request for staff confirmation and never guarantees completion or availability.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          requestType: { type: "string", enum: ["housekeeping", "transport", "late_checkout"] },
          requestedDate: date,
          requestedTime: { type: "string", pattern: "^\\d{2}:\\d{2}$", description: "Required for transport. Late checkout defaults to 15:00." },
          guestName: { type: "string" },
          notes: { type: "string", minLength: 1, description: "Housekeeping details, transport destination/pickup details, or late-checkout context." },
        },
        required: ["requestType", "requestedDate", "notes"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createServiceRequest",
      description: "Record a reservation request for the spa, restaurant, or an activity. Use only approved services and never promise availability; the resort team confirms the request.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          category: { type: "string", enum: ["spa", "restaurant", "activity"] },
          service: {
            type: "string",
            enum: ["spa_couple_package", "spa_single_massage", "restaurant_breakfast", "restaurant_lunch", "restaurant_dinner", "guided_nature_walk", "kayaking", "bonfire_evening", "cooking_class"],
          },
          requestedDate: date,
          requestedTime: { type: "string", pattern: "^\\d{2}:\\d{2}$", description: "Required for spa and restaurant requests. Fixed-time activities use their approved time." },
          partySize: { type: "integer", minimum: 1, maximum: 20 },
          guestName: { type: "string" },
          notes: { type: "string" },
        },
        required: ["category", "service", "requestedDate", "partySize"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "recordUpsell",
      description: "Record one relevant post-booking add-on offer and the caller's acceptance or decline. Offer at most one add-on per call and never repeat a declined offer.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          offer: { type: "string", enum: ["candlelight_dinner", "spa_couple_package", "late_checkout", "airport_transfer", "bonfire_evening"] },
          accepted: { type: ["boolean", "null"] },
        },
        required: ["offer", "accepted"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createHandoff",
      description: "Queue a human handoff for complaints, refunds, manager requests, emergencies, large groups, or unresolved questions.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          reason: {
            type: "string",
            enum: ["complaint", "refund_or_dispute", "manager_request", "group_booking", "medical_emergency", "repeated_misunderstanding", "unanswered_question"],
          },
          summary: { type: "string", minLength: 1, maxLength: 2000 },
        },
        required: ["reason", "summary"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "searchResortInfo",
      description: "Search verified resort documents for policies, amenities, timings, and static information.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: { query: { type: "string", minLength: 2 } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "checkAvailability",
      description: "Check live availability and server-side pricing, including GST, seasonal pricing, long-stay discounts, and guest-age charges.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          roomType: { type: "string", description: "Optional preferred room type. Omit to receive all available room options." },
          checkIn: date,
          checkOut: date,
          guests: { type: "integer", minimum: 1, maximum: 20 },
          adults: { type: "integer", minimum: 1, maximum: 20 },
          childrenUnder5: { type: "integer", minimum: 0, maximum: 20 },
          children5To12: { type: "integer", minimum: 0, maximum: 20 },
        },
        required: ["checkIn", "checkOut", "guests"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createBooking",
      description: "Create a confirmed booking using server-side pricing only after explicit caller confirmation of the room, dates, guests, guest breakdown, and total.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          confirmed: { type: "boolean" },
          roomType: { type: "string" },
          checkIn: date,
          checkOut: date,
          guests: { type: "integer", minimum: 1, maximum: 20 },
          adults: { type: "integer", minimum: 1, maximum: 20 },
          childrenUnder5: { type: "integer", minimum: 0, maximum: 20 },
          children5To12: { type: "integer", minimum: 0, maximum: 20 },
          guestName: { type: "string" },
          phone: { type: ["string", "null"] },
          email: { type: ["string", "null"] },
        },
        required: [
          "confirmed",
          "roomType",
          "checkIn",
          "checkOut",
          "guests",
          "guestName",
        ],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getBooking",
      description: "Look up an existing booking by its booking ID.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: { bookingId: { type: "string", format: "uuid" }, phone: { type: "string" } },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancelBooking",
      description: "Cancel a confirmed booking only after explicit caller confirmation.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          bookingId: { type: "string", format: "uuid" },
          confirmed: { type: "boolean" },
        },
        required: ["bookingId", "confirmed"],
      },
    },
  },
];

export async function executeAgentTool(
  toolCall: AgentToolCall,
  callId: string,
): Promise<unknown> {
  let args: unknown;

  try {
    args = JSON.parse(toolCall.function.arguments || "{}");
  } catch {
    return {
      ok: false,
      error: { code: "INVALID_TOOL_ARGUMENTS", message: "Tool arguments were not valid JSON." },
    };
  }

  try {
    switch (toolCall.function.name) {
      case "getPricingGuidance":
        return {
          ok: true,
          result: await getPricingGuidance(args),
        };
      case "createGuestRequest":
        return {
          ok: true,
          result: await createGuestRequest({ ...(args as Record<string, unknown>), callId }),
        };
      case "createServiceRequest":
        return {
          ok: true,
          result: await createServiceRequest({ ...(args as Record<string, unknown>), callId }),
        };
      case "recordUpsell":
        return {
          ok: true,
          result: await recordUpsell({ ...(args as Record<string, unknown>), callId }),
        };
      case "createHandoff":
        return {
          ok: true,
          result: await createHandoff({ ...(args as Record<string, unknown>), callId }),
        };
      case "searchResortInfo":
        return { ok: true, result: await retrieveResortInfo((args as { query: string }).query) };
      case "checkAvailability":
        return { ok: true, result: await checkAvailability(args) };
      case "createBooking":
        {
          const bookingArgs = args as Record<string, unknown>;
          const booking = await createBooking({ ...bookingArgs, callId });
          const email = typeof bookingArgs.email === "string" ? bookingArgs.email : null;
          const guestName = typeof bookingArgs.guestName === "string" ? bookingArgs.guestName : "Guest";
          const emailResult = await sendBookingConfirmation({ ...booking, guestName, email });
          return {
            ok: true,
            result: { ...booking, confirmationEmail: emailResult },
          };
        }
      case "getBooking":
        return { ok: true, result: await getBooking(args) };
      case "cancelBooking":
        return { ok: true, result: await cancelBooking(args) };
      default:
        return {
          ok: false,
          error: {
            code: "UNKNOWN_TOOL",
            message: `Tool ${toolCall.function.name} is not available.`,
          },
        };
    }
  } catch (error) {
    if (error instanceof ToolError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }

    throw error;
  }
}
