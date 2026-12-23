-- Unapplied staging migration for a private Apps Script owner-pull worker.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'jibunden_interview' OR to_regrole('jibunden_hearing_runtime') IS NULL THEN
  RAISE EXCEPTION 'Wrong database or missing runtime role';
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS jibunden_hearing.ledger_transport_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_key uuid NOT NULL,
 requested_by varchar(255) NOT NULL REFERENCES public.staff_registry(google_sub),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=120000),
 queued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '90 seconds',
 lease uuid,
 finished_at timestamptz,
 result jsonb CHECK(result IS NULL OR (jsonb_typeof(result)='object' AND octet_length(result::text)<=120000)),
 UNIQUE(requested_by,request_key)
);
REVOKE ALL ON jibunden_hearing.ledger_transport_jobs FROM PUBLIC,jibunden_hearing_runtime;
CREATE OR REPLACE FUNCTION jibunden_hearing.queue_ledger_transport_job(p_sub text,p_key uuid,p_payload jsonb)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 INSERT INTO jibunden_hearing.ledger_transport_jobs AS j (requested_by,request_key,payload)
 SELECT s.google_sub,p_key,p_payload FROM public.staff_registry s
 WHERE s.google_sub=p_sub AND s.status='approved' AND s.role='admin'
  AND p_payload->>'action' IN ('verifiedProposalIndex','verifiedProposalCalculation','verifiedPaymentPlanUpdate','verifiedProposalUpdate','verifiedPrivateProposalCreate')
  AND p_payload->>'bridgeProof' ~ '^[0-9a-f]{64}$' AND p_payload->>'signature' ~ '^[0-9a-f]{64}$'
  AND p_payload->>'time' ~ '^[0-9]{13}$'
 ON CONFLICT(requested_by,request_key) DO UPDATE SET request_key=j.request_key
 WHERE j.payload=p_payload AND j.expires_at>clock_timestamp()
 RETURNING j.id
$$;
CREATE OR REPLACE FUNCTION jibunden_hearing.claim_ledger_transport_job()
RETURNS TABLE(id uuid,lease uuid,payload jsonb)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH next_job AS (
  SELECT j.id FROM jibunden_hearing.ledger_transport_jobs j
  JOIN public.staff_registry s ON s.google_sub=j.requested_by AND s.status='approved' AND s.role='admin'
  WHERE j.expires_at>clock_timestamp() AND j.lease IS NULL AND j.finished_at IS NULL
  ORDER BY j.queued_at,j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1
 )
 UPDATE jibunden_hearing.ledger_transport_jobs j SET lease=gen_random_uuid()
 FROM next_job n WHERE j.id=n.id RETURNING j.id,j.lease,j.payload
$$;
CREATE OR REPLACE FUNCTION jibunden_hearing.complete_ledger_transport_job(p_id uuid,p_lease uuid,p_result jsonb)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH done AS (
  UPDATE jibunden_hearing.ledger_transport_jobs
  SET result=p_result,finished_at=clock_timestamp()
  WHERE id=p_id AND lease=p_lease AND finished_at IS NULL AND expires_at>clock_timestamp()
  RETURNING id
 )
 SELECT EXISTS(SELECT 1 FROM done)
