-- Run only on a dedicated demo database after database.sql and idempotency.sql.
BEGIN;
CREATE TABLE IF NOT EXISTS api.demo_sessions (
  session_id uuid PRIMARY KEY,
  user_id integer UNIQUE NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE INDEX IF NOT EXISTS demo_session_expiry ON api.demo_sessions (expires_at);
CREATE INDEX IF NOT EXISTS demo_orders_history ON public.orders (userid, datetime, id);

-- Readers can share the immutable fixture. Only the first POST needs a private copy.
CREATE OR REPLACE FUNCTION api.demo_user(sid uuid, writing boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid integer;
BEGIN
  IF writing THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(sid::text, 0));
  END IF;
  SELECT user_id INTO uid FROM api.demo_sessions WHERE session_id = sid;
  IF uid IS NULL AND writing THEN
    INSERT INTO public.users DEFAULT VALUES RETURNING id INTO uid;
    INSERT INTO public.orders(userid, instrumentid, side, type, size, price, status, datetime)
      SELECT uid, instrumentid, side, type, size, price, status, datetime
      FROM public.orders WHERE userid = 1 ORDER BY datetime, id;
    INSERT INTO api.demo_sessions(session_id, user_id) VALUES (sid, uid);
  END IF;
  RETURN coalesce(uid, 1);
END
$$;
REVOKE ALL ON FUNCTION api.demo_user(uuid, boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION api.limit_demo_orders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.userid = 1 THEN RAISE EXCEPTION 'Read-only demo fixture'; END IF;
  UPDATE api.demo_sessions SET expires_at = now() + interval '24 hours' WHERE user_id = NEW.userid;
  IF FOUND AND (SELECT count(*) FROM public.orders WHERE userid=NEW.userid) >= 111 THEN
    RAISE EXCEPTION 'Demo order limit' USING ERRCODE='P0100';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION api.limit_demo_orders() FROM PUBLIC;
CREATE OR REPLACE TRIGGER demo_order_limit BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION api.limit_demo_orders();

CREATE OR REPLACE FUNCTION api.expire_demo_sessions() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid integer;
BEGIN
  FOR uid IN SELECT u.id FROM public.users u JOIN api.demo_sessions s ON s.user_id=u.id
    WHERE s.expires_at < now() ORDER BY s.expires_at LIMIT 100 FOR UPDATE OF u SKIP LOCKED
  LOOP
    DELETE FROM api.order_requests WHERE user_id=uid;
    DELETE FROM public.orders WHERE userid=uid;
    DELETE FROM public.users WHERE id=uid;
  END LOOP;
END
$$;
REVOKE ALL ON FUNCTION api.expire_demo_sessions() FROM PUBLIC;
COMMIT;
