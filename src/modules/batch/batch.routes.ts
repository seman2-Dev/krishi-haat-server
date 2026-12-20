import { Router } from 'express';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { parseId, totalPages } from '../../utils/http.js';
import type { AppUser } from '../user/user.repo.js';
import type { BatchService } from './batch.service.js';
import { privateBatchView, publicBatchView } from './batch.view.js';
import { adminBatchQuerySchema, createBatchSchema, operatorBatchQuerySchema, publicBatchQuerySchema, statusBodySchema, updateBatchSchema } from './batch.validation.js';

export function createBatchRouter(deps: { mw: AuthMiddlewares; svc: BatchService }): Router {
  const { mw, svc } = deps;
  const r = Router();
  const account = (req: { account?: AppUser }) => req.account as AppUser;

  // Public: search + filters + sort + pagination, all executed by the database
  r.get('/batches', asyncHandler(async (req, res) => {
    const q = publicBatchQuerySchema.parse(req.query);
    const { items, total } = await svc.listPublic(q);
    const now = svc.now();
    res.json({ success: true, batches: items.map((b) => publicBatchView(b, now)), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  r.get('/batches/:id', asyncHandler(async (req, res) => {
    // Unknown or malformed id -> 404 here (the client shows its Not Found page), per contract
    let id: string;
    try { id = parseId(req.params.id); } catch { return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Batch not found' } }); }
    res.json({ success: true, batch: publicBatchView(await svc.get(id), svc.now()) });
  }));

  // Verified operator: create / update
  r.post('/batches', mw.verifyToken, mw.verifyOperator({ requireVerified: true }), asyncHandler(async (req, res) => {
    const input = createBatchSchema.parse(req.body ?? {});
    const batch = await svc.create(account(req), input);
    res.status(201).json({ success: true, batch: privateBatchView(batch, svc.now()) });
  }));

  r.patch('/batches/:id', mw.verifyToken, mw.verifyOperator({ requireVerified: true }), asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const batch = await svc.update(account(req), id, updateBatchSchema.parse(req.body ?? {}));
    res.json({ success: true, batch: privateBatchView(batch, svc.now()) });
  }));

  // Operator (verified or not, decision I-2): delete / status
  r.delete('/batches/:id', mw.verifyToken, mw.verifyOperator(), asyncHandler(async (req, res) => {
    await svc.remove(account(req), parseId(req.params.id));
    res.json({ success: true });
  }));

  r.patch('/batches/:id/status', mw.verifyToken, mw.verifyOperator(), asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { status } = statusBodySchema.parse(req.body ?? {});
    const out = await svc.changeStatus(account(req), id, status);
    res.json({ success: true, batch: privateBatchView(out.batch, svc.now()), affectedOrders: out.affectedOrders });
  }));

  // Lists scoped by role
  r.get('/operator/batches', mw.verifyToken, mw.verifyOperator(), asyncHandler(async (req, res) => {
    const q = operatorBatchQuerySchema.parse(req.query);
    const { items, total } = await svc.listForOperator(account(req).email, q);
    const now = svc.now();
    res.json({ success: true, batches: items.map((b) => privateBatchView(b, now)), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  r.get('/admin/batches', mw.verifyToken, mw.verifyAdmin, asyncHandler(async (req, res) => {
    const q = adminBatchQuerySchema.parse(req.query);
    const { items, total } = await svc.listForAdmin(q);
    const now = svc.now();
    res.json({ success: true, batches: items.map((b) => privateBatchView(b, now)), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  return r;
}
