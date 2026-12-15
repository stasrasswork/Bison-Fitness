export type Role = 'CLIENT' | 'TRAINER' | 'ADMIN' | 'MANAGER';

export interface User {
  id: number;
  email: string;
  role: Role;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  locale?: 'ru' | 'en';
}

export interface Page<T> {
  items: T[];
  meta: { page: number; pageSize: number; total: number };
}

export interface Room {
  id: number;
  name: string;
  capacity: number;
  isActive: boolean;
}
export interface Service {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}
export interface WorkoutType {
  id: number;
  serviceId: number;
  serviceName: string;
  name: string;
  description: string | null;
  isPersonal: boolean;
}
export interface Trainer {
  id: number;
  userId: number;
  fullName: string;
  email?: string;
  phone?: string | null;
  specialization: string;
  bio: string | null;
  isActive: boolean;
}
export interface Membership {
  id: number;
  name: string;
  description: string | null;
  price: string;
  durationDays: number;
  visitsTotal: number | null;
  isActive: boolean;
  services: { id: number; name: string }[];
}
export type WorkoutStatus = 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
export interface Workout {
  id: number;
  startTime: string;
  endTime: string;
  capacity: number;
  booked: number;
  free: number;
  status: WorkoutStatus;
  type: { id: number; name: string; isPersonal: boolean; serviceId: number };
  room: { id: number; name: string };
  trainer: { id: number; fullName: string; specialization: string };
}
type MembershipStatus = 'ACTIVE' | 'FROZEN' | 'EXPIRED' | 'CANCELLED';
export interface Freeze {
  id: number;
  clientMembershipId: number;
  startDate: string;
  endDate: string;
  days: number;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
}
export interface ClientMembership {
  id: number;
  clientId: number;
  membershipId: number;
  name: string;
  price: string;
  startDate: string;
  endDate: string;
  status: MembershipStatus;
  visitsUsed: number;
  visitsTotal: number | null;
  visitsLeft: number | null;
  activeBookings: number;
  createdAt: string;
  services: { id: number; name: string }[];
  activeFreeze: Freeze | null;
}
export interface Booking {
  id: number;
  clientId: number;
  workoutId: number;
  clientMembershipId: number;
  status: 'BOOKED' | 'CANCELLED';
  createdAt: string;
  cancelledAt: string | null;
  cancellableUntil: string | null;
  workout: Workout;
  clientName?: string;
}
export interface Visit {
  id: number;
  clientId: number;
  workoutId: number;
  bookingId: number | null;
  clientMembershipId: number;
  visitedAt: string;
  status: 'ATTENDED' | 'MISSED';
  workout?: Workout;
}
type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export interface Payment {
  id: number;
  clientId: number;
  clientName?: string;
  clientMembershipId: number | null;
  amount: string;
  method: 'CARD_DEMO' | 'CASH' | 'TRANSFER';
  status: PaymentStatus;
  purpose: 'PURCHASE' | 'RENEWAL';
  createdAt: string;
  paidAt: string | null;
  orderId?: number | null;
}
export interface Setting {
  key: string;
  value: string;
  description: string | null;
}
export interface ClientRow {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  phone: string | null;
  birthDate: string | null;
  registeredAt: string;
  isActive: boolean;
  notes: string | null;
  activeMembership: { id: number; name: string; endDate: string; status: MembershipStatus } | null;
}
interface RosterItem {
  bookingId: number;
  clientId: number;
  clientName: string;
  status: 'BOOKED' | 'CANCELLED';
  visit: { id: number; status: 'ATTENDED' | 'MISSED' } | null;
}
export interface Roster {
  workout: Workout;
  items: RosterItem[];
}

export type Currency = 'BYN' | 'USD' | 'EUR' | 'RUB';
export interface Rate {
  code: Currency;
  rate: number;
  source: string;
  updatedAt: string;
}
export interface Pricing {
  subtotal: string;
  loyaltyPct: number;
  loyaltyDiscount: string;
  promoCode: string | null;
  promoDiscount: string;
  total: string;
  currency: Currency;
  rate: number;
  totalInCurrency: string;
  loyaltyLeft: string | null;
}
export interface CartItem {
  membershipId: number;
  name: string;
  price: string;
  durationDays: number;
  visitsTotal: number | null;
  quantity: number;
  lineTotal: string;
  isActive: boolean;
  addedAt: string;
}
export interface Cart {
  items: CartItem[];
  count: number;
  pricing: Pricing;
}
export type OrderStatus = 'PAID' | 'FAILED' | 'REFUNDED';
export interface Order {
  id: number;
  clientId: number;
  clientName: string;
  clientEmail: string;
  status: OrderStatus;
  subtotal: string;
  loyaltyDiscount: string;
  promoDiscount: string;
  promoCode: string | null;
  total: string;
  currency: Currency;
  exchangeRate: number;
  totalInCurrency: string;
  createdAt: string;
  paidAt: string | null;
  itemsCount: number;
  items: {
    membershipId: number;
    name: string;
    unitPrice: string;
    quantity: number;
    lineTotal: string;
  }[];
  memberships: {
    id: number;
    name: string;
    startDate: string;
    endDate: string;
    status: MembershipStatus;
    paymentId: number;
    paymentStatus: PaymentStatus;
    amount: string;
  }[];
}
export interface OrdersPage extends Page<Order> {
  summary: { total: string; discounts: string };
}
export interface Discount {
  id: number;
  code: string;
  description: string | null;
  type: 'PERCENT' | 'FIXED';
  value: string;
  minAmount: string;
  validFrom: string | null;
  validTo: string | null;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
  createdAt: string;
}
export interface AuditEntry {
  id: number;
  createdAt: string;
  action: string;
  userId: number | null;
  userEmail: string | null;
  userName: string | null;
  userRole: Role | null;
  entity: string | null;
  entityId: number | null;
  ip: string | null;
  details: Record<string, unknown> | null;
}
export interface EmailLogRow {
  id: number;
  toEmail: string;
  subject: string;
  template: string;
  status: 'SENT' | 'FAILED' | 'SKIPPED';
  messageId: string | null;
  error: string | null;
  createdAt: string;
}
