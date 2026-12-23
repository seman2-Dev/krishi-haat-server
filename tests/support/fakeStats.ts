import { money, type AdminPaymentRow, type StatsRepo } from '../../src/modules/stats/stats.repo.js';
import type { FakeStore } from './fakeRepos.js';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const add = (rows: Row[], f: (r: Row) => number) => rows.reduce((s, r) => s + f(r), 0);

/** In-memory mirror of mongooseStatsRepo's documented semantics (NOT MongoDB aggregation; the real pipelines are covered only by the integration tests). */
export function createFakeStatsRepo(store: FakeStore, db: { users: Row[] }): StatsRepo {
  const valid = () => store.payments.filter((p) => p.status === 'VALID');
  return {
    async buyer(email) {
      const mine = store.orders.filter((o) => o.buyerEmail === email.toLowerCase());
      const paid = mine.filter((o) => o.paymentStatus === 'paid');
      return { totalOrders: mine.length, activeOrders: mine.filter((o) => ['confirmed', 'dispatched'].includes(o.status)).length, totalKg: add(paid, (o) => o.quantityKg), totalSpent: money(add(paid, (o) => o.totalAmount)) };
    },
    async operator(email) {
      const e = email.toLowerCase();
      const bs = store.batches.filter((b) => b.operatorEmail === e);
      return {
        totalBatches: bs.length, openBatches: bs.filter((b) => b.status === 'open').length,
        totalKgSold: add(store.orders.filter((o) => o.operatorEmail === e && o.paymentStatus === 'paid'), (o) => o.quantityKg),
        totalRevenue: money(add(valid().filter((p) => p.operatorEmail === e), (p) => p.amount)),
        refundPendingAmount: money(add(store.orders.filter((o) => o.operatorEmail === e && o.paymentStatus === 'refund_pending'), (o) => o.totalAmount)),
      };
    },
    async admin() {
      const n = (role: string) => db.users.filter((u) => (u.role ?? 'user') === role).length;
      const cats = new Map<string, { revenue: number; orders: number }>();
      for (const p of valid()) {
        const cat = store.batches.find((b) => b._id === p.batchId)?.category;
        if (!cat) continue;
        const c = cats.get(cat) ?? { revenue: 0, orders: 0 };
        c.revenue += p.amount; c.orders += 1; cats.set(cat, c);
      }
      return {
        accounts: { total: db.users.length, user: n('user'), operator: n('operator'), admin: n('admin'), operatorsPendingVerification: db.users.filter((u) => u.role === 'operator' && u.isVerified !== true).length },
        totalBatches: store.batches.length, totalRevenue: money(add(valid(), (p) => p.amount)),
        refundPendingAmount: money(add(store.orders.filter((o) => o.paymentStatus === 'refund_pending'), (o) => o.totalAmount)),
        byCategory: [...cats].map(([category, v]) => ({ category, revenue: money(v.revenue), orders: v.orders })).sort((a, b) => b.revenue - a.revenue || a.category.localeCompare(b.category)),
      };
    },
    async adminPayments(q) {
      const rows = store.payments.filter((p) => !q.status || p.status === q.status).sort((a, b) => b.seq - a.seq);
      return {
        items: rows.slice((q.page - 1) * q.limit, q.page * q.limit).map((p) => ({ id: p.id, tranId: p.tranId, buyerEmail: p.buyerEmail, operatorEmail: p.operatorEmail, cropName: p.cropName, amount: p.amount, cardType: p.cardType ?? null, status: p.status, createdAt: p.createdAt }) as AdminPaymentRow),
        total: rows.length, totalValidRevenue: money(add(valid(), (p) => p.amount)),
      };
    },
  };
}
