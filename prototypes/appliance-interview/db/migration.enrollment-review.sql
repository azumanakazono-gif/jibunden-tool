-- Apply only to the dedicated hearing database, after enrollment and staff-ID migrations.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'jibunden_interview'
    OR to_regprocedure('jibunden_hearing.request_staff_enrollment(text,text,bytea)') IS NULL
    OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='staff_registry' AND column_name='usage_id')
 THEN RAISE EXCEPTION 'Staff enrollment review prerequisites missing'; END IF;
END $$;
GRANT USAGE ON SCHEMA jibunden_hearing TO jibunden_hearing_runtime;
ALTER TABLE jibunden_hearing.staff_enrollment_requests
 ADD COLUMN IF NOT EXISTS review_name text CHECK(length(review_name)<=120);

-- Display names are for manual review, never authentication or authorization.
CREATE OR REPLACE FUNCTION jibunden_hearing.staff_review_name_key(p_name text) RETURNS text
 LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
 SELECT nullif(lower(regexp_replace(normalize(p_name,NFKC),'[[:space:]　]+','','g')),'')
$$;
REVOKE ALL ON FUNCTION jibunden_hearing.staff_review_name_key(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION jibunden_hearing.request_staff_enrollment_for_review(p_sub text,p_email text,p_hash bytea,p_name text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT jibunden_hearing.request_staff_enrollment(p_sub,p_email,p_hash) THEN RETURN false; END IF;
 UPDATE jibunden_hearing.staff_enrollment_requests
 SET review_name=nullif(left(btrim(regexp_replace(p_name,'[[:cntrl:]]','','g')),120),'')
 WHERE google_sub=p_sub AND email=p_email AND review_name IS NULL;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION jibunden_hearing.request_staff_enrollment_for_review(text,text,bytea,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.request_staff_enrollment_for_review(text,text,bytea,text) TO jibunden_hearing_runtime;

CREATE OR REPLACE FUNCTION jibunden_hearing.staff_pending_review(p_admin text)
 RETURNS TABLE(request_email text,display_name text,warning text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT q.email,q.review_name,
  CASE WHEN jibunden_hearing.staff_review_name_key(q.review_name) IS NULL THEN 'name_unavailable'
   WHEN EXISTS (SELECT 1 FROM public.staff_registry s
    WHERE s.google_sub<>q.google_sub
      AND jibunden_hearing.staff_review_name_key(s.display_name)=jibunden_hearing.staff_review_name_key(q.review_name))
    OR EXISTS (SELECT 1 FROM jibunden_hearing.staff_enrollment_requests other
     WHERE other.google_sub<>q.google_sub
       AND jibunden_hearing.staff_review_name_key(other.review_name)=jibunden_hearing.staff_review_name_key(q.review_name))
   THEN 'same_name_review' ELSE 'pending' END
 FROM jibunden_hearing.staff_enrollment_requests q
 WHERE EXISTS (SELECT 1 FROM public.staff_registry a WHERE a.google_sub=p_admin AND a.role='admin' AND a.status='approved')
   AND NOT EXISTS (SELECT 1 FROM public.staff_registry current_staff WHERE current_staff.google_sub=q.google_sub)
 ORDER BY q.requested_at,q.email
$$;
REVOKE ALL ON FUNCTION jibunden_hearing.staff_pending_review(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.staff_pending_review(text) TO jibunden_hearing_runtime;
COMMIT;
