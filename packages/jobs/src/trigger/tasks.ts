import { task } from '@trigger.dev/sdk';
import { InfraError } from '../runner';
import {
  orchestrateRun,
  personaRun,
  synthesizeRun,
  type OrchestratePayload,
  type PersonaRunPayload,
} from '../tasks';
import { workerDeps } from './deps';

/** Persona wall-clock limit (10 min by default) plus room for browser start-up and uploads. */
const PERSONA_MAX_DURATION_S = 15 * 60;

export const personaRunTask = task<'persona.run', PersonaRunPayload, void>({
  id: 'persona.run',
  maxDuration: PERSONA_MAX_DURATION_S,
  queue: { name: 'personas', concurrencyLimit: 5 },
  retry: { maxAttempts: 3, minTimeoutInMs: 2_000, maxTimeoutInMs: 30_000, factor: 2 },
  // Retry only infrastructure failures. A persona that gives up or is blocked is a result.
  catchError: async ({ error }) =>
    error instanceof InfraError ? undefined : { skipRetrying: true },
  run: async (payload: PersonaRunPayload, { ctx }) =>
    personaRun(await workerDeps(), payload, ctx.attempt.number),
});

export const synthesizeTask = task({
  id: 'run.synthesize',
  maxDuration: 5 * 60,
  retry: { maxAttempts: 2 },
  run: async (payload: OrchestratePayload) => synthesizeRun(await workerDeps(), payload),
});

export const orchestrateTask = task({
  id: 'run.orchestrate',
  maxDuration: 60 * 60,
  retry: { maxAttempts: 1 },
  run: async (payload: OrchestratePayload) => {
    const deps = await workerDeps();
    // The same orchestration as the in-process runner, with Trigger.dev doing the fan-out.
    return orchestrateRun(
      deps,
      {
        trigger: async (name: string, p: unknown) => {
          if (name === 'persona.run') {
            const r = await personaRunTask.triggerAndWait(p as PersonaRunPayload);
            if (!r.ok) throw r.error instanceof Error ? r.error : new Error(String(r.error));
            return r.output;
          }
          const r = await synthesizeTask.triggerAndWait(p as OrchestratePayload);
          if (!r.ok) throw r.error instanceof Error ? r.error : new Error(String(r.error));
          return r.output;
        },
      } as never,
      payload,
    );
  },
});
