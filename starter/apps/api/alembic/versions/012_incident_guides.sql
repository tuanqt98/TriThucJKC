CREATE TABLE incident_guide_links(
 solution_id uuid PRIMARY KEY REFERENCES incident_solutions(id),
 content_id uuid NOT NULL UNIQUE REFERENCES contents(id),
 initial_version_id uuid NOT NULL UNIQUE REFERENCES content_versions(id),
 created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE incident_guide_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY guide_link_read ON incident_guide_links FOR SELECT USING(
 EXISTS(SELECT 1 FROM incident_solutions s WHERE s.id=solution_id AND jkc_incident_read(s.incident_id))
 AND EXISTS(SELECT 1 FROM content_versions v WHERE v.content_id=incident_guide_links.content_id AND jkc_version_read(v.id)));
CREATE FUNCTION jkc_fixed_guide_link() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN RAISE EXCEPTION 'Incident guide provenance is immutable'; END $$;
CREATE TRIGGER fixed_guide_link BEFORE UPDATE OR DELETE ON incident_guide_links FOR EACH ROW EXECUTE FUNCTION jkc_fixed_guide_link();

CREATE FUNCTION jkc_incident_guide_create(payload jsonb,req text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor uuid:=jkc_user(); i incidents; s incident_solutions; c contents; v content_versions; existing incident_guide_links; body jsonb;
BEGIN
 SELECT * INTO i FROM incidents WHERE id=(payload->>'incident_id')::uuid AND jkc_incident_read(id) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 SELECT * INTO s FROM incident_solutions WHERE id=(payload->>'solution_id')::uuid AND incident_id=i.id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 IF NOT EXISTS(SELECT 1 FROM users WHERE id=actor AND is_active AND department_id=i.owner_department_id)
 OR NOT(actor IN (i.reporter_id,s.proposed_by) OR jkc_head(i.owner_department_id)) THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 IF s.status<>'VERIFIED' OR s.revision IS DISTINCT FROM (payload->>'solution_revision')::integer
 OR i.revision IS DISTINCT FROM (payload->>'incident_revision')::integer THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 SELECT * INTO existing FROM incident_guide_links WHERE solution_id=s.id;
 IF FOUND THEN
  IF existing.created_by<>actor THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
  SELECT * INTO v FROM content_versions WHERE content_id=existing.content_id ORDER BY version_number DESC LIMIT 1;
  RETURN jsonb_build_object('id',existing.content_id,'version_id',v.id,'version_number',v.version_number,'revision',v.revision,'status',v.status);
 END IF;
 body:=jsonb_build_object('1. Hiện tượng',i.symptoms,'2. Điều kiện xảy ra',coalesce(i.conditions->>'text',i.conditions::text),
  '3. Nguyên nhân đã xác minh',s.verified_cause,'4. Giải pháp xử lý',(SELECT string_agg(value,E'\n' ORDER BY ordinal) FROM jsonb_array_elements_text(s.steps) WITH ORDINALITY x(value,ordinal)),
  '5. Kết quả sau xử lý',s.outcome,'6. Lưu ý an toàn','Bản nháp tổng hợp từ hồ sơ sự cố. Rà soát phạm vi áp dụng và quy định an toàn trước khi gửi duyệt.');
 INSERT INTO contents(code,kind,title,creator_id,owner_department_id,visibility)
 VALUES('GUIDE-'||gen_random_uuid(),'INCIDENT_GUIDE',i.title,actor,i.owner_department_id,'DEPARTMENT') RETURNING * INTO c;
 INSERT INTO content_versions(content_id,version_number,title,body,created_by,process_id,change_note)
 VALUES(c.id,1,i.title,body,actor,i.process_id,'Tổng hợp từ giải pháp đã xác minh của hồ sơ '||i.code) RETURNING * INTO v;
 INSERT INTO incident_guide_links(solution_id,content_id,initial_version_id,created_by) VALUES(s.id,c.id,v.id,actor);
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,new_data,request_id)
 VALUES(actor,'INCIDENT_GUIDE_DRAFTED','content_version',v.id,jsonb_build_object('incident_id',i.id,'solution_id',s.id),req);
 RETURN jsonb_build_object('id',c.id,'version_id',v.id,'version_number',v.version_number,'revision',v.revision,'status',v.status);
END $$;

CREATE FUNCTION jkc_incident_guides(iid uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT jkc_incident_read(iid) THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.created_at),'[]') FROM (
  SELECT l.solution_id,l.content_id,l.created_at,v.id AS version_id,v.version_number,v.status,coalesce(v.title,c.title) AS title
  FROM incident_guide_links l JOIN incident_solutions s ON s.id=l.solution_id JOIN contents c ON c.id=l.content_id
  JOIN LATERAL(SELECT ver.* FROM content_versions ver WHERE ver.content_id=c.id AND jkc_version_read(ver.id) ORDER BY ver.version_number DESC LIMIT 1) v ON true
  WHERE s.incident_id=iid AND c.archived_at IS NULL
 ) t);
END $$;

CREATE FUNCTION jkc_incident_guide_source(cid uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('incident_id',i.id,'incident_code',i.code,'incident_title',i.title,'solution_id',s.id,
  'verified_at',s.verified_at,'verified_by',u.full_name,'created_at',l.created_at,
  'recurrences',(SELECT count(*) FROM incident_occurrences o WHERE o.incident_id=i.id))
 FROM incident_guide_links l JOIN incident_solutions s ON s.id=l.solution_id JOIN incidents i ON i.id=s.incident_id
 JOIN users u ON u.id=s.verified_by JOIN contents c ON c.id=l.content_id
 WHERE c.id=cid AND c.archived_at IS NULL AND jkc_incident_read(i.id)
 AND EXISTS(SELECT 1 FROM content_versions v WHERE v.content_id=c.id AND jkc_version_read(v.id))
$$;
REVOKE ALL ON FUNCTION jkc_incident_guide_create(jsonb,text),jkc_incident_guides(uuid),jkc_incident_guide_source(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION jkc_fixed_guide_link() FROM PUBLIC;
