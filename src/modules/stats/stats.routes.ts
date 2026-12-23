import { Router } from 'express';
import { z } from 'zod';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { PAGINATION, PAYMENT_STATUSES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { paginationSchema, totalPages } from '../../utils/http.js';
import type { AppUser } from '../user/user.repo.js';
import type { StatsRepo } from './stats.repo.js';

const adminPaymentsQuery = paginationSchema(PAGINATION.defaultLimit, PAGINATION.maxLimit).extend({ status: z.enum(PAYMENT_STATUSES).optional() });

/** Dashboard aggregates: buyer (own), operator (own, verification NOT required: I-2), admin (all). */
export function createStatsRouter(deps: { mw: AuthMiddlewares; stats: StatsRepo }): Router {
  const { mw, stats } = deps;
  const r = Router();
  const me = (req: { account?: unknown }) => req.account as AppUser;

  r.get('/user/stats', mw.verifyToken, mw.verifyUser, asyncHandler(async (req, res) => {
    res.json({ success: true, stats: await stats.buyer(me(req).email) });
  }));

  r.get('/operator/stats', mw.verifyToken, mw.verifyOperator(), asyncHandler(async (req, res) => {
    const u = me(req);
    res.json({ success: true, stats: await stats.operator(u.email), isVerified: u.isVerified });
  }));

  r.get('/admin/stats', mw.verifyToken, mw.verifyAdmin, asyncHandler(async (_req, res) => {
    const { byCategory, ...rest } = await stats.admin();
    res.json({ success: true, stats: rest, chart: { type: 'revenueByCategory', data: byCategory } });
  }));

  r.get('/admin/payments', mw.verifyToken, mw.verifyAdmin, asyncHandler(async (req, res) => {
    const q = adminPaymentsQuery.parse(req.query);
    const { items, total, totalValidRevenue } = await stats.adminPayments({ status: q.status, page: q.page, limit: q.limit });
    res.json({ success: true, payments: items, total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit), totalValidRevenue });
  }));
  return r;
}
