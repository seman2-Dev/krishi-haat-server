import { Router } from 'express';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { parseId, totalPages } from '../../utils/http.js';
import type { AppUser, UserRepo } from './user.repo.js';
import { adminUserQuerySchema, verifyBodySchema } from './admin.validation.js';

/** Allow-listed fields only: never password hashes, sessions, tokens or BetterAuth internals. */
const listItem = (u: AppUser) => ({
  id: u.id, name: u.name, email: u.email, image: u.image ?? null, role: u.role, district: u.district ?? null,
  farmName: u.farmName ?? null, isVerified: u.isVerified, createdAt: u.createdAt ?? null,
});
const detail = (u: AppUser) => ({ ...listItem(u), phone: u.phone ?? null, address: u.address ?? null });

/** Admin user management (contract section 8): list, details, operator verification. No role changes or edits of other users. */
export function createAdminUserRouter(deps: { mw: AuthMiddlewares; users: UserRepo }): Router {
  const r = Router();
  const admin = [deps.mw.verifyToken, deps.mw.verifyAdmin];

  r.get('/users', ...admin, asyncHandler(async (req, res) => {
    const q = adminUserQuerySchema.parse(req.query);
    const { items, total } = await deps.users.list(q);
    res.json({ success: true, users: items.map(listItem), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  r.get('/users/:id', ...admin, asyncHandler(async (req, res) => {
    let id: string;
    try { id = parseId(req.params.id); } catch { throw new ApiError(404, 'NOT_FOUND', 'User not found'); }
    const user = await deps.users.findById(id);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    res.json({ success: true, user: detail(user) });
  }));

  r.patch('/users/:id/verify', ...admin, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { isVerified } = verifyBodySchema.parse(req.body ?? {});
    const out = await deps.users.setOperatorVerified(id, isVerified);
    if (out.result === 'not_found') throw new ApiError(404, 'NOT_FOUND', 'User not found');
    if (out.result === 'not_operator') throw new ApiError(409, 'NOT_AN_OPERATOR', 'Only operator accounts can be verified or unverified');
    res.json({ success: true, user: detail(out.user) });
  }));
  return r;
}
