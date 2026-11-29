import { z, ZodError } from "zod";
import { getDbPool } from "../../../lib/db/client";
import { AGENT_TOOLS, executeAgentTool } from "../../../lib/agent/tools";
import { requestCompletion, streamCompletion } from "../../../lib/agent/llm";
import { SYSTEM_PROMPT_V1 } from "../../../prompts/system-v1";
import {
  ensureCall,
  loadTurns,
  persistTurn,
  turnsToMessages,
  updateCallState,
} from "../../../lib/agent/state";
import type { AgentMessage, AgentToolCall } from "../../../lib/agent/types";
import { createHandoff, detectHandoffReason, signalsMisunderstanding } from "../../../lib/tools/handoff";

export const runtime = "nodejs";

const turnInputSchema = z.object({
  callId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(4000),
  language: z.enum(["en-IN", "hi-IN", "te-IN"]).default("en-IN"),
});

const MAX_TOOL_ROUNDS = 4;

function sseEvent(type: string, payload: Record<string, unknown>): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
}

export async function POST(request: Request): Promise<Response> {
  let input: z.infer<typeof turnInputSchema>;

  try {
    input = turnInputSchema.parse(await request.json());
  } catch (error) {
    const message =
      error instanceof ZodError
        ? error.issues.map((issue) => issue.message).join(" ")
        : "Request body must be valid JSON.";
    return Response.json({ error: "INVALID_INPUT", message }, { status: 400 });
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const db = getDbPool();
      const requestStarted = performance.now();
      let callId: string | undefined;

      try {
        callId = await ensureCall(input.callId, input.language, db);
        const history = await loadTurns(callId, db);
        await persistTurn(callId, "user", input.message, [], {}, db);

        const previousUserMessages = history.filter((turn) => turn.role === "user");
        const repeatedMisunderstanding = signalsMisunderstanding(input.message) &&
          signalsMisunderstanding(previousUserMessages.at(-1)?.text ?? "");
        const detectedHandoffReason = detectHandoffReason(input.message) ??
          (repeatedMisunderstanding ? "repeated_misunderstanding" : undefined);
        let automaticHandoffNotice = "";
        const lowerMessage = input.message.toLocaleLowerCase();
        await updateCallState(callId, {
          intent: detectedHandoffReason
            ? "handoff"
            : /cancel/.test(lowerMessage)
              ? "cancel"
              : /book|room|stay|reserve/.test(lowerMessage)
                ? "booking"
                : "question",
          ...(detectedHandoffReason ? { handoffReason: detectedHandoffReason, outcome: "handoff" } : {}),
        }, db);
        if (detectedHandoffReason) {
          const handoff = await createHandoff(
            {
              callId,
              reason: detectedHandoffReason,
              summary: input.message,
            },
            db,
          );
          automaticHandoffNotice = `A human handoff is already queued for this call. Handoff reason: ${handoff.reason}. Acknowledge the caller's concern, do not promise an outcome, and offer human assistance.`;
        }

        const messages: AgentMessage[] = [
          { role: "system", content: SYSTEM_PROMPT_V1 },
          {
            role: "system",
            content: `Current call language: ${input.language}. Call ID: ${callId}.`,
          },
          ...(automaticHandoffNotice
            ? [{ role: "system" as const, content: automaticHandoffNotice }]
            : []),
          ...turnsToMessages(history),
          { role: "user", content: input.message },
        ];

        controller.enqueue(sseEvent("meta", { callId }));

        let finalText = "";
        let toolRounds = 0;

        while (toolRounds < MAX_TOOL_ROUNDS) {
          const llmStarted = performance.now();
          const completion = await requestCompletion(messages, AGENT_TOOLS);
          const llmMs = Math.round(performance.now() - llmStarted);
          const assistantMessage = completion.choices?.[0]?.message;
          const toolCalls = assistantMessage?.tool_calls ?? [];
          const assistantText = assistantMessage?.content ?? "";

          if (!toolCalls.length) {
            if (toolRounds > 0) {
              const finalStarted = performance.now();
              finalText = "";
              for await (const delta of streamCompletion(messages)) {
                finalText += delta;
                controller.enqueue(sseEvent("delta", { text: delta }));
              }
              await persistTurn(
                callId,
                "assistant",
                finalText,
                [],
                {
                  llmMs: Math.round(performance.now() - finalStarted),
                  totalMs: Math.round(performance.now() - requestStarted),
                },
                db,
              );
            }

            if (!toolRounds) {
              finalText = assistantText;
              if (!finalText) {
                throw new Error("LLM returned an empty assistant response.");
              }
              controller.enqueue(sseEvent("delta", { text: finalText }));
              await persistTurn(
                callId,
                "assistant",
                finalText,
                [],
                { llmMs, totalMs: Math.round(performance.now() - requestStarted) },
                db,
              );
            }
            break;
          }

          messages.push({
            role: "assistant",
            content: assistantText || null,
            tool_calls: toolCalls,
          });
          await persistTurn(callId, "assistant", assistantText, toolCalls, { llmMs }, db);

          for (const toolCall of toolCalls as AgentToolCall[]) {
            const toolStarted = performance.now();
            const result = await executeAgentTool(toolCall, callId);
            let parsedToolArgs: Record<string, unknown> = {};
            try {
              parsedToolArgs = JSON.parse(toolCall.function.arguments || "{}") as Record<string, unknown>;
            } catch {
              parsedToolArgs = {};
            }
            if (["checkAvailability", "createBooking"].includes(toolCall.function.name)) {
              const children = [
                ...Array.from({ length: Math.max(0, Math.min(20, Number(parsedToolArgs.childrenUnder5 ?? 0) || 0)) }, () => ({ ageGroup: "under5" })),
                ...Array.from({ length: Math.max(0, Math.min(20, Number(parsedToolArgs.children5To12 ?? 0) || 0)) }, () => ({ ageGroup: "5to12" })),
              ];
              await updateCallState(callId, {
                checkIn: typeof parsedToolArgs.checkIn === "string" ? parsedToolArgs.checkIn : undefined,
                checkOut: typeof parsedToolArgs.checkOut === "string" ? parsedToolArgs.checkOut : undefined,
                adults: typeof parsedToolArgs.adults === "number" ? parsedToolArgs.adults : undefined,
                children,
                roomType: typeof parsedToolArgs.roomType === "string" ? parsedToolArgs.roomType : undefined,
                guestName: typeof parsedToolArgs.guestName === "string" ? parsedToolArgs.guestName : undefined,
                phone: typeof parsedToolArgs.phone === "string" ? parsedToolArgs.phone : undefined,
                email: typeof parsedToolArgs.email === "string" ? parsedToolArgs.email : undefined,
                confirmed: parsedToolArgs.confirmed === true ? true : undefined,
              }, db);
            }
            if (toolCall.function.name === "recordUpsell") {
              await updateCallState(callId, { upsellOffered: true }, db);
            }
            if (toolCall.function.name === "createBooking" && result && typeof result === "object" && "result" in result) {
              const toolResult = (result as { result?: { bookingId?: string; total?: number; advanceDue?: number } }).result;
              if (toolResult) controller.enqueue(sseEvent("booking", toolResult));
              await updateCallState(callId, {
                bookingId: toolResult?.bookingId,
                confirmed: true,
                quote: toolResult,
                outcome: "booked",
              }, db);
            }
            const toolMs = Math.round(performance.now() - toolStarted);
            const resultText = JSON.stringify(result);
            messages.push({
              role: "tool",
              tool_call_id: toolCall.id,
              content: resultText,
            });
            await persistTurn(
              callId,
              "tool",
              resultText,
              [{ tool_call_id: toolCall.id, name: toolCall.function.name }],
              { toolMs },
              db,
            );
          }

          toolRounds += 1;
        }

        if (!finalText) {
          throw new Error("The agent exceeded its tool-call limit.");
        }

        controller.enqueue(
          sseEvent("done", {
            callId,
            totalMs: Math.round(performance.now() - requestStarted),
          }),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "Agent turn failed.";
        controller.enqueue(
          sseEvent("error", {
            callId,
            message,
          }),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream; charset=utf-8",
    },
  });
}
