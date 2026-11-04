-- Ручная миграция 8: признак оттока клиента (пороги из settings).
--
-- Правило. Клиент без единого (не отменённого) абонемента - не отток (потенциальный клиент).
-- Причины оттока:
--   MEMBERSHIP_EXPIRED - нет действующего (ACTIVE/FROZEN) абонемента, и последний закончился
--                        не позднее чем за churn_days_after_expiry дней до даты расчёта (без продления);
--   NO_VISITS          - с момента последней активности прошло не менее churn_days_no_visit дней;
--                        активность = последнее посещение (ATTENDED) либо начало последнего абонемента
--                        (чтобы только что продливший клиент без визитов не считался ушедшим);
--   BOTH               - выполнены оба условия.
-- Заморозка не считается оттоком: у клиента с активной заморозкой абонемент FROZEN, условие NO_VISITS
-- для него не применяется.

-- Причина оттока на дату или NULL, если клиент не в оттоке.
CREATE OR REPLACE FUNCTION churn_reason(p_client_id integer, p_as_of date)
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_days_no_visit integer := get_setting_int('churn_days_no_visit', 30);
  v_days_expiry   integer := get_setting_int('churn_days_after_expiry', 14);
  v_last_visit    date;
  v_last_start    date;
  v_last_end      date;
  v_has_current   boolean;
  v_has_frozen    boolean;
  v_expired       boolean;
  v_novisit       boolean;
BEGIN
  SELECT MAX(cm."start_date"), MAX(cm."end_date")
  INTO v_last_start, v_last_end
  FROM "client_memberships" cm
  WHERE cm."client_id" = p_client_id AND cm."status" <> 'CANCELLED' AND cm."start_date" <= p_as_of;

  IF v_last_start IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT MAX(v."visited_at")::date INTO v_last_visit
  FROM "visits" v
  WHERE v."client_id" = p_client_id AND v."status" = 'ATTENDED' AND v."visited_at"::date <= p_as_of;

  SELECT
    COALESCE(bool_or(cm."status" IN ('ACTIVE', 'FROZEN') AND cm."end_date" >= p_as_of), false),
    COALESCE(bool_or(cm."status" = 'FROZEN'), false)
  INTO v_has_current, v_has_frozen
  FROM "client_memberships" cm
  WHERE cm."client_id" = p_client_id AND cm."start_date" <= p_as_of;

  v_expired := NOT v_has_current AND v_last_end <= p_as_of - v_days_expiry;
  v_novisit := NOT v_has_frozen AND GREATEST(COALESCE(v_last_visit, v_last_start), v_last_start) <= p_as_of - v_days_no_visit;

  IF v_expired AND v_novisit THEN RETURN 'BOTH'; END IF;
  IF v_expired THEN RETURN 'MEMBERSHIP_EXPIRED'; END IF;
  IF v_novisit THEN RETURN 'NO_VISITS'; END IF;
  RETURN NULL;
END;
$$;

-- (д) Признак оттока клиента на дату.
CREATE OR REPLACE FUNCTION is_churned(p_client_id integer, p_as_of date DEFAULT current_date)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT churn_reason(p_client_id, p_as_of) IS NOT NULL;
$$;

-- (д) Список клиентов в оттоке на дату (только активные пользователи).
CREATE OR REPLACE FUNCTION churn_clients(p_as_of date DEFAULT current_date)
RETURNS TABLE (
  client_id           integer,
  last_visit_at       timestamptz,
  days_since_visit    integer,
  last_membership_end date,
  reason              text
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    c."id",
    lv.last_visit_at,
    CASE WHEN lv.last_visit_at IS NULL THEN NULL ELSE p_as_of - lv.last_visit_at::date END,
    (SELECT MAX(cm."end_date") FROM "client_memberships" cm
      WHERE cm."client_id" = c."id" AND cm."status" <> 'CANCELLED' AND cm."start_date" <= p_as_of),
    r.reason
  FROM "clients" c
  JOIN "users" u ON u."id" = c."user_id" AND u."is_active"
  CROSS JOIN LATERAL (SELECT churn_reason(c."id", p_as_of) AS reason) r
  LEFT JOIN LATERAL (
    SELECT MAX(v."visited_at") AS last_visit_at
    FROM "visits" v
    WHERE v."client_id" = c."id" AND v."status" = 'ATTENDED' AND v."visited_at"::date <= p_as_of
  ) lv ON true
  WHERE r.reason IS NOT NULL
  ORDER BY c."id";
$$;
