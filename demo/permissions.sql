-- For a dedicated hosted demo only. Provision cocos_demo_app as an unprivileged
-- login separately. The browser never gets PostgreSQL or Supabase credentials.
REVOKE ALL ON public.users, public.instruments, public.orders, public.marketdata,
  api.order_requests, api.demo_sessions FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public, api TO cocos_demo_app;
GRANT SELECT (id), UPDATE (id) ON public.users TO cocos_demo_app;
GRANT SELECT ON public.instruments, public.marketdata TO cocos_demo_app;
GRANT SELECT, INSERT ON public.orders, api.order_requests TO cocos_demo_app;
GRANT USAGE ON SEQUENCE public.orders_id_seq TO cocos_demo_app;
GRANT EXECUTE ON FUNCTION api.demo_user(uuid,boolean), api.expire_demo_sessions() TO cocos_demo_app;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketdata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.demo_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY demo_account_lookup ON public.users FOR SELECT TO cocos_demo_app USING (true);
CREATE POLICY demo_account_lock ON public.users FOR UPDATE TO cocos_demo_app USING (id > 4) WITH CHECK (false);
CREATE POLICY demo_instruments ON public.instruments FOR SELECT TO cocos_demo_app USING (true);
CREATE POLICY demo_prices ON public.marketdata FOR SELECT TO cocos_demo_app USING (true);
CREATE POLICY demo_history ON public.orders FOR SELECT TO cocos_demo_app USING (true);
CREATE POLICY demo_orders ON public.orders FOR INSERT TO cocos_demo_app WITH CHECK (userid > 4);
CREATE POLICY demo_replays ON api.order_requests FOR SELECT TO cocos_demo_app USING (user_id > 4);
CREATE POLICY demo_record ON api.order_requests FOR INSERT TO cocos_demo_app WITH CHECK (user_id > 4);
