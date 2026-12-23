import mongoose, { Schema, model, type InferSchemaType, type Model } from 'mongoose';
import { CROP_CATEGORIES } from '../../config/constants.js';

const httpsUrl = { validator: (v: string) => /^https:\/\/\S+$/i.test(v), message: 'image must be an https URL' };

const cropSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    category: { type: String, required: true, enum: CROP_CATEGORIES },
    image: { type: String, required: true, maxlength: 500, validate: httpsUrl },
    season: { type: String, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, default: true },
  },
  { collection: 'crops', timestamps: true },
);

// Unique name, case-insensitive.
cropSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
cropSchema.index({ category: 1, isActive: 1 });

export type CropDoc = InferSchemaType<typeof cropSchema>;
export const Crop: Model<CropDoc> = (mongoose.models.Crop as Model<CropDoc>) ?? model<CropDoc>('Crop', cropSchema);
