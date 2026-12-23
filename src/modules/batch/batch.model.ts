import mongoose, { Schema, model, type InferSchemaType, type Model } from 'mongoose';
import { BATCH_STATUSES, CROP_CATEGORIES, DISTRICTS } from '../../config/constants.js';

const positive = (label: string) => ({ validator: (v: number) => v > 0, message: `${label} must be greater than 0` });
const integer = (label: string) => ({ validator: Number.isInteger, message: `${label} must be a whole number` });

const batchSchema = new Schema(
  {
    cropId: { type: Schema.Types.ObjectId, ref: 'Crop', required: true },
    cropName: { type: String, required: true },
    category: { type: String, required: true, enum: CROP_CATEGORIES },
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 20, maxlength: 1500 },
    image: { type: String, required: true, maxlength: 500, validate: { validator: (v: string) => /^https:\/\/\S+$/i.test(v), message: 'image must be an https URL' } },
    district: { type: String, required: true, enum: DISTRICTS },
    /** Stored as 00:00 Asia/Dhaka of the harvest day (see utils/dhakaDate.ts). The "after today" rule is enforced in the service. */
    harvestDate: { type: Date, required: true },
    totalKg: { type: Number, required: true, validate: [positive('totalKg'), integer('totalKg')] },
    /** Changed ONLY by payment finalization (and the guarded edit). */
    availableKg: { type: Number, required: true, min: 0, validate: integer('availableKg') },
    pricePerKg: { type: Number, required: true, validate: positive('pricePerKg') },
    minOrderKg: { type: Number, required: true, validate: [positive('minOrderKg'), integer('minOrderKg')] },
    deliveryCharge: { type: Number, required: true, validate: positive('deliveryCharge') },
    status: { type: String, enum: BATCH_STATUSES, default: 'open' },
    // Copied from the authenticated operator, never from the request body.
    operatorName: { type: String, required: true },
    operatorEmail: { type: String, required: true, lowercase: true },
    farmName: { type: String, required: true },
  },
  { collection: 'batches', timestamps: true },
);

batchSchema.pre('validate', function () {
  if (this.availableKg > this.totalKg) this.invalidate('availableKg', 'availableKg cannot exceed totalKg');
  if (this.minOrderKg > this.totalKg) this.invalidate('minOrderKg', 'minOrderKg cannot exceed totalKg');
});

// Stable pagination: every sort key ends with _id.
batchSchema.index({ status: 1, createdAt: -1, _id: -1 });
batchSchema.index({ status: 1, pricePerKg: 1, _id: 1 });
batchSchema.index({ status: 1, pricePerKg: -1, _id: -1 });
batchSchema.index({ status: 1, harvestDate: 1, _id: 1 });
batchSchema.index({ status: 1, category: 1, district: 1 });
batchSchema.index({ operatorEmail: 1, createdAt: -1 });
batchSchema.index({ cropId: 1 });

export type BatchDoc = InferSchemaType<typeof batchSchema>;
export const Batch: Model<BatchDoc> = (mongoose.models.Batch as Model<BatchDoc>) ?? model<BatchDoc>('Batch', batchSchema);
