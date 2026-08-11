import { z } from 'zod';

/**
 * Hallway's own view of the Messages API. Only `live-model.ts` touches the SDK;
 * everything else (the loop, the judge, the synthesizer, tests) speaks these types.
 */

export const TextBlock = z.strictObject({ type: z.literal('text'), text: z.string() });
export const ToolUseBlock = z.strictObject({
  type: z.literal('tool_use'),
  id: z.string().min(1),
  name: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
});
export const ThinkingBlock = z.strictObject({
  type: z.literal('thinking'),
  thinking: z.string(),
  signature: z.string().optional(),
});
export const AssistantBlock = z.discriminatedUnion('type', [
  TextBlock,
  ToolUseBlock,
  ThinkingBlock,
]);
export type AssistantBlock = z.infer<typeof AssistantBlock>;
export type TextBlock = z.infer<typeof TextBlock>;
export type ToolUseBlock = z.infer<typeof ToolUseBlock>;

export interface ImageBlock {
  type: 'image';
  source: { type: 'base64'; media_type: 'image/png' | 'image/jpeg'; data: string };
}
export interface ToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string | (TextBlock | ImageBlock)[];
  is_error?: boolean;
}
export type UserBlock = TextBlock | ImageBlock | ToolResultBlock;

export type Message =
  | { role: 'user'; content: string | UserBlock[] }
  | { role: 'assistant'; content: AssistantBlock[] };

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  strict?: boolean;
}

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface ModelRequest {
  model: string;
  system: string;
  messages: Message[];
  tools?: ToolDefinition[];
  max_tokens: number;
  effort: Effort;
  /** Advisory token budget for the whole agentic loop (beta task budgets). */
  taskBudgetTokens?: number;
  /** JSON schema for structured output (judge, synthesizer). */
  outputSchema?: Record<string, unknown>;
}

export const StopReason = z.enum([
  'end_turn',
  'max_tokens',
  'stop_sequence',
  'tool_use',
  'pause_turn',
  'refusal',
  'model_context_window_exceeded',
]);
export type StopReason = z.infer<typeof StopReason>;

export const ModelUsage = z.strictObject({
  input_tokens: z.number().int().min(0),
  output_tokens: z.number().int().min(0),
  cache_read_input_tokens: z.number().int().min(0).default(0),
  cache_creation_input_tokens: z.number().int().min(0).default(0),
});
export type ModelUsage = z.infer<typeof ModelUsage>;

export interface ModelResponse {
  id: string;
  model: string;
  content: AssistantBlock[];
  stop_reason: StopReason;
  usage: ModelUsage;
}

export interface ModelClient {
  readonly kind: 'fake' | 'live';
  create(request: ModelRequest, options?: { signal?: AbortSignal }): Promise<ModelResponse>;
}
