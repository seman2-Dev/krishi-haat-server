import type { OrderRecord, PaymentRecord } from './order.repo.js';

/** Buyer view: everything the client needs to render server truth. Never contains gateway data, previousTranIds or operator email. */
export const buyerOrderView = (o: OrderRecord) => ({
  id: o.id, batchId: o.batchId, batchTitle: o.batchTitle, cropName: o.cropName, image: o.image, harvestDate: o.harvestDate, farmName: o.farmName,
  buyerName: o.buyerName, buyerPhone: o.buyerPhone, deliveryAddress: o.deliveryAddress, deliveryDistrict: o.deliveryDistrict,
  quantityKg: o.quantityKg, pricePerKg: o.pricePerKg, deliveryCharge: o.deliveryCharge, totalAmount: o.totalAmount,
  status: o.status, paymentStatus: o.paymentStatus, refundReason: o.refundReason ?? null, tranId: o.tranId, createdAt: o.createdAt,
});

/** Operator view: buyer email is withheld (contract section 7); phone/address are needed for delivery. */
export const operatorOrderView = (o: OrderRecord) => ({
  id: o.id, buyerName: o.buyerName, buyerPhone: o.buyerPhone, deliveryDistrict: o.deliveryDistrict, deliveryAddress: o.deliveryAddress,
  quantityKg: o.quantityKg, totalAmount: o.totalAmount, status: o.status, paymentStatus: o.paymentStatus, createdAt: o.createdAt,
});

export const paymentView = (p: PaymentRecord) => ({
  id: p.id, orderId: p.orderId, batchId: p.batchId, cropName: p.cropName, tranId: p.tranId, amount: p.amount, currency: p.currency,
  cardType: p.cardType, status: p.status, createdAt: p.createdAt,
});
