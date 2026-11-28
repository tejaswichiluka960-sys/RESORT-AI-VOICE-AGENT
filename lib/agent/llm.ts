import type {
  AgentMessage,
  AgentToolDefinition,
  CompletionResponse,
} from "./types";

type CompletionOptions = {
  tools?: AgentToolDefinition[];
  stream?: boolean;
};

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
  return {
    model: getProviderConfig().model,
    messages,
    temperature: 0.2,
    ...(options.tools?.length ? { tools: options.tools } : {}),
    ...(options.stream ? { stream: true } : { stream: false }),
  };
}

async function providerRequest(
  messages: AgentMessage[],
  options: CompletionOptions,
): Promise<Response> {
  const config = getProviderConfig();
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(completionPayload(messages, options)),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`LLM provider returned ${response.status}: ${body.slice(0, 500)}`);
  }

  return response;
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
