import type { Request, Response } from 'express';
import { z } from 'zod';
import { isCalendarDate } from '../utils/dates.js';
import { clientMembershipService } from '../services/clientMembershipService.js';
import { freezeService } from '../services/freezeService.js';
import { bookingService } from '../services/bookingService.js';
import { visitService } from '../services/visitService.js';
import { paymentService, type PaymentSort } from '../services/paymentService.js';
import { orderService } from '../services/orderService.js';
import { parse } from '../middleware/validate.js';
import { orderSchema, paginationSchema } from '../utils/pagination.js';
import { forbidden } from '../errors.js';

const posInt = z.coerce.number().int().positive();
const idParam = z.object({ id: posInt });
const clientIdParam = z.object({ clientId: posInt });
const clientAndId = z.object({ clientId: posInt, id: posInt });
const workoutClient = z.object({ workoutId: posInt, clientId: posInt });
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ожидается дата YYYY-MM-DD')
  .refine(isCalendarDate, 'Некорректная дата');
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const msStatus = z.enum(['ACTIVE', 'FROZEN', 'EXPIRED', 'CANCELLED']);

const clientPurchase = z.object({
  membershipId: z.number().int().positive(),
  startDate: dateOnly.optional(),
  payment: z.object({ simulate: z.enum(['success', 'fail']) }),
});
const clientRenew = z.object({
  membershipId: z.number().int().positive().optional(),
  payment: z.object({ simulate: z.enum(['success', 'fail']) }),
});
const method = z.enum(['CASH', 'TRANSFER', 'CARD_DEMO']);
const adminPurchase = z.object({
  membershipId: z.number().int().positive(),
  startDate: dateOnly.optional(),
  method,
  amount: z.number().min(0).max(1_000_000).optional(),
});
const adminRenew = z.object({
  membershipId: z.number().int().positive().optional(),
  method,
  amount: z.number().min(0).max(1_000_000).optional(),
});
const freezeBody = z.object({ days: z.number().int().positive().max(366) });
const bookBody = z.object({
  workoutId: z.number().int().positive(),
  clientId: z.number().int().positive().optional(),
  clientMembershipId: z.number().int().positive().optional(),
});
const bookingsMine = paginationSchema.extend({
  status: z.enum(['BOOKED', 'CANCELLED']).optional(),
  from: instant.optional(),
  to: instant.optional(),
});
const bookingsAdmin = bookingsMine.extend({
  clientId: posInt.optional(),
  workoutId: posInt.optional(),
  sort: z.enum(['createdAt', 'startTime']).default('createdAt'),
  order: orderSchema.default('desc'),
});
const visitBody = z.object({ status: z.enum(['ATTENDED', 'MISSED']) });
const visitsMine = paginationSchema.extend({ from: instant.optional(), to: instant.optional() });
const visitsAdmin = visitsMine.extend({
  clientId: posInt.optional(),
  workoutId: posInt.optional(),
  status: z.enum(['ATTENDED', 'MISSED']).optional(),
});
const paymentsMine = paginationSchema;
const payPendingBody = z.object({ payment: z.object({ simulate: z.enum(['success', 'fail']) }) });
const paymentsAdmin = paginationSchema.extend({
  clientId: posInt.optional(),
  status: z.enum(['PENDING', 'PAID', 'FAILED', 'REFUNDED']).optional(),
  method: z.enum(['CARD_DEMO', 'CASH', 'TRANSFER']).optional(),
  purpose: z.enum(['PURCHASE', 'RENEWAL']).optional(),
  from: instant.optional(),
  to: instant.optional(),
  sort: z.enum(['createdAt', 'amount', 'paidAt']).default('createdAt'),
  order: orderSchema.default('desc'),
});
const manualPayment = z.object({
  clientId: z.number().int().positive(),
  amount: z.number().min(0).max(1_000_000),
  method: z.enum(['CASH', 'TRANSFER']),
  purpose: z.enum(['PURCHASE', 'RENEWAL']).optional(),
  clientMembershipId: z.number().int().positive().nullable().optional(),
  status: z.enum(['PAID', 'PENDING']).optional(),
});

const clientIdOf = (req: Request): number => {
  const id = req.user?.clientId;
  if (!id) throw forbidden('Профиль клиента не найден');
  return id;
};

