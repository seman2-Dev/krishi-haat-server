import { User } from './user.model.js';
import type { Role } from '../../config/constants.js';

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

/** Storage port: the Mongoose implementation is used in production; tests may inject another. */
export interface UserRepo {
  findByEmail(email: string): Promise<AppUser | null>;
  updateProfile(email: string, patch: ProfilePatch): Promise<AppUser | null>;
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
};
