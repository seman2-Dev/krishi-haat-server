import { Batch } from '../batch/batch.model.js';
import { Order } from '../order/order.model.js';
import { Payment } from '../payment/payment.model.js';
import { User } from '../user/user.model.js';

export interface BuyerStats { totalOrders: number; activeOrders: number; totalKg: number; totalSpent: number }
export interface OperatorStats { totalBatches: number; openBatches: number; totalKgSold: number; totalRevenue: number; refundPendingAmount: number }
export interface AdminStats {
  accounts: { total: number; user: number; operator: number; admin: number; operatorsPendingVerification: number };
  totalBatches: number; totalRevenue: number; refundPendingAmount: number;
  byCategory: { category: string; revenue: number; orders: number }[];
}
export interface AdminPaymentRow {
  id: string; tranId: string; buyerEmail: string; operatorEmail: string; cropName: string; amount: number;
  cardType: string | null; status: 'VALID' | 'FAILED' | 'CANCELLED'; createdAt: Date;
}

/** Read-only aggregation port. Money is summed from VALID payments (decision I-11 / Q5); refund-pending is reported separately. */
export interface StatsRepo {
  buyer(email: string): Promise<BuyerStats>;
  operator(email: string): Promise<OperatorStats>;
  admin(): Promise<AdminStats>;
  adminPayments(q: { status?: AdminPaymentRow['status']; page: number; limit: number }): Promise<{ items: AdminPaymentRow[]; total: number; totalValidRevenue: number }>;
}

export const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (rows: { _id: unknown; v: number }[]) => rows[0]?.v ?? 0;

export const mongooseStatsRepo: StatsRepo = {
  async buyer(email) {
    const e = email.toLowerCase();
    const [agg] = await Order.aggregate<{ totalOrders: number; activeOrders: number; totalKg: number; totalSpent: number }>([
      { $match: { buyerEmail: e } },
      { $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        activeOrders: { $sum: { $cond: [{ $in: ['$status', ['confirmed', 'dispatched']] }, 1, 0] } },
        totalKg: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$quantityKg', 0] } },
        totalSpent: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$totalAmount', 0] } },
      } },
    ]);
    return { totalOrders: agg?.totalOrders ?? 0, activeOrders: agg?.activeOrders ?? 0, totalKg: agg?.totalKg ?? 0, totalSpent: money(agg?.totalSpent ?? 0) };
  },
  async operator(email) {
    const e = email.toLowerCase();
    const [totalBatches, openBatches, kg, rev, refund] = await Promise.all([
      Batch.countDocuments({ operatorEmail: e }),
      Batch.countDocuments({ operatorEmail: e, status: 'open' }),
      Order.aggregate<{ _id: null; v: number }>([{ $match: { operatorEmail: e, paymentStatus: 'paid' } }, { $group: { _id: null, v: { $sum: '$quantityKg' } } }]),
      Payment.aggregate<{ _id: null; v: number }>([{ $match: { operatorEmail: e, status: 'VALID' } }, { $group: { _id: null, v: { $sum: '$amount' } } }]),
      Order.aggregate<{ _id: null; v: number }>([{ $match: { operatorEmail: e, paymentStatus: 'refund_pending' } }, { $group: { _id: null, v: { $sum: '$totalAmount' } } }]),
    ]);
    return { totalBatches, openBatches, totalKgSold: sum(kg), totalRevenue: money(sum(rev)), refundPendingAmount: money(sum(refund)) };
  },
  async admin() {
    const [roles, pending, totalBatches, rev, refund, cats] = await Promise.all([
      User.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
      User.countDocuments({ role: 'operator', isVerified: { $ne: true } }),
      Batch.countDocuments({}),
      Payment.aggregate<{ _id: null; v: number }>([{ $match: { status: 'VALID' } }, { $group: { _id: null, v: { $sum: '$amount' } } }]),
      Order.aggregate<{ _id: null; v: number }>([{ $match: { paymentStatus: 'refund_pending' } }, { $group: { _id: null, v: { $sum: '$totalAmount' } } }]),
      Payment.aggregate<{ _id: string; revenue: number; orders: number }>([
        { $match: { status: 'VALID' } },
        { $lookup: { from: 'batches', localField: 'batchId', foreignField: '_id', as: 'b' } },
        { $unwind: '$b' },
        { $group: { _id: '$b.category', revenue: { $sum: '$amount' }, orders: { $sum: 1 } } },
        { $sort: { revenue: -1, _id: 1 } },
      ]),
    ]);
    const by = (r: string) => roles.find((x) => x._id === r)?.n ?? 0;
    const accounts = { total: roles.reduce((s, r) => s + r.n, 0), user: by('user'), operator: by('operator'), admin: by('admin'), operatorsPendingVerification: pending };
    return { accounts, totalBatches, totalRevenue: money(sum(rev)), refundPendingAmount: money(sum(refund)), byCategory: cats.map((c) => ({ category: c._id, revenue: money(c.revenue), orders: c.orders })) };
  },
  async adminPayments(q) {
    const filter = q.status ? { status: q.status } : {};
    const [docs, total, rev] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      Payment.countDocuments(filter),
      Payment.aggregate<{ _id: null; v: number }>([{ $match: { status: 'VALID' } }, { $group: { _id: null, v: { $sum: '$amount' } } }]),
    ]);
    return {
      items: docs.map((d) => ({ id: String(d._id), tranId: d.tranId, buyerEmail: d.buyerEmail, operatorEmail: d.operatorEmail, cropName: d.cropName, amount: d.amount, cardType: d.cardType ?? null, status: d.status as AdminPaymentRow['status'], createdAt: (d as unknown as { createdAt: Date }).createdAt })),
      total, totalValidRevenue: money(sum(rev)),
    };
  },
};
