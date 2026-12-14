BEGIN;
CREATE SCHEMA IF NOT EXISTS api;
CREATE TABLE IF NOT EXISTS api.order_requests (
  user_id integer NOT NULL REFERENCES public.users(id),
  request_key varchar(128) NOT NULL,
  request_body jsonb NOT NULL,
  response_body jsonb NOT NULL,
  PRIMARY KEY (user_id, request_key)
);
COMMIT;
