/** The 64 districts of Bangladesh. Re-declared in the client repo; each side has a test asserting the count and uniqueness. */
export const DISTRICTS = [
  'Bagerhat', 'Bandarban', 'Barguna', 'Barishal', 'Bhola', 'Bogura', 'Brahmanbaria', 'Chandpur',
  'Chapainawabganj', 'Chattogram', 'Chuadanga', "Cox's Bazar", 'Cumilla', 'Dhaka', 'Dinajpur', 'Faridpur',
  'Feni', 'Gaibandha', 'Gazipur', 'Gopalganj', 'Habiganj', 'Jamalpur', 'Jashore', 'Jhalokathi',
  'Jhenaidah', 'Joypurhat', 'Khagrachhari', 'Khulna', 'Kishoreganj', 'Kurigram', 'Kushtia', 'Lakshmipur',
  'Lalmonirhat', 'Madaripur', 'Magura', 'Manikganj', 'Meherpur', 'Moulvibazar', 'Munshiganj', 'Mymensingh',
  'Naogaon', 'Narail', 'Narayanganj', 'Narsingdi', 'Natore', 'Netrokona', 'Nilphamari', 'Noakhali',
  'Pabna', 'Panchagarh', 'Patuakhali', 'Pirojpur', 'Rajbari', 'Rajshahi', 'Rangamati', 'Rangpur',
  'Satkhira', 'Shariatpur', 'Sherpur', 'Sirajganj', 'Sunamganj', 'Sylhet', 'Tangail', 'Thakurgaon',
] as const;

export const ROLES = ['user', 'operator', 'admin'] as const;
export const CROP_CATEGORIES = ['Fruit', 'Vegetable', 'Rice & Grain', 'Fish', 'Honey & Dairy', 'Spice'] as const;
export const BATCH_STATUSES = ['open', 'dispatched', 'delivered', 'cancelled'] as const;
export const ORDER_STATUSES = ['pending', 'confirmed', 'dispatched', 'delivered', 'failed', 'cancelled'] as const;
export const PAYMENT_STATUSES_ORDER = ['unpaid', 'paid', 'refund_pending'] as const;
/** Why a paid order was cancelled and awaits a (manual) refund. INVENTORY_UNAVAILABLE: payment validated but kg could not be reserved; BATCH_CANCELLED: operator cancelled the batch. */
export const REFUND_REASONS = ['INVENTORY_UNAVAILABLE', 'BATCH_CANCELLED'] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];
export const PAYMENT_STATUSES = ['VALID', 'FAILED', 'CANCELLED'] as const;

/** Bangladesh mobile: optional +88/88 prefix, then 01[3-9] and 8 digits. */
export const BD_PHONE_REGEX = /^(\+?88)?01[3-9]\d{8}$/;

export const PAGINATION = { defaultLimit: 9, maxLimit: 50 } as const;
export const TIME_ZONE = 'Asia/Dhaka';

export type Role = (typeof ROLES)[number];
export type CropCategory = (typeof CROP_CATEGORIES)[number];
export type BatchStatus = (typeof BATCH_STATUSES)[number];
export type OrderStatus = (typeof ORDER_STATUSES)[number];
