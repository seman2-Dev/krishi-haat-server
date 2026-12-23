import mongoose, { Schema, model, type InferSchemaType, type Model } from 'mongoose';
import { BD_PHONE_REGEX, DISTRICTS, ORDER_STATUSES, PAYMENT_STATUSES_ORDER, REFUND_REASONS } from '../../config/constants.js';

const orderSchema = new Schema(
  {
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true },
    // Snapshot copied from the batch at order time
    batchTitle: { type: String, required: true },
    cropName: { type: String, required: true },
    image: { type: String, required: true },
    harvestDate: { type: Date, required: true },
    operatorEmail: { type: String, required: true, lowercase: true },
    farmName: { type: String, required: true },
    // From the authenticated user, never the body
    buyerName: { type: String, required: true },
    buyerEmail: { type: String, required: true, lowercase: true },
    // From the order form (validated)
    buyerPhone: { type: String, required: true, validate: { validator: (v: string) => BD_PHONE_REGEX.test(v), message: 'Invalid Bangladesh mobile number' } },
    deliveryAddress: { type: String, required: true, trim: true, minlength: 5, maxlength: 300 },
    deliveryDistrict: { type: String, required: true, enum: DISTRICTS },
    quantityKg: { type: Number, required: true, validate: { validator: (v: number) => Number.isInteger(v) && v > 0, message: 'quantityKg must be a positive whole number' } },
    pricePerKg: { type: Number, required: true, min: 0.01 },
    deliveryCharge: { type: Number, required: true, min: 0.01 },
    /** Server-computed: quantityKg x pricePerKg + deliveryCharge. */
    totalAmount: { type: Number, required: true, min: 0.01 },
    status: { type: String, enum: ORDER_STATUSES, default: 'pending' },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES_ORDER, default: 'unpaid' },
    tranId: { type: String, required: true },
    /** Rotated-out transaction ids after a payment retry (decision I-4). */
    previousTranIds: { type: [String], default: [] },
    /** Why an order is cancelled with refund_pending (decision D-24). No refund is ever executed by this app. */
    refundReason: { type: String, enum: REFUND_REASONS },
  },
  { collection: 'orders', timestamps: true },
);

/** Invariants from DATABASE-SCHEMA §4 (also asserted by tests). */
orderSchema.pre('validate', function () {
  const { status, paymentStatus } = this;
  if (paymentStatus === 'paid' && !['confirmed', 'dispatched', 'delivered'].includes(status as string)) {
    this.invalidate('paymentStatus', 'paid orders must be confirmed, dispatched or delivered');
  }
  if (paymentStatus === 'refund_pending' && status !== 'cancelled') {
    this.invalidate('paymentStatus', 'refund_pending orders must be cancelled');
  }
  if (this.refundReason && paymentStatus !== 'refund_pending') {
    this.invalidate('refundReason', 'refundReason is only allowed on refund_pending orders');
  }
  if (paymentStatus === 'unpaid' && !['pending', 'failed', 'cancelled'].includes(status as string)) {
    this.invalidate('paymentStatus', 'unpaid orders must be pending, failed or cancelled');
  }
});

orderSchema.index({ tranId: 1 }, { unique: true });
orderSchema.index({ previousTranIds: 1 });
orderSchema.index({ buyerEmail: 1, createdAt: -1 });
orderSchema.index({ batchId: 1, status: 1 });
orderSchema.index({ operatorEmail: 1, createdAt: -1 });

export type OrderDoc = InferSchemaType<typeof orderSchema>;
export const Order: Model<OrderDoc> = (mongoose.models.Order as Model<OrderDoc>) ?? model<OrderDoc>('Order', orderSchema);
