-- Isolated hearing DB only. Existing ownership and grants are not modified.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'jibunden_interview'
    OR to_regrole('jibunden_hearing_runtime') IS NULL THEN
   RAISE EXCEPTION 'Wrong database or missing runtime role';
 END IF;
END $$;

ALTER TABLE public.staff_registry ADD COLUMN IF NOT EXISTS usage_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.staff_registry ADD COLUMN IF NOT EXISTS can_read_all_proposals boolean NOT NULL DEFAULT false;
ALTER TABLE public.staff_registry ADD COLUMN IF NOT EXISTS display_name text CHECK(length(display_name)<=120);
CREATE UNIQUE INDEX IF NOT EXISTS staff_usage_id_unique ON public.staff_registry(usage_id);

CREATE TABLE IF NOT EXISTS jibunden_hearing.new_proposal_registrations (
 usage_id uuid NOT NULL REFERENCES public.staff_registry(usage_id),
 request_id bigint NOT NULL CHECK(request_id BETWEEN 1000000000000 AND 9999999999999),
 proposal_id bigint NOT NULL UNIQUE CHECK(proposal_id BETWEEN 7000000000000000 AND 7999999999999999),
 PRIMARY KEY(usage_id,request_id)
);
REVOKE ALL ON jibunden_hearing.new_proposal_registrations FROM PUBLIC;

CREATE OR REPLACE FUNCTION jibunden_hearing.reserve_new_proposal(text,bigint,bigint) RETURNS TABLE(proposal_id bigint,usage_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO jibunden_hearing.new_proposal_registrations AS n (usage_id,request_id,proposal_id)
 SELECT u.usage_id,$2,$3 FROM public.staff_registry u
 WHERE u.google_sub=$1 AND u.status='approved'
   AND NOT EXISTS(SELECT FROM jibunden_hearing.proposals p WHERE p.proposal_id=$3)
 ON CONFLICT ON CONSTRAINT new_proposal_registrations_pkey DO UPDATE SET request_id=n.request_id
 RETURNING n.proposal_id,n.usage_id
$$;

CREATE OR REPLACE FUNCTION jibunden_hearing.confirm_new_proposal(text,bigint,bigint) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH entitled AS (
   SELECT u.google_sub,n.proposal_id
   FROM public.staff_registry u JOIN jibunden_hearing.new_proposal_registrations n USING(usage_id)
   WHERE u.google_sub=$1 AND u.status='approved' AND n.request_id=$2 AND n.proposal_id=$3
 ), inserted AS (
   INSERT INTO jibunden_hearing.proposals(proposal_id,owner_sub)
   SELECT proposal_id,google_sub FROM entitled
   ON CONFLICT(proposal_id) DO NOTHING RETURNING proposal_id
 )
 SELECT EXISTS(SELECT FROM inserted) OR EXISTS(
   SELECT FROM entitled e JOIN jibunden_hearing.proposals p USING(proposal_id) WHERE p.owner_sub=e.google_sub
 )
$$;

REVOKE ALL ON FUNCTION jibunden_hearing.reserve_new_proposal(text,bigint,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION jibunden_hearing.confirm_new_proposal(text,bigint,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.reserve_new_proposal(text,bigint,bigint) TO jibunden_hearing_runtime;
GRANT EXECUTE ON FUNCTION jibunden_hearing.confirm_new_proposal(text,bigint,bigint) TO jibunden_hearing_runtime;
-- Explicit operator opt-in, not automatic for an enrolled account.
CREATE OR REPLACE FUNCTION jibunden_hearing.can_read_all_proposals(text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (SELECT FROM public.staff_registry WHERE google_sub=$1 AND status='approved' AND can_read_all_proposals)
$$;
REVOKE ALL ON FUNCTION jibunden_hearing.can_read_all_proposals(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.can_read_all_proposals(text) TO jibunden_hearing_runtime;
-- Only verified, approved admins see the master; other staff see their own ID, not the roster.
CREATE OR REPLACE FUNCTION jibunden_hearing.staff_identity_master(text)
RETURNS TABLE(usage_id uuid,display_name text,status text,role text,can_read_all boolean,is_self boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.usage_id,u.display_name,u.status,u.role,u.can_read_all_proposals,u.google_sub=$1
 FROM public.staff_registry u JOIN public.staff_registry actor
 ON actor.google_sub=$1 AND actor.status='approved'
 WHERE actor.role='admin' OR u.google_sub=$1
 ORDER BY u.display_name NULLS LAST,u.usage_id
$$;
REVOKE ALL ON FUNCTION jibunden_hearing.staff_identity_master(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.staff_identity_master(text) TO jibunden_hearing_runtime;
COMMIT;
