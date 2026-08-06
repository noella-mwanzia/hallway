// Rule 1 (CONTRIBUTING.md): this is the ONLY file allowed to import @anthropic-ai/sdk.
// It never constructs unless the owner has set HALLWAY_LIVE=1 and their own key.
import Anthropic from '@anthropic-ai/sdk';
import { assertLiveAllowed, type LiveEnv } from './guard';
import {
  AssistantBlock,
  ModelUsage,
  StopReason,
  type ModelClient,
  type ModelRequest,
  type ModelResponse,
} from './types';

const BETAS = ['server-side-fallback-2026-07-01', 'task-budgets-2026-03-13'];

export class LiveModel implements ModelClient {
  readonly kind = 'live' as const;
  private readonly client: Anthropic;

  private constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  /** Throws `LiveModelRefusedError` unless HALLWAY_LIVE=1 and ANTHROPIC_API_KEY are both set. */
  static fromEnv(env: LiveEnv): LiveModel {
    return new LiveModel(assertLiveAllowed(env));
  }

  async create(request: ModelRequest, options?: { signal?: AbortSignal }): Promise<ModelResponse> {
    const outputConfig: Record<string, unknown> = { effort: request.effort };
    if (request.taskBudgetTokens !== undefined) {
      outputConfig.task_budget = {
        type: 'tokens',
        total: Math.max(20_000, request.taskBudgetTokens),
      };
    }
    if (request.outputSchema) {
      outputConfig.format = { type: 'json_schema', schema: request.outputSchema };
    }
    const params = {
      model: request.model,
      max_tokens: request.max_tokens,
      betas: BETAS,
      fallbacks: 'default',
      // Prompt order for caching: tools → system → add-only history; auto-cache the last block.
      cache_control: { type: 'ephemeral' },
      tools: request.tools,
      tool_choice: request.tools?.length ? { type: 'auto' } : undefined,
      system: request.system,
      messages: request.messages,
      output_config: outputConfig,
    };
    const stream = this.client.beta.messages.stream(
      params as unknown as Parameters<typeof this.client.beta.messages.stream>[0],
      { signal: options?.signal },
    );
    const msg = await stream.finalMessage();
    const content = msg.content
      .map((b) => AssistantBlock.safeParse(b))
      .filter((r) => r.success)
      .map((r) => r.data);
    return {
      id: msg.id,
      model: msg.model,
      content,
      stop_reason: StopReason.parse(msg.stop_reason ?? 'end_turn'),
      usage: ModelUsage.parse({
        input_tokens: msg.usage.input_tokens,
        output_tokens: msg.usage.output_tokens,
        cache_read_input_tokens: msg.usage.cache_read_input_tokens ?? 0,
        cache_creation_input_tokens: msg.usage.cache_creation_input_tokens ?? 0,
      }),
    };
  }
}
