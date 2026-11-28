import { access } from "node:fs/promises";
import { resolve } from "node:path";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  let ragIndexReady = true;

  try {
    await access(resolve(process.cwd(), "lib/rag/embeddings.json"));
  } catch {
    ragIndexReady = false;
  }

  const ready = Boolean(
    process.env.DATABASE_URL &&
      process.env.LLM_API_BASE_URL &&
      process.env.LLM_API_KEY &&
      process.env.LLM_MODEL &&
      ragIndexReady,
  );

  return Response.json(
    {
      status: ready ? "ok" : "needs_configuration",
      service: "resort-ai-voice-agent",
      checks: {
        databaseConfigured: Boolean(process.env.DATABASE_URL),
        llmConfigured: Boolean(
          process.env.LLM_API_BASE_URL &&
            process.env.LLM_API_KEY &&
            process.env.LLM_MODEL,
        ),
        ragIndexReady,
      },
    },
    { status: ready ? 200 : 503 },
  );
}
