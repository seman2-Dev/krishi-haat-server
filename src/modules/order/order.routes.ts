import { Router } from 'express';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { parseId, totalPages } from '../../utils/http.js';
import type { AppUser } from '../user/user.repo.js';
import { batchOrdersQuerySchema, createOrderSchema, myOrdersQuerySchema, myPaymentsQuerySchema } from './order.validation.js';
import { buyerOrderView, operatorOrderView, paymentView } from './order.view.js';
import type { OrderService } from './order.service.js';
import { ApiError } from '../../utils/ApiError.js';

/** Buyers (verifyUser: strict, admin gets 403) and the operator batch-orders view. Paths follow the approved contract section 7. */
export function createOrderRouter(deps: { mw: AuthMiddlewares; svc: OrderService }): Router {
  const { mw, svc } = deps;
  const r = Router();
  const buyer = [mw.verifyToken, mw.verifyUser];
  const me = (req: { account?: unknown }) => req.account as AppUser;

  r.post('/orders', ...buyer, asyncHandler(async (req, res) => {
    const input = createOrderSchema.parse(req.body ?? {});
    const { order, gatewayUrl } = await svc.create(me(req), input);
    res.status(201).json({ success: true, order: buyerOrderView(order), gatewayUrl });
  }));

  r.post('/orders/:id/retry-payment', ...buyer, asyncHandler(async (req, res) => {
    const { order, gatewayUrl } = await svc.retry(me(req), idOr404(req.params.id));
    res.json({ success: true, order: buyerOrderView(order), gatewayUrl });
  }));

  r.get('/orders/my', ...buyer, asyncHandler(async (req, res) => {
    const q = myOrdersQuerySchema.parse(req.query);
    const { items, total } = await svc.listMine(me(req).email, q);
    res.json({ success: true, orders: items.map(buyerOrderView), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  // Static segment before :id so "by-tran" is never read as an id.
  r.get('/orders/by-tran/:tranId', ...buyer, asyncHandler(async (req, res) => {
    const tranId = String(req.params.tranId ?? '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(tranId)) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    res.json({ success: true, order: buyerOrderView(await svc.getOwnByTran(me(req).email, tranId)) });
  }));

  r.get('/orders/:id', ...buyer, asyncHandler(async (req, res) => {
    res.json({ success: true, order: buyerOrderView(await svc.getOwn(me(req).email, idOr404(req.params.id))) });
  }));

  r.get('/payments/my', ...buyer, asyncHandler(async (req, res) => {
    const q = myPaymentsQuerySchema.parse(req.query);
    const { items, total } = await svc.listPaymentsMine(me(req).email, q);
    res.json({ success: true, payments: items.map(paymentView), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  r.get('/batches/:id/orders', mw.verifyToken, mw.verifyOperator(), asyncHandler(async (req, res) => {
    const q = batchOrdersQuerySchema.parse(req.query);
    const out = await svc.listForBatch(me(req).email, parseId(req.params.id), q);
    res.json({
      success: true,
      batch: { id: out.batch.id, title: out.batch.title, status: out.batch.status, totalKg: out.batch.totalKg, availableKg: out.batch.availableKg },
      summary: out.summary, orders: out.items.map(operatorOrderView), total: out.total, page: q.page, limit: q.limit, totalPages: totalPages(out.total, q.limit),
    });
  }));
  return r;
}

/** A malformed id on a private resource is a plain 404 (never a 400 that reveals the format). */
function idOr404(raw: unknown): string {
  try { return parseId(raw); } catch { throw new ApiError(404, 'NOT_FOUND', 'Order not found'); }
}
