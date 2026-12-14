// Cloudflare Pages Function: every request under /api/ goes to the SendSure API (server/api.ts).
// Configuration comes from the Pages project's environment variables and secrets (see .env.example).
import { handle } from '../../server/api';
import { makeDeps } from '../../server/deps';
import type { Env } from '../../server/env';

export const onRequest = (ctx: { request: Request; env: Env }): Promise<Response> => handle(ctx.request, makeDeps(ctx.env));
