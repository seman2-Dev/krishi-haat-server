import mongoose, { Schema, model, type InferSchemaType, type Model } from 'mongoose';
import { BD_PHONE_REGEX, DISTRICTS, ROLES } from '../../config/constants.js';

/**
 * Maps BetterAuth's user collection (configured as "users" in Phase 2) so the app can query it.
 * strict:false -> BetterAuth-owned fields (emailVerified, etc.) are not stripped or rejected.
 * All writes to auth-owned fields go through BetterAuth; app fields are written by the user service.
 * [verify Phase 2] the exact document shape produced by the BetterAuth MongoDB adapter.
 */
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, immutable: true },
    image: { type: String, maxlength: 500, validate: { validator: (v: string) => !v || /^https:\/\//i.test(v), message: 'image must be an https URL' } },
    role: { type: String, enum: ROLES, default: 'user' },
    phone: { type: String, validate: { validator: (v: string) => !v || BD_PHONE_REGEX.test(v), message: 'Invalid Bangladesh mobile number' } },
    district: { type: String, enum: { values: DISTRICTS as unknown as string[], message: '{VALUE} is not one of the 64 districts' } },
    address: { type: String, maxlength: 300, trim: true },
    farmName: { type: String, minlength: 2, maxlength: 100, trim: true },
    isVerified: { type: Boolean, default: false },
  },
  { collection: 'users', timestamps: true, strict: false },
);

userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ role: 1, isVerified: 1 });

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User: Model<UserDoc> = (mongoose.models.User as Model<UserDoc>) ?? model<UserDoc>('User', userSchema);
