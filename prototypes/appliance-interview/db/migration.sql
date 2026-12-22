-- Run only in a NEW isolated PostgreSQL database named jibunden_interview.
-- The authorized database owner performs this migration, never the app runtime.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'jibunden_interview' THEN RAISE EXCEPTION 'Wrong database'; END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.staff_registry (
 google_sub varchar(255) PRIMARY KEY CHECK(google_sub ~ '^[0-9]{6,255}$'),
 status text NOT NULL DEFAULT 'suspended' CHECK(status IN ('approved','suspended')),
 role text NOT NULL DEFAULT 'staff' CHECK(role IN ('staff','admin'))
);
REVOKE ALL ON public.staff_registry FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA IF NOT EXISTS jibunden_hearing;
REVOKE ALL ON SCHEMA jibunden_hearing FROM PUBLIC;
CREATE TABLE IF NOT EXISTS jibunden_hearing.proposals (
 proposal_id bigint PRIMARY KEY CHECK(proposal_id>0),
 owner_sub varchar(255) NOT NULL REFERENCES public.staff_registry(google_sub)
);
CREATE TABLE IF NOT EXISTS jibunden_hearing.access_grants (
 proposal_id bigint NOT NULL REFERENCES jibunden_hearing.proposals(proposal_id),
 google_sub varchar(255) NOT NULL REFERENCES public.staff_registry(google_sub),
 can_write boolean NOT NULL DEFAULT false,
 PRIMARY KEY(proposal_id,google_sub)
);
CREATE TABLE IF NOT EXISTS jibunden_hearing.settings (
 proposal_id bigint PRIMARY KEY REFERENCES jibunden_hearing.proposals(proposal_id),
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object' AND settings->'version'='1'::jsonb AND octet_length(settings::text)<=48000),
 revision integer NOT NULL CHECK(revision>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by varchar(255) NOT NULL REFERENCES public.staff_registry(google_sub)
);
REVOKE ALL ON ALL TABLES IN SCHEMA jibunden_hearing FROM PUBLIC;
COMMIT;
-- Provision an isolated non-owner runtime role separately (no ADMIN, DDL, DELETE or role inheritance).
-- Grant USAGE on jibunden_hearing; SELECT on proposals/access_grants; SELECT(google_sub,status,role) on
-- public.staff_registry; SELECT/INSERT/UPDATE on settings. Do not grant writes to proposals or grants.
