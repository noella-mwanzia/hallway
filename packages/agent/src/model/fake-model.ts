import { z } from 'zod';
import {
  AssistantBlock,
  ModelUsage,
  StopReason,
  type ModelClient,
  type ModelRequest,
  type ModelResponse,
} from './types';

export const ScriptedResponse = z.strictObject({
  content: z.array(AssistantBlock).min(1),
  stop_reason: StopReason.optional(),
  usage: ModelUsage.partial().optional(),
});
export type ScriptedResponse = z.input<typeof ScriptedResponse>;

/** Hand-written fixture file under `fixtures/model/`. Never captured from the live API (Rule 1). */
export const ModelFixture = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1),
  model: z.string().default('claude-opus-5-5'),
  responses: z.array(ScriptedResponse).min(1),
});
export type ModelFixture = z.infer<typeof ModelFixture>;

export interface ScriptContext {
  request: ModelRequest;
  /** 0-based index of this call. */
  turn: number;
  calls: readonly ModelRequest[];
}

export type ScriptFn = (ctx: ScriptContext) => ScriptedResponse | Promise<ScriptedResponse>;
export type Script = readonly ScriptedResponse[] | ScriptFn;

export class FakeModelScriptExhaustedError extends Error {
  constructor(turn: number) {
    super(`FakeModel has no scripted response for turn ${turn}. Add one to the script or fixture.`);
    this.name = 'FakeModelScriptExhaustedError';
  }
}

/** Rough token estimate: 4 characters per token. Deterministic, which is what tests need. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Serialized in render order (tools → system → messages) so an appended turn keeps the prefix. */
function promptText(r: ModelRequest): string {
  return [
    JSON.stringify(r.tools ?? []),
    r.system,
    ...r.messages.map((m) => JSON.stringify(m)),
  ].join('\n');
}

/**
 * Plays scripted responses. Usage is simulated from the request text so cost and caching
 * code paths run offline: the previous request's prompt counts as a cache read when the new
 * prompt starts with it byte for byte (the same prefix rule the real cache uses), so a loop
 * that edits history instead of appending gets zero cache reads here too.
 */
export class FakeModel implements ModelClient {
  readonly kind = 'fake' as const;
  readonly calls: ModelRequest[] = [];
  private lastPrompt: string | undefined;

  constructor(private readonly script: Script = []) {}

  static fromFixture(fixture: unknown): FakeModel {
    return new FakeModel(ModelFixture.parse(fixture).responses);
  }

  async create(request: ModelRequest, options?: { signal?: AbortSignal }): Promise<ModelResponse> {
    options?.signal?.throwIfAborted();
    const turn = this.calls.length;
    // Snapshot the request so later mutation by the caller can't rewrite what was "sent".
    const sent = structuredClone(request);
    this.calls.push(sent);

    const raw =
      typeof this.script === 'function'
        ? await this.script({ request: sent, turn, calls: this.calls })
        : this.script[turn];
    if (!raw) throw new FakeModelScriptExhaustedError(turn);
    const scripted = ScriptedResponse.parse(raw);

    const prompt = promptText(sent);
    const total = estimateTokens(prompt);
    const cached =
      this.lastPrompt !== undefined && prompt.startsWith(this.lastPrompt)
        ? estimateTokens(this.lastPrompt)
        : 0;
    this.lastPrompt = prompt;

    const hasToolUse = scripted.content.some((b) => b.type === 'tool_use');
    const usage = ModelUsage.parse({
      input_tokens: Math.min(total - cached, 50),
      output_tokens: estimateTokens(JSON.stringify(scripted.content)),
      cache_read_input_tokens: cached,
      cache_creation_input_tokens: Math.max(0, total - cached - 50),
      ...scripted.usage,
    });

    return {
      id: `fake_msg_${turn}`,
      model: sent.model,
      content: scripted.content,
      stop_reason: scripted.stop_reason ?? (hasToolUse ? 'tool_use' : 'end_turn'),
      usage,
    };
  }
}
