import { handleApi } from '@hallway/jobs';
import { hallway } from '@/lib/hallway';

export const dynamic = 'force-dynamic';

/** The public REST API (HW-503), mounted from @hallway/jobs. */
async function handle(req: Request): Promise<Response> {
  const { repo, runner, store } = await hallway();
  return handleApi(req, {
    repo,
    runner,
    store,
    baseUrl: process.env.HALLWAY_WEB_URL ?? new URL(req.url).origin,
    allowLocalTargets: process.env.HALLWAY_ALLOW_LOCAL_TARGETS === '1',
  });
}

export const GET = handle;
export const POST = handle;
