import type {
  AgentMessage,
  AgentToolDefinition,
  CompletionResponse,
} from "./types";

type CompletionOptions = {
  tools?: AgentToolDefinition[];
  stream?: boolean;
};

const MAX_PROVIDER_RETRIES = 2;
const DEFAULT_MAX_OUTPUT_TOKENS = 900;

function getProviderConfig(): { baseUrl: string; apiKey: string; model: string } {
  const apiKey = process.env.LLM_API_KEY;

  if (!apiKey) {
    throw new Error(
      "LLM_API_KEY is not set. Add the provider key to .env.local before using /api/turn.",
    );
  }

  return {
    apiKey,
    baseUrl: (process.env.LLM_API_BASE_URL ?? "https://api.openai.com/v1").replace(
      /\/$/,
      "",
    ),
    model: process.env.LLM_MODEL ?? "gpt-4o-mini",
  };
}

function completionPayload(
  messages: AgentMessage[],
  options: CompletionOptions,
): Record<string, unknown> {
  const configuredMaxTokens = Number(process.env.LLM_MAX_OUTPUT_TOKENS ?? DEFAULT_MAX_OUTPUT_TOKENS);
  const maxTokens = Number.isInteger(configuredMaxTokens) && configuredMaxTokens >= 256 && configuredMaxTokens <= 4096
    ? configuredMaxTokens
    : DEFAULT_MAX_OUTPUT_TOKENS;

  return {
    model: getProviderConfig().model,
    messages,
    temperature: 0.2,
    max_tokens: maxTokens,
    ...(options.tools?.length ? { tools: options.tools } : {}),
    ...(options.stream ? { stream: true } : { stream: false }),
  };
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function providerRequest(
  messages: AgentMessage[],
  options: CompletionOptions,
): Promise<Response> {
  const config = getProviderConfig();
  for (let attempt = 0; attempt <= MAX_PROVIDER_RETRIES; attempt += 1) {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(completionPayload(messages, options)),
    });

    if (response.ok) return response;

    const body = await response.text();
    if (response.status === 429 && attempt < MAX_PROVIDER_RETRIES) {
      const retryAfterSeconds = Number(response.headers.get("retry-after") ?? "1");
      const retryAfterMs = Number.isFinite(retryAfterSeconds)
        ? Math.min(Math.max(retryAfterSeconds * 1000 + 100, 500), 5000)
        : 1200;
      await wait(retryAfterMs);
      continue;
    }

    throw new Error(`LLM provider returned ${response.status}: ${body.slice(0, 500)}`);
  }

  throw new Error("LLM provider request could not be completed.");
}

export async function requestCompletion(
  messages: AgentMessage[],
  tools: AgentToolDefinition[],
): Promise<CompletionResponse> {
  const response = await providerRequest(messages, { tools });
  return (await response.json()) as CompletionResponse;
}

export async function* streamCompletion(
  messages: AgentMessage[],
): AsyncGenerator<string> {
  const response = await providerRequest(messages, { stream: true });
  const reader = response.body?.getReader();

  if (!reader) {
    throw new Error("LLM provider returned an empty streaming body.");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });

    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() ?? "";

    for (const event of events) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("");

      if (!data || data === "[DONE]") {
        continue;
      }

      const parsed = JSON.parse(data) as {
        choices?: Array<{ delta?: { content?: string | null } }>;
      };
      const content = parsed.choices?.[0]?.delta?.content;

      if (content) {
        yield content;
      }
    }

    if (done) {
      break;
    }
  }
}
