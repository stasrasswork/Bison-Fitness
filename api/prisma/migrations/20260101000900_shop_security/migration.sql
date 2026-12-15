-- Migration 9: shopping cart, orders, discounts (promo codes), currency rates,
-- password reset tokens, security audit log, outgoing e-mail log, account lockout fields.

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PAID', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('BYN', 'USD', 'EUR', 'RUB');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('SENT', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "failed_login_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "locale" VARCHAR(5) NOT NULL DEFAULT 'ru',
ADD COLUMN     "locked_until" TIMESTAMPTZ(6),
ADD COLUMN     "password_changed_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "order_id" INTEGER;

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "action" VARCHAR(64) NOT NULL,
    "entity" VARCHAR(64),
    "entity_id" INTEGER,
    "ip" VARCHAR(64),
    "details" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_log" (
    "id" SERIAL NOT NULL,
    "to_email" VARCHAR(255) NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "template" VARCHAR(64) NOT NULL,
    "status" "EmailStatus" NOT NULL,
    "message_id" VARCHAR(255),
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discounts" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "description" VARCHAR(255),
    "type" "DiscountType" NOT NULL DEFAULT 'PERCENT',
    "value" DECIMAL(10,2) NOT NULL,
    "min_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "valid_from" DATE,
    "valid_to" DATE,
    "max_uses" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "id" SERIAL NOT NULL,
    "client_id" INTEGER NOT NULL,
    "membership_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "added_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" SERIAL NOT NULL,
    "client_id" INTEGER NOT NULL,
    "status" "OrderStatus" NOT NULL,
    "subtotal" DECIMAL(10,2) NOT NULL,
    "loyalty_discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "promo_discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(10,2) NOT NULL,
    "discount_id" INTEGER,
    "promo_code" VARCHAR(32),
    "currency" "Currency" NOT NULL DEFAULT 'BYN',
    "exchange_rate" DECIMAL(14,6) NOT NULL DEFAULT 1,
    "total_in_currency" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paid_at" TIMESTAMPTZ(6),

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "membership_id" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "currency_rates" (
    "code" "Currency" NOT NULL,
    "rate" DECIMAL(14,6) NOT NULL,
    "source" VARCHAR(32) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currency_rates_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "idx_password_reset_user" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE INDEX "idx_audit_created" ON "audit_log"("created_at");

-- CreateIndex
CREATE INDEX "idx_audit_user_created" ON "audit_log"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_audit_action" ON "audit_log"("action");

-- CreateIndex
CREATE INDEX "idx_email_log_created" ON "email_log"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "discounts_code_key" ON "discounts"("code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_cart_client_membership" ON "cart_items"("client_id", "membership_id");

-- CreateIndex
CREATE INDEX "idx_orders_client_created" ON "orders"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_orders_status_created" ON "orders"("status", "created_at");

-- CreateIndex
CREATE INDEX "idx_order_items_order" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "idx_payments_order" ON "payments"("order_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_discount_id_fkey" FOREIGN KEY ("discount_id") REFERENCES "discounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Business constraints (CHECK) for the new tables.
ALTER TABLE "cart_items" ADD CONSTRAINT "chk_cart_items_quantity" CHECK ("quantity" BETWEEN 1 AND 12);
ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_items_quantity" CHECK ("quantity" BETWEEN 1 AND 12);
ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_items_amounts" CHECK ("unit_price" >= 0 AND "line_total" >= 0);
ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_amounts" CHECK (
  "subtotal" >= 0 AND "loyalty_discount" >= 0 AND "promo_discount" >= 0 AND "total" >= 0
  AND "total" = "subtotal" - "loyalty_discount" - "promo_discount"
  AND "exchange_rate" > 0 AND "total_in_currency" >= 0
);
ALTER TABLE "discounts" ADD CONSTRAINT "chk_discounts_value" CHECK (
  "value" > 0 AND ("type" <> 'PERCENT' OR "value" <= 90) AND "min_amount" >= 0
);
ALTER TABLE "discounts" ADD CONSTRAINT "chk_discounts_period" CHECK (
  "valid_from" IS NULL OR "valid_to" IS NULL OR "valid_from" <= "valid_to"
);
ALTER TABLE "discounts" ADD CONSTRAINT "chk_discounts_uses" CHECK (
  "used_count" >= 0 AND ("max_uses" IS NULL OR ("max_uses" > 0 AND "used_count" <= "max_uses"))
);
ALTER TABLE "discounts" ADD CONSTRAINT "chk_discounts_code" CHECK ("code" ~ '^[A-Z0-9_-]{3,32}$');
ALTER TABLE "currency_rates" ADD CONSTRAINT "chk_currency_rates_rate" CHECK ("rate" > 0);
ALTER TABLE "users" ADD CONSTRAINT "chk_users_locale" CHECK ("locale" IN ('ru', 'en'));
ALTER TABLE "users" ADD CONSTRAINT "chk_users_failed_logins" CHECK ("failed_login_count" >= 0);

-- Thresholds for discounts and account protection (editable on the settings page).
INSERT INTO "settings" ("key", "value", "description") VALUES
  ('loyalty_min_paid',     '500', 'Скидка постоянного клиента: сумма оплат, BYN, начиная с которой она действует'),
  ('loyalty_discount_pct', '5',   'Скидка постоянного клиента, %'),
  ('login_max_failed',     '5',   'Блокировка входа: число неудачных попыток подряд'),
  ('login_lock_minutes',   '15',  'Блокировка входа: длительность, минут'),
  ('reset_token_ttl_min',  '60',  'Срок действия ссылки для сброса пароля, минут')
ON CONFLICT ("key") DO NOTHING;

-- Starting exchange rates (BYN for 1 unit of currency). Updated from the National Bank
-- of the Republic of Belarus API by a background job and by the administrator.
INSERT INTO "currency_rates" ("code", "rate", "source") VALUES
  ('BYN', 1,        'base'),
  ('USD', 2.950000, 'seed'),
  ('EUR', 3.450000, 'seed'),
  ('RUB', 0.036500, 'seed')
ON CONFLICT ("code") DO NOTHING;

-- Order statistics per day (used by analytics and the PDF report).
CREATE OR REPLACE VIEW "v_order_daily" AS
SELECT (o."created_at" AT TIME ZONE 'Europe/Minsk')::date AS day,
       COUNT(*) FILTER (WHERE o."status" IN ('PAID', 'REFUNDED'))::int AS paid_orders,
       COUNT(*) FILTER (WHERE o."status" = 'FAILED')::int AS failed_orders,
       COALESCE(SUM(o."total") FILTER (WHERE o."status" = 'PAID'), 0)::numeric(12,2) AS revenue,
       COALESCE(SUM(o."loyalty_discount" + o."promo_discount") FILTER (WHERE o."status" = 'PAID'), 0)::numeric(12,2) AS discounts
FROM "orders" o
GROUP BY 1;
