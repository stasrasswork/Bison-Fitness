-- Manual migration 8: client churn flag (thresholds from settings).
--
-- Rule. A client without a single (non-cancelled) membership is not churned (a potential client).
-- Churn reasons:
--   MEMBERSHIP_EXPIRED - no current (ACTIVE/FROZEN) membership, and the last one ended
--                        no later than churn_days_after_expiry days before the calculation date (not renewed);
--   NO_VISITS          - at least churn_days_no_visit days have passed since the last activity;
--                        activity = the last visit (ATTENDED) or the start of the last membership
--                        (so that a client who just renewed without visits is not counted as churned);
--   BOTH               - both conditions are met.
-- A freeze is not considered churn: for a client with an active freeze the membership is FROZEN, and the NO_VISITS
-- condition does not apply to them.

-- Churn reason on a date, or NULL if the client is not churned.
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

-- (d) Client churn flag on a date.
CREATE OR REPLACE FUNCTION is_churned(p_client_id integer, p_as_of date DEFAULT current_date)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT churn_reason(p_client_id, p_as_of) IS NOT NULL;
$$;

-- (d) List of churned clients on a date (active users only).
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
