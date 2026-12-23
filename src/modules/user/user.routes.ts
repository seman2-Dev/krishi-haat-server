import { Router } from 'express';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { AppUser, UserRepo } from './user.repo.js';
import { updateProfileSchema } from './user.validation.js';

const publicUser = (u: AppUser) => ({
  id: u.id, name: u.name, email: u.email, image: u.image ?? null, role: u.role, phone: u.phone ?? null,
  district: u.district ?? null, address: u.address ?? null, farmName: u.farmName ?? null, isVerified: u.isVerified, createdAt: u.createdAt ?? null,
  /** F-3: Google sign-ups have no phone/district. Buyers need both to order; operators also need farmName. */
  profileComplete: Boolean(u.phone && u.district && (u.role !== 'operator' || u.farmName)),
  missingProfileFields: [!u.phone && 'phone', !u.district && 'district', u.role === 'operator' && !u.farmName && 'farmName'].filter(Boolean) as string[],
});

export function createUserRouter(deps: { mw: AuthMiddlewares; users: UserRepo }): Router {
  const r = Router();

  r.get('/me', deps.mw.verifyToken, deps.mw.verifyAccount, (req, res) => {
    res.json({ success: true, user: publicUser(req.account as AppUser) });
  });

  r.patch(
    '/me',
    deps.mw.verifyToken,
    deps.mw.verifyAccount,
    asyncHandler(async (req, res) => {
      const account = req.account as AppUser;
      const patch = updateProfileSchema.parse(req.body ?? {});
      if (patch.farmName !== undefined && account.role !== 'operator') {
        throw new ApiError(400, 'VALIDATION_ERROR', 'farmName can only be set for operator accounts');
      }
      const updated = await deps.users.updateProfile(account.email, patch);
      if (!updated) throw new ApiError(401, 'UNAUTHORIZED', 'Account not found');
      res.json({ success: true, user: publicUser(updated) });
    }),
  );
  return r;
}
