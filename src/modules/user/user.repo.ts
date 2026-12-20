import { User } from './user.model.js';
import type { Role } from '../../config/constants.js';
import { escapeRegex } from '../../utils/http.js';

export interface AppUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: Role;
  phone?: string | null;
  district?: string | null;
  address?: string | null;
  farmName?: string | null;
  isVerified: boolean;
  createdAt?: Date;
}

export type ProfilePatch = Partial<Pick<AppUser, 'name' | 'image' | 'phone' | 'district' | 'address' | 'farmName'>>;

export interface UserListQuery { role?: Role; search?: string; page: number; limit: number }
export type VerifyResult = { result: 'ok'; user: AppUser } | { result: 'not_found' } | { result: 'not_operator' };

/** Pure: the Mongo filter for the admin user list (search text is regex-escaped, never a pattern). */
export function buildUserFilter(q: Pick<UserListQuery, 'role' | 'search'>): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  if (q.role) f.role = q.role;
  if (q.search) {
    const rx = { $regex: escapeRegex(q.search), $options: 'i' };
    f.$or = [{ name: rx }, { email: rx }];
  }
  return f;
}

/** Storage port: the Mongoose implementation is used in production; tests may inject another. */
export interface UserRepo {
  findByEmail(email: string): Promise<AppUser | null>;
  updateProfile(email: string, patch: ProfilePatch): Promise<AppUser | null>;
  /** Admin: newest first, ties broken by _id so pages are stable. */
  list(q: UserListQuery): Promise<{ items: AppUser[]; total: number }>;
  findById(id: string): Promise<AppUser | null>;
  /** Admin: sets isVerified ONLY if the target is an operator (single conditional update, no check-then-act race). */
  setOperatorVerified(id: string, isVerified: boolean): Promise<VerifyResult>;
}

type Raw = Record<string, unknown> & { _id?: { toString(): string } };

export function toAppUser(doc: Raw | null | undefined): AppUser | null {
  if (!doc) return null;
  const role = doc.role === 'operator' || doc.role === 'admin' ? doc.role : 'user';
  return {
    id: String(doc._id ?? doc.id),
    name: String(doc.name ?? ''),
    email: String(doc.email ?? ''),
    image: (doc.image as string | null | undefined) ?? null,
    role,
    phone: (doc.phone as string | null | undefined) ?? null,
    district: (doc.district as string | null | undefined) ?? null,
    address: (doc.address as string | null | undefined) ?? null,
    farmName: (doc.farmName as string | null | undefined) ?? null,
    isVerified: doc.isVerified === true,
    createdAt: doc.createdAt as Date | undefined,
  };
}

export const mongooseUserRepo: UserRepo = {
  async findByEmail(email) {
    return toAppUser((await User.findOne({ email: email.toLowerCase() }).lean()) as Raw | null);
  },
  async updateProfile(email, patch) {
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const doc = await User.findOneAndUpdate({ email: email.toLowerCase() }, { $set: set }, { new: true, runValidators: true }).lean();
    return toAppUser(doc as Raw | null);
  },
  async list(q) {
    const filter = buildUserFilter(q);
    const [docs, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      User.countDocuments(filter),
    ]);
    return { items: docs.map((d) => toAppUser(d as Raw) as AppUser), total };
  },
  async findById(id) {
    return toAppUser((await User.findById(id).lean()) as Raw | null);
  },
  async setOperatorVerified(id, isVerified) {
    const doc = await User.findOneAndUpdate({ _id: id, role: 'operator' }, { $set: { isVerified } }, { new: true }).lean();
    if (doc) return { result: 'ok', user: toAppUser(doc as Raw) as AppUser };
    return (await User.exists({ _id: id })) ? { result: 'not_operator' } : { result: 'not_found' };
  },
};