$$;
CREATE OR REPLACE FUNCTION jibunden_hearing.read_ledger_transport_job(p_sub text,p_id uuid)
RETURNS TABLE(finished boolean,result jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT j.finished_at IS NOT NULL,j.result FROM jibunden_hearing.ledger_transport_jobs j
 JOIN public.staff_registry s ON s.google_sub=j.requested_by AND s.status='approved' AND s.role='admin'
 WHERE j.id=p_id AND j.requested_by=p_sub AND j.expires_at>clock_timestamp()
$$;
REVOKE ALL ON FUNCTION jibunden_hearing.queue_ledger_transport_job(text,uuid,jsonb),jibunden_hearing.claim_ledger_transport_job(),jibunden_hearing.complete_ledger_transport_job(uuid,uuid,jsonb),jibunden_hearing.read_ledger_transport_job(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.queue_ledger_transport_job(text,uuid,jsonb),jibunden_hearing.claim_ledger_transport_job(),jibunden_hearing.complete_ledger_transport_job(uuid,uuid,jsonb),jibunden_hearing.read_ledger_transport_job(text,uuid) TO jibunden_hearing_runtime;
-- Narrow index-only trial functions. No customer JSON can be written by this path.
CREATE OR REPLACE FUNCTION jibunden_hearing.queue_ledger_transport_index(p_sub text,p_key uuid,p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE queued uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.staff_registry s WHERE s.google_sub=p_sub AND s.status='approved' AND s.role='admin')
    OR p_payload->>'action' IS DISTINCT FROM 'verifiedProposalIndex'
    OR (p_payload - ARRAY['action','signature','bridgeProof','time']) <> '{}'::jsonb THEN
  RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('jibunden-index:'||p_sub,0));
 SELECT j.id INTO queued FROM jibunden_hearing.ledger_transport_jobs j
 WHERE j.requested_by=p_sub AND j.payload->>'action'='verifiedProposalIndex'
   AND j.finished_at IS NULL AND j.expires_at>clock_timestamp()
 ORDER BY j.queued_at LIMIT 1;
 RETURN COALESCE(queued,jibunden_hearing.queue_ledger_transport_job(p_sub,p_key,p_payload));
END
$$;
CREATE OR REPLACE FUNCTION jibunden_hearing.read_ledger_transport_index(p_sub text,p_id uuid)
RETURNS TABLE(finished boolean,result jsonb)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.finished,r.result FROM jibunden_hearing.read_ledger_transport_job(p_sub,p_id) r
 JOIN jibunden_hearing.ledger_transport_jobs j ON j.id=p_id
 WHERE j.payload->>'action'='verifiedProposalIndex'
$$;
CREATE OR REPLACE FUNCTION jibunden_hearing.clean_ledger_transport_jobs()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 DELETE FROM jibunden_hearing.ledger_transport_jobs WHERE expires_at<clock_timestamp()
$$;
REVOKE ALL ON FUNCTION jibunden_hearing.queue_ledger_transport_index(text,uuid,jsonb),jibunden_hearing.read_ledger_transport_index(text,uuid),jibunden_hearing.clean_ledger_transport_jobs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.queue_ledger_transport_index(text,uuid,jsonb),jibunden_hearing.read_ledger_transport_index(text,uuid),jibunden_hearing.clean_ledger_transport_jobs() TO jibunden_hearing_runtime;
-- Isolated, administrator-owned synthetic workbook trial. Re-read uses the same
-- authenticated identity, signed action, proposal ID, revision and payload.
CREATE OR REPLACE FUNCTION jibunden_hearing.queue_owner_proposal_trial(p_sub text,p_key uuid,p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE requested_action text := p_payload->>'action'; requested_id text := p_payload->>'id'; queued uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.staff_registry s WHERE s.google_sub=p_sub AND s.status='approved' AND s.role='admin')
   OR requested_id IS NULL OR requested_id !~ '^991[0-9]{12}$'
   OR NOT EXISTS(SELECT 1 FROM jibunden_hearing.proposals p WHERE p.proposal_id::text=requested_id AND p.owner_sub=p_sub)
 THEN RETURN NULL; END IF;
 IF requested_action='verifiedProposalCalculation' THEN
  IF (p_payload - ARRAY['action','id','signature','bridgeProof','time']) <> '{}'::jsonb THEN RETURN NULL; END IF;
 ELSIF requested_action='verifiedProposalUpdate' THEN
  IF (p_payload - ARRAY['action','id','signature','bridgeProof','time','revision','patchJson']) <> '{}'::jsonb
    OR COALESCE(p_payload->>'revision','') !~ '^[0-9a-f]{64}$'
    OR jsonb_typeof(p_payload->'patchJson') IS DISTINCT FROM 'string' THEN RETURN NULL; END IF;
 ELSE RETURN NULL;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('jibunden-owner-proposal:'||p_sub||':'||requested_id,0));
 SELECT j.id INTO queued FROM jibunden_hearing.ledger_transport_jobs j
 WHERE j.requested_by=p_sub AND j.expires_at>clock_timestamp()
   AND (requested_action='verifiedProposalUpdate' OR j.finished_at IS NULL)
   AND (j.payload - ARRAY['signature','bridgeProof','time'])=(p_payload - ARRAY['signature','bridgeProof','time'])
 ORDER BY j.queued_at LIMIT 1;
 IF queued IS NOT NULL THEN RETURN queued; END IF;
 IF EXISTS(SELECT 1 FROM jibunden_hearing.ledger_transport_jobs j WHERE j.requested_by=p_sub
   AND j.payload->>'id'=requested_id AND j.payload->>'action'='verifiedProposalUpdate'
   AND j.finished_at IS NULL AND j.expires_at>clock_timestamp()) THEN RETURN NULL; END IF;
 RETURN jibunden_hearing.queue_ledger_transport_job(p_sub,p_key,p_payload);
END
$$;
CREATE OR REPLACE FUNCTION jibunden_hearing.read_owner_proposal_trial(p_sub text,p_id uuid,p_payload jsonb)
RETURNS TABLE(finished boolean,result jsonb) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.finished,r.result FROM jibunden_hearing.read_ledger_transport_job(p_sub,p_id) r
 JOIN jibunden_hearing.ledger_transport_jobs j ON j.id=p_id
 JOIN jibunden_hearing.proposals p ON p.proposal_id::text=j.payload->>'id' AND p.owner_sub=p_sub
 WHERE j.payload->>'action' IN ('verifiedProposalCalculation','verifiedProposalUpdate')
  AND (j.payload - ARRAY['signature','bridgeProof','time'])=(p_payload - ARRAY['signature','bridgeProof','time'])
$$;
REVOKE ALL ON FUNCTION jibunden_hearing.queue_owner_proposal_trial(text,uuid,jsonb),jibunden_hearing.read_owner_proposal_trial(text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jibunden_hearing.queue_owner_proposal_trial(text,uuid,jsonb),jibunden_hearing.read_owner_proposal_trial(text,uuid,jsonb) TO jibunden_hearing_runtime;
COMMIT;