export const clientOpsController = {
  async myMemberships(req: Request, res: Response) {
    const status = parse(z.object({ status: msStatus.optional() }), req.query).status;
    res.json(await clientMembershipService.list(clientIdOf(req), status));
  },
  async myPurchase(req: Request, res: Response) {
    const b = parse(clientPurchase, req.body);
    res.status(201).json(
      await clientMembershipService.purchase({
        clientId: clientIdOf(req),
        membershipId: b.membershipId,
        startDate: b.startDate,
        pay: { method: 'CARD_DEMO', simulate: b.payment.simulate },
      }),
    );
  },
  async myRenew(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const b = parse(clientRenew, req.body);
    const clientId = clientIdOf(req);
    const current = await clientMembershipService.assertAccess(req.user!, id);
    res.status(201).json(
      await clientMembershipService.purchase({
        clientId,
        membershipId: b.membershipId ?? current.membershipId,
        renewOfId: id,
        pay: { method: 'CARD_DEMO', simulate: b.payment.simulate },
      }),
    );
  },
  async adminListMemberships(req: Request, res: Response) {
    const status = parse(z.object({ status: msStatus.optional() }), req.query).status;
    res.json(await clientMembershipService.list(parse(clientIdParam, req.params).clientId, status));
  },
  async adminPurchase(req: Request, res: Response) {
    const { clientId } = parse(clientIdParam, req.params);
    const b = parse(adminPurchase, req.body);
    res.status(201).json(
      await clientMembershipService.purchase({
        clientId,
        membershipId: b.membershipId,
        startDate: b.startDate,
        pay: { method: b.method, amount: b.amount },
      }),
    );
  },
  async adminRenew(req: Request, res: Response) {
    const { clientId, id } = parse(clientAndId, req.params);
    const b = parse(adminRenew, req.body);
    const current = await clientMembershipService.get(id);
    res.status(201).json(
      await clientMembershipService.purchase({
        clientId,
        membershipId: b.membershipId ?? current.membershipId,
        renewOfId: id,
        pay: { method: b.method, amount: b.amount },
      }),
    );
  },
  async cancelMembership(req: Request, res: Response) {
    res.json(await clientMembershipService.cancel(parse(idParam, req.params).id));
  },

  async listFreezes(req: Request, res: Response) {
    res.json(await freezeService.list(req.user!, parse(idParam, req.params).id));
  },
  async createFreeze(req: Request, res: Response) {
    res
      .status(201)
      .json(
        await freezeService.create(
          req.user!,
          parse(idParam, req.params).id,
          parse(freezeBody, req.body).days,
        ),
      );
  },
  async cancelFreeze(req: Request, res: Response) {
    res.json(await freezeService.cancel(req.user!, parse(idParam, req.params).id));
  },

  async book(req: Request, res: Response) {
    const b = parse(bookBody, req.body);
    res.status(201).json(await bookingService.book({ actor: req.user!, ...b }));
  },
  async myBookings(req: Request, res: Response) {
    res.json(await bookingService.listMine(clientIdOf(req), parse(bookingsMine, req.query)));
  },
  async listBookings(req: Request, res: Response) {
    const { sort, order, ...q } = parse(bookingsAdmin, req.query);
    res.json(await bookingService.list(q, sort, order, true));
  },
  async cancelBooking(req: Request, res: Response) {
    res.json(await bookingService.cancel(req.user!, parse(idParam, req.params).id));
  },

  async markVisit(req: Request, res: Response) {
    const { workoutId, clientId } = parse(workoutClient, req.params);
    res.json(
      await visitService.mark(req.user!, workoutId, clientId, parse(visitBody, req.body).status),
    );
  },
  async unmarkVisit(req: Request, res: Response) {
    const { workoutId, clientId } = parse(workoutClient, req.params);
    await visitService.unmark(req.user!, workoutId, clientId);
    res.status(204).end();
  },
  async myVisits(req: Request, res: Response) {
    res.json(
      await visitService.list({ clientId: clientIdOf(req), ...parse(visitsMine, req.query) }),
    );
  },
  async listVisits(req: Request, res: Response) {
    res.json(await visitService.list(parse(visitsAdmin, req.query)));
  },

  async myPayments(req: Request, res: Response) {
    const q = parse(paymentsMine, req.query);
    res.json(
      await paymentService.list(
        { clientId: clientIdOf(req) },
        'createdAt',
        'desc',
        q.page,
        q.pageSize,
      ),
    );
  },
  async myPayPending(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const b = parse(payPendingBody, req.body);
    res.json(await paymentService.payPending(id, clientIdOf(req), b.payment.simulate));
  },
  async listPayments(req: Request, res: Response) {
    const { page, pageSize, sort, order, ...filter } = parse(paymentsAdmin, req.query);
    res.json(await paymentService.list(filter, sort as PaymentSort, order, page, pageSize));
  },
  async createPayment(req: Request, res: Response) {
    res.status(201).json(await paymentService.createManual(parse(manualPayment, req.body)));
  },
  async refundPayment(req: Request, res: Response) {
    const payment = await paymentService.refund(parse(idParam, req.params).id);
    // The payment may be the last paid one of its order: then the order is refunded too.
    // (A refund through /orders/:id/refund sends its own letter and does not come here.)
    if (payment.orderId) {
      const order = await orderService.get(payment.orderId);
      if (order.status === 'REFUNDED') orderService.notifyRefunded(order.id);
    }
    res.json(payment);
  },
};
