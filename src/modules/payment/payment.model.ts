import mongoose, { Schema, model, type InferSchemaType, type Model } from 'mongoose';
import { PAYMENT_STATUSES } from '../../config/constants.js';

/** Immutable ledger: documents are inserted once and never edited or deleted by the application. */
const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true },
    tranId: { type: String, required: true },
    /** SSLCommerz validation id (VALID payments only). */
    valId: { type: String },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'BDT', enum: ['BDT'] },
    status: { type: String, required: true, enum: PAYMENT_STATUSES },
    cardType: { type: String },
    buyerEmail: { type: String, required: true, lowercase: true },
    operatorEmail: { type: String, required: true, lowercase: true },
    cropName: { type: String, required: true },
  },
  { collection: 'payments', timestamps: { createdAt: true, updatedAt: false } },
);

// Duplicate-callback guard: a second VALID for the same tranId raises E11000, handled as "already processed".
paymentSchema.index({ tranId: 1, status: 1 }, { unique: true });
paymentSchema.index({ buyerEmail: 1, createdAt: -1 });
paymentSchema.index({ operatorEmail: 1, status: 1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ orderId: 1 });

export type PaymentDoc = InferSchemaType<typeof paymentSchema>;
export const Payment: Model<PaymentDoc> = (mongoose.models.Payment as Model<PaymentDoc>) ?? model<PaymentDoc>('Payment', paymentSchema);
