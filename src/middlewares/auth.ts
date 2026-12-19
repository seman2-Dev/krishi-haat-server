import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { TokenVerifier } from '../auth/tokenVerifier.js';
import type { AppUser, UserRepo } from '../modules/user/user.repo.js';
import { ApiError } from '../utils/ApiError.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Identity from the VERIFIED token. Never from the body/query. */
    user?: { id: string; email: string };
    /** Fresh database record (role / verification are read from here on every request, never from the token). */
    account?: AppUser;
  }
}

const bearerToken = (req: Request): string | null => {
  const h = req.headers.authorization;
  if (!h) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m?.[1] ?? null;
};

export function createAuthMiddlewares(deps: { verifier: TokenVerifier; users: UserRepo }) {
  /** 401: missing, malformed, expired, tampered or wrong-issuer/audience token. */
  const verifyToken: RequestHandler = async (req, _res, next) => {
    const token = bearerToken(req);
    if (!token) return next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
    try {
      req.user = await deps.verifier.verify(token);
      next();
    } catch {
      next(new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired token'));
    }
  };

  /** Loads the account by token email. A token whose user no longer exists is a 401. */
  const loadAccount = async (req: Request): Promise<AppUser> => {
    if (!req.user) throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
    const account = await deps.users.findByEmail(req.user.email);
    if (!account) throw new ApiError(401, 'UNAUTHORIZED', 'Account not found');
    req.account = account;
    return account;
  };

  const requireRole =
    (role: AppUser['role'], opts: { requireVerified?: boolean } = {}): RequestHandler =>
    async (req: Request, _res: Response, next: NextFunction) => {
      try {
        const account = await loadAccount(req);
        if (account.role !== role) throw new ApiError(403, 'FORBIDDEN', `This action requires the ${role} role`);
        if (opts.requireVerified && !account.isVerified) {
          throw new ApiError(403, 'OPERATOR_NOT_VERIFIED', 'Your operator account is awaiting admin verification');
        }
        next();
      } catch (e) {
        next(e);
      }
    };

  /** Any logged-in, existing account (role not checked). */
  const verifyAccount: RequestHandler = async (req, _res, next) => {
    try {
      await loadAccount(req);
      next();
    } catch (e) {
      next(e);
    }
  };

  return {
    verifyToken,
    verifyAccount,
    verifyUser: requireRole('user'),
    verifyOperator: (opts?: { requireVerified?: boolean }) => requireRole('operator', opts),
    verifyAdmin: requireRole('admin'),
  };
}
export type AuthMiddlewares = ReturnType<typeof createAuthMiddlewares>;
