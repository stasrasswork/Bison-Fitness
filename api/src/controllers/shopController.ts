import type { Request, Response } from 'express';
import { z } from 'zod';
import { isCalendarDate } from '../utils/dates.js';
import { cartService, MAX_QUANTITY } from '../services/cartService.js';
import { orderService, type OrderSort } from '../services/orderService.js';
import { discountService } from '../services/discountService.js';
import { currencyService, CURRENCIES } from '../services/currencyService.js';
import { clientIp } from '../services/auditService.js';
import { parse } from '../middleware/validate.js';
import { boolParam, orderSchema, paginationSchema } from '../utils/pagination.js';
import { forbidden } from '../errors.js';
import { normalizeLang, type Lang } from '../i18n/server.js';

const posInt = z.coerce.number().int().positive();
const idParam = z.object({ id: posInt });
const membershipParam = z.object({ membershipId: posInt });
const currency = z.enum(CURRENCIES as ['BYN', 'USD', 'EUR', 'RUB']);
const promoCode = z
  .string()
  .trim()
  .max(32)
  .regex(/^[A-Za-z0-9_-]*$/, 'Промокод может содержать только латинские буквы, цифры, «-» и «_»');
const quantity = z.number().int().min(1).max(MAX_QUANTITY);
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ожидается дата YYYY-MM-DD')
  .refine(isCalendarDate, 'Некорректная дата');
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

const cartQuery = z.object({ currency: currency.default('BYN'), promoCode: promoCode.optional() });
const addBody = z.object({
  membershipId: z.number().int().positive(),
  quantity: quantity.default(1),
});
const qtyBody = z.object({ quantity });
const checkoutBody = z.object({
  promoCode: promoCode.nullable().optional(),
  currency: currency.default('BYN'),
  payment: z.object({ simulate: z.enum(['success', 'fail']) }),
});
const orderStatus = z.enum(['PAID', 'FAILED', 'REFUNDED']);
const myOrders = paginationSchema.extend({
  status: orderStatus.optional(),
  sort: z.enum(['createdAt', 'total']).default('createdAt'),
  order: orderSchema.default('desc'),
});
const adminOrders = paginationSchema.extend({
  status: orderStatus.optional(),
  currency: currency.optional(),
  clientId: posInt.optional(),
  search: z.string().trim().max(100).optional(),
  hasPromo: boolParam.optional(),
  from: instant.optional(),
  to: instant.optional(),
  sort: z.enum(['createdAt', 'total', 'paidAt', 'id']).default('createdAt'),
  order: orderSchema.default('desc'),
});
const langQuery = z.object({ lang: z.enum(['ru', 'en']).optional() });

const discountBase = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'Промокод может содержать только латинские буквы, цифры, «-» и «_»'),
  description: z.string().trim().max(255).nullable().optional(),
  type: z.enum(['PERCENT', 'FIXED']),
  value: z.number().positive().max(100_000),
  minAmount: z.number().min(0).max(1_000_000).optional(),
  validFrom: dateOnly.nullable().optional(),
  validTo: dateOnly.nullable().optional(),
  maxUses: z.number().int().positive().max(1_000_000).nullable().optional(),
  isActive: z.boolean().optional(),
});
const discountList = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  isActive: boolParam.optional(),
  sort: z.enum(['id', 'code', 'createdAt', 'usedCount', 'value']).default('createdAt'),
  order: orderSchema.default('desc'),
});
const rateBody = z.object({ rate: z.number().positive().max(100_000) });
const codeParam = z.object({ code: currency });

const clientIdOf = (req: Request): number => {
  const id = req.user?.clientId;
  if (!id) throw forbidden('Профиль клиента не найден');
  return id;
};

function langOf(req: Request): Lang {
  const q = parse(langQuery, req.query).lang;
  return q ?? normalizeLang(req.headers['accept-language']);
}

function sendPdf(res: Response, name: string, pdf: Buffer): void {
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `attachment; filename="${name}.pdf"`);
  res.set('Cache-Control', 'no-store');
  res.send(pdf);
}

