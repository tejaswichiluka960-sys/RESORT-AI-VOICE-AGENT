export type AgentRole = "system" | "user" | "assistant" | "tool";

export type AgentToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type AgentMessage = {
  role: AgentRole;
  content: string | null;
  tool_calls?: AgentToolCall[];
  tool_call_id?: string;
};

export type AgentToolDefinition = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type CompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: AgentToolCall[];
    };
  }>;
};
