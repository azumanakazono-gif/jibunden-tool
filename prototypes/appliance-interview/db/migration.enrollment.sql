-- Apply as owner to the isolated production hearing database after migration.sql.
-- This enables no login or case grant by itself; all approval is administrative.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'jibunden_interview' OR to_regclass('public.staff_registry') IS NULL THEN
   RAISE EXCEPTION 'Wrong database or missing hearing schema';
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS jibunden_hearing.staff_enrollment_invites (
 recipient_email text PRIMARY KEY CHECK(recipient_email = lower(btrim(recipient_email)) AND length(recipient_email) BETWEEN 3 AND 254),
 code_hash bytea NOT NULL UNIQUE CHECK(octet_length(code_hash)=32),
 issued_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '48 hours'),
 consumed_at timestamptz
);
CREATE TABLE IF NOT EXISTS jibunden_hearing.staff_enrollment_requests (
 google_sub varchar(255) PRIMARY KEY CHECK(google_sub ~ '^[0-9]{6,255}$'),
 email text NOT NULL UNIQUE CHECK(email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
 requested_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON jibunden_hearing.staff_enrollment_invites,jibunden_hearing.staff_enrollment_requests FROM PUBLIC;
CREATE OR REPLACE FUNCTION jibunden_hearing.request_staff_enrollment(p_sub text,p_email text,p_hash bytea)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $function$
DECLARE invite jibunden_hearing.staff_enrollment_invites%ROWTYPE;
BEGIN
 IF p_sub IS NULL OR p_sub !~ '^[0-9]{6,255}$'
    OR p_email IS NULL OR p_email <> lower(btrim(p_email)) OR length(p_email) NOT BETWEEN 3 AND 254
    OR EXISTS (SELECT 1 FROM public.staff_registry WHERE google_sub=p_sub) THEN RETURN false; END IF;
 -- A returning pending account can read only its own state after Google verification.
 IF EXISTS (SELECT 1 FROM jibunden_hearing.staff_enrollment_requests WHERE google_sub=p_sub AND email=p_email) THEN RETURN true; END IF;
 IF p_hash IS NULL OR octet_length(p_hash)<>32 THEN RETURN false; END IF;
 SELECT * INTO invite FROM jibunden_hearing.staff_enrollment_invites
 WHERE recipient_email=p_email AND code_hash=p_hash AND consumed_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO jibunden_hearing.staff_enrollment_requests(google_sub,email) VALUES(p_sub,p_email) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE jibunden_hearing.staff_enrollment_invites SET consumed_at=clock_timestamp() WHERE recipient_email=p_email;
 RETURN true;
END $function$;
REVOKE ALL ON FUNCTION jibunden_hearing.request_staff_enrollment(text,text,bytea) FROM PUBLIC;
-- Only runtime may execute (not grant) this function. It gets no direct table access.
GRANT EXECUTE ON FUNCTION jibunden_hearing.request_staff_enrollment(text,text,bytea) TO jibunden_hearing_runtime;
COMMIT;