export const shopController = {
  // --- cart (client) ---
  async cart(req: Request, res: Response) {
    const q = parse(cartQuery, req.query);
    res.json(await cartService.get(clientIdOf(req), { currency: q.currency }));
  },
  async quote(req: Request, res: Response) {
    const q = parse(cartQuery, req.body);
    res.json(await cartService.get(clientIdOf(req), q));
  },
  async addItem(req: Request, res: Response) {
    const b = parse(addBody, req.body);
    res.status(201).json(await cartService.addItem(clientIdOf(req), b.membershipId, b.quantity));
  },
  async setQuantity(req: Request, res: Response) {
    const { membershipId } = parse(membershipParam, req.params);
    res.json(
      await cartService.setQuantity(
        clientIdOf(req),
        membershipId,
        parse(qtyBody, req.body).quantity,
      ),
    );
  },
  async removeItem(req: Request, res: Response) {
    const { membershipId } = parse(membershipParam, req.params);
    res.json(await cartService.removeItem(clientIdOf(req), membershipId));
  },
  async clearCart(req: Request, res: Response) {
    await cartService.clear(clientIdOf(req));
    res.status(204).end();
  },
  async checkout(req: Request, res: Response) {
    const b = parse(checkoutBody, req.body);
    res
      .status(201)
      .json(
        await cartService.checkout(
          clientIdOf(req),
          { promoCode: b.promoCode, currency: b.currency, simulate: b.payment.simulate },
          clientIp(req),
        ),
      );
  },

  // --- orders ---
  async myOrders(req: Request, res: Response) {
    const q = parse(myOrders, req.query);
    res.json(
      await orderService.list(
        { clientId: clientIdOf(req), status: q.status },
        q.sort as OrderSort,
        q.order,
        q.page,
        q.pageSize,
      ),
    );
  },
  async myOrder(req: Request, res: Response) {
    res.json(await orderService.get(parse(idParam, req.params).id, clientIdOf(req)));
  },
  async myReceipt(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { pdf } = await orderService.receipt(id, langOf(req), clientIdOf(req));
    sendPdf(res, `bison-receipt-${id}`, pdf);
  },
  async listOrders(req: Request, res: Response) {
    const q = parse(adminOrders, req.query);
    res.json(
      await orderService.list(
        {
          clientId: q.clientId,
          status: q.status,
          currency: q.currency,
          search: q.search,
          hasPromo: q.hasPromo,
          from: q.from,
          to: q.to,
        },
        q.sort,
        q.order,
        q.page,
        q.pageSize,
      ),
    );
  },
  async getOrder(req: Request, res: Response) {
    res.json(await orderService.get(parse(idParam, req.params).id));
  },
  async orderReceipt(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { pdf } = await orderService.receipt(id, langOf(req));
    sendPdf(res, `bison-receipt-${id}`, pdf);
  },
  async refundOrder(req: Request, res: Response) {
    res.json(await orderService.refund(parse(idParam, req.params).id, req.user!.id));
  },

  // --- discounts (admin) ---
  async listDiscounts(req: Request, res: Response) {
    res.json(await discountService.list(parse(discountList, req.query)));
  },
  async getDiscount(req: Request, res: Response) {
    res.json(await discountService.get(parse(idParam, req.params).id));
  },
  async createDiscount(req: Request, res: Response) {
    res.status(201).json(await discountService.create(parse(discountBase, req.body), req.user!.id));
  },
  async updateDiscount(req: Request, res: Response) {
    res.json(
      await discountService.update(
        parse(idParam, req.params).id,
        parse(discountBase.partial(), req.body),
        req.user!.id,
      ),
    );
  },
  async deleteDiscount(req: Request, res: Response) {
    await discountService.remove(parse(idParam, req.params).id, req.user!.id);
    res.status(204).end();
  },

  // --- currency ---
  async rates(_req: Request, res: Response) {
    res.json({ base: 'BYN', rates: await currencyService.list() });
  },
  async setRate(req: Request, res: Response) {
    const { code } = parse(codeParam, req.params);
    res.json(await currencyService.setManual(code, parse(rateBody, req.body).rate, req.user!.id));
  },
  async refreshRates(req: Request, res: Response) {
    const result = await currencyService.refreshFromNbrb(req.user!.id);
    res.json({ ...result, rates: await currencyService.list() });
  },
};
