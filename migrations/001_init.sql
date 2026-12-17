-- Spec 0001 data model. Calendar month keys are YYYY-MM in Asia/Kolkata (AC-14).

CREATE TABLE customer (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name  text,
  phone         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tag_token (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid REFERENCES customer(id),
  is_active    boolean NOT NULL DEFAULT true,
  issued_at    timestamptz NOT NULL DEFAULT now(),
  claimed_at   timestamptz,
  revoked_at   timestamptz
);
-- At most one active, unrevoked token per customer.
CREATE UNIQUE INDEX tag_token_one_active_per_customer
  ON tag_token (customer_id) WHERE is_active AND revoked_at IS NULL;

CREATE TABLE redemption (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id      uuid NOT NULL REFERENCES customer(id),
  code             text,
  code_expires_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  redeemed_at      timestamptz
);
-- At most one pending (unredeemed) reward per customer.
CREATE UNIQUE INDEX redemption_one_pending_per_customer
  ON redemption (customer_id) WHERE redeemed_at IS NULL;

CREATE TABLE stamp (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    uuid NOT NULL REFERENCES customer(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  month_key      text NOT NULL,
  redemption_id  uuid REFERENCES redemption(id),
  -- Idempotency key for the confirmed "add stamp" action (AC-5). Added to the
  -- spec's sketch: the spec requires a retried request_id never double inserts
  -- but names no column to remember it in.
  request_id     uuid UNIQUE
);
CREATE INDEX stamp_customer_month ON stamp (customer_id, month_key) WHERE redemption_id IS NULL;

-- Postgres backed rate limiting (serverless safe).
CREATE TABLE attempt (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key           text NOT NULL UNIQUE,
  window_start  timestamptz NOT NULL DEFAULT now(),
  count         integer NOT NULL DEFAULT 0
);

CREATE TABLE shop_settings (
  id           integer PRIMARY KEY CHECK (id = 1),
  pin_hash     text NOT NULL,
  pin_version  integer NOT NULL DEFAULT 1
);
