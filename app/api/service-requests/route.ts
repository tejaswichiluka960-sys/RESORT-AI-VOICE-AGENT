import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureCall } from "../../../lib/agent/state";
import { getDbPool } from "../../../lib/db/client";
import { createServiceRequest, serviceCategorySchema, serviceNameSchema } from "../../../lib/tools/service-request";
import { ToolError } from "../../../lib/tools/shared";

export const runtime = "nodejs";

const requestBodySchema = z.object({
  callId: z.string().uuid().optional(),
  language: z.enum(["en-IN", "hi-IN", "te-IN"]).default("en-IN"),
  category: serviceCategorySchema,
  service: serviceNameSchema,
  requestedDate: z.string(),
  requestedTime: z.string().optional(),
  partySize: z.number().int().min(1).max(20),
  guestName: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(1000).optional(),
});

export async function POST(request: Request): Promise<Response> {
  try {
    const body = requestBodySchema.parse(await request.json());
    const db = getDbPool();
    const callId = await ensureCall(body.callId, body.language, db);
    const result = await createServiceRequest({ ...body, callId }, db);
    return NextResponse.json({ ok: true, result }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: error.issues.map((issue) => issue.message).join(" ") } }, { status: 400 });
    }
    if (error instanceof ToolError) {
      return NextResponse.json({ ok: false, error: { code: error.code, message: error.message } }, { status: 400 });
    }
    return NextResponse.json({ ok: false, error: { code: "SERVICE_REQUEST_FAILED", message: "The service request could not be submitted." } }, { status: 500 });
  }
}
