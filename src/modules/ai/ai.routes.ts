import { Router } from 'express';
import { z } from 'zod';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { createLimiter } from '../../middlewares/rateLimit.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { AiService } from './ai.service.js';

const turn = z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(500) }).strict();
const body = (maxMsg: number, maxHist: number) =>
  z.object({ message: z.string().trim().min(1).max(maxMsg), history: z.array(turn).max(maxHist).default([]) }).strict();

const limited = (limit: number) => createLimiter({ windowMs: 60_000, limit, code: 'AI_RATE_LIMITED', message: 'Too many assistant requests, please slow down' });

export function createAiRouter(deps: { mw: AuthMiddlewares; svc: AiService; limits?: { public?: number; buyer?: number } }): Router {
  const r = Router();
  r.post('/public-chat', limited(deps.limits?.public ?? 10), asyncHandler(async (req, res) => {
    const input = body(300, 4).parse(req.body ?? {});
    res.json({ success: true, ...(await deps.svc.chat(input)) });
  }));
  r.post('/chat', deps.mw.verifyToken, deps.mw.verifyUser, limited(deps.limits?.buyer ?? 20), asyncHandler(async (req, res) => {
    const input = body(500, 6).parse(req.body ?? {});
    res.json({ success: true, ...(await deps.svc.chat(input)) });
  }));
  return r;
}
