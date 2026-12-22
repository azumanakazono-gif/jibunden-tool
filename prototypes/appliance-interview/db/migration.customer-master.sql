-- Owner-only additive migration, applied only to the dedicated interview database.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'jibunden_interview' THEN RAISE EXCEPTION 'Wrong database'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS jibunden_customer;
REVOKE ALL ON SCHEMA jibunden_customer FROM PUBLIC;
CREATE TABLE IF NOT EXISTS jibunden_customer.master (
 customer_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 proposal_id bigint NOT NULL UNIQUE REFERENCES jibunden_hearing.proposals(proposal_id),
 recipient_name text NOT NULL CHECK (char_length(recipient_name) BETWEEN 1 AND 100),
 address text CHECK (char_length(address) BETWEEN 1 AND 240),
 revision int NOT NULL DEFAULT 1 CHECK (revision > 0),
 updated_by varchar(255) NOT NULL REFERENCES public.staff_registry(google_sub),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jibunden_customer.access_grants (
 proposal_id bigint NOT NULL REFERENCES jibunden_hearing.proposals(proposal_id),
 google_sub varchar(255) NOT NULL REFERENCES public.staff_registry(google_sub),
 can_write boolean NOT NULL DEFAULT false,
 PRIMARY KEY(proposal_id,google_sub)
);
REVOKE ALL ON ALL TABLES IN SCHEMA jibunden_customer FROM PUBLIC,jibunden_hearing_runtime;
CREATE OR REPLACE FUNCTION jibunden_customer.read_customer(p_id bigint,p_sub varchar,p_view text)
RETURNS TABLE(recipient_name text,address text,revision int,can_write boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$
 SELECT m.recipient_name,
        CASE WHEN p_view = 'private' THEN m.address END,
        CASE WHEN p_view = 'private' THEN coalesce(m.revision,0) END,
        CASE WHEN p_view = 'private' THEN g.can_write END
 FROM jibunden_customer.access_grants g
 JOIN public.staff_registry s ON s.google_sub=g.google_sub AND s.status='approved'
 LEFT JOIN jibunden_customer.master m ON m.proposal_id=g.proposal_id
 WHERE g.proposal_id=p_id AND g.google_sub=p_sub AND p_view IN ('private','recipient-slide')
$$;
CREATE OR REPLACE FUNCTION jibunden_customer.write_customer(p_id bigint,p_sub varchar,p_revision int,p_name text,p_address text)
RETURNS TABLE(allowed boolean,new_revision int)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$
 WITH authorized AS (
  SELECT g.proposal_id FROM jibunden_customer.access_grants g
  JOIN public.staff_registry s ON s.google_sub=g.google_sub AND s.status='approved'
  WHERE g.proposal_id=p_id AND g.google_sub=p_sub AND g.can_write
 ), written AS (
  INSERT INTO jibunden_customer.master AS m (proposal_id,recipient_name,address,updated_by)
  SELECT a.proposal_id,p_name,p_address,p_sub FROM authorized a
  WHERE p_revision BETWEEN 0 AND 2147483646 AND (p_revision=0 OR EXISTS (
   SELECT 1 FROM jibunden_customer.master b WHERE b.proposal_id=a.proposal_id AND b.revision=p_revision
  ))
  ON CONFLICT(proposal_id) DO UPDATE SET
   recipient_name=EXCLUDED.recipient_name,address=EXCLUDED.address,revision=m.revision+1,
   updated_by=EXCLUDED.updated_by,updated_at=now()
   WHERE m.revision=p_revision
  RETURNING m.revision
 )
 SELECT EXISTS(SELECT 1 FROM authorized),(SELECT written.revision FROM written)
$$;
CREATE OR REPLACE FUNCTION jibunden_customer.profile_access(p_id bigint,p_sub varchar)
RETURNS TABLE(can_view boolean,can_write boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $profile$
 SELECT (g.proposal_id IS NOT NULL),coalesce(g.can_write,false)
 FROM public.staff_registry s
 LEFT JOIN jibunden_customer.access_grants g ON g.google_sub=s.google_sub AND g.proposal_id=p_id
 WHERE s.google_sub=p_sub AND s.status='approved'
$profile$;
REVOKE ALL ON FUNCTION jibunden_customer.profile_access(bigint,varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_customer.profile_access(bigint,varchar) TO jibunden_hearing_runtime;
REVOKE ALL ON FUNCTION jibunden_customer.read_customer(bigint,varchar,text),
                       jibunden_customer.write_customer(bigint,varchar,int,text,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA jibunden_customer TO jibunden_hearing_runtime;
GRANT EXECUTE ON FUNCTION jibunden_customer.read_customer(bigint,varchar,text),
                          jibunden_customer.write_customer(bigint,varchar,int,text,text) TO jibunden_hearing_runtime;

CREATE TABLE IF NOT EXISTS jibunden_customer.shared_proposal_formats (
 proposal_id bigint PRIMARY KEY REFERENCES jibunden_hearing.proposals(proposal_id)
);
REVOKE ALL ON jibunden_customer.shared_proposal_formats FROM PUBLIC,jibunden_hearing_runtime;
-- Historical rows remain assigned-only. Broad sharing is enabled only for proposals created by
-- the verified, non-identifying workflow, not by their numeric range, UI label, or an old name.
CREATE OR REPLACE FUNCTION jibunden_customer.can_read_proposal(p_id bigint,p_sub varchar)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read_gate$
BEGIN
 RETURN EXISTS(
  SELECT 1 FROM jibunden_hearing.proposals p
  JOIN public.staff_registry s ON s.google_sub=p_sub AND s.status='approved'
  WHERE p.proposal_id=p_id AND (
    p.owner_sub=s.google_sub OR s.role='admin' OR (
     EXISTS(SELECT 1 FROM jibunden_customer.shared_proposal_formats f WHERE f.proposal_id=p_id)
     AND (jibunden_hearing.can_read_all_proposals(s.google_sub) OR EXISTS (
       SELECT 1 FROM jibunden_hearing.access_grants g WHERE g.proposal_id=p_id AND g.google_sub=s.google_sub
     ))
    )
  )
 );
END
$read_gate$;
REVOKE ALL ON FUNCTION jibunden_customer.can_read_proposal(bigint,varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_customer.can_read_proposal(bigint,varchar) TO jibunden_hearing_runtime;

-- Separate from legacy reservation confirmation: only the authenticated creator is granted access.
CREATE OR REPLACE FUNCTION jibunden_customer.confirm_private_proposal(p_sub text,p_request bigint,p_id bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $confirm$
BEGIN
 IF NOT jibunden_hearing.confirm_new_proposal(p_sub,p_request,p_id) THEN RETURN false; END IF;
 INSERT INTO jibunden_customer.access_grants(proposal_id,google_sub,can_write)
 SELECT p_id,p_sub,true FROM jibunden_hearing.proposals p
 JOIN public.staff_registry s ON s.google_sub=p.owner_sub AND s.status='approved'
 WHERE p.proposal_id=p_id AND p.owner_sub=p_sub
 ON CONFLICT(proposal_id,google_sub) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM jibunden_customer.access_grants g
  WHERE g.proposal_id=p_id AND g.google_sub=p_sub AND g.can_write) THEN RETURN false; END IF;
 INSERT INTO jibunden_customer.shared_proposal_formats(proposal_id) VALUES (p_id)
 ON CONFLICT(proposal_id) DO NOTHING;
 RETURN true;
END
$confirm$;
REVOKE ALL ON FUNCTION jibunden_customer.confirm_private_proposal(text,bigint,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_customer.confirm_private_proposal(text,bigint,bigint) TO jibunden_hearing_runtime;

COMMIT;
