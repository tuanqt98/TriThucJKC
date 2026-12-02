ALTER TABLE lessons ADD COLUMN duration_minutes integer NOT NULL DEFAULT 0 CHECK(duration_minutes BETWEEN 0 AND 1440);
ALTER TABLE course_assignments ADD COLUMN starts_at timestamptz;
CREATE TABLE training_assets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),course_version_id uuid NOT NULL REFERENCES course_versions(id),
 lesson_id uuid REFERENCES lessons(id) ON DELETE SET NULL,filename text NOT NULL,storage_key text NOT NULL,mime_type text NOT NULL,
 byte_size bigint NOT NULL,sha256 text NOT NULL,uploaded_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),deleted_at timestamptz);
CREATE INDEX training_asset_lesson ON training_assets(lesson_id) WHERE deleted_at IS NULL;
CREATE FUNCTION jkc_course_metrics(vid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('duration_minutes',coalesce(sum(l.duration_minutes),0),'total_lessons',count(l.id)) FROM lessons l
 WHERE l.course_version_id=vid AND EXISTS(SELECT 1 FROM course_versions v JOIN courses c ON c.id=v.course_id JOIN users actor ON actor.id=jkc_user() AND actor.is_active
 WHERE v.id=vid AND (jkc_assigned(v.id) OR c.created_by=actor.id OR jkc_head(c.owner_department_id)))
$$;
ALTER TABLE training_assets ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION jkc_training_asset_read(vid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM course_versions v JOIN courses c ON c.id=v.course_id JOIN users u ON u.id=jkc_user() AND u.is_active
 WHERE v.id=vid AND (c.created_by=u.id OR (jkc_head(c.owner_department_id) AND v.status IN ('PENDING','APPROVED')) OR
 (v.status='APPROVED' AND EXISTS(SELECT 1 FROM course_assignments a WHERE a.course_version_id=v.id AND a.user_id=u.id AND coalesce(a.starts_at,now())<=now()))))
$$;
CREATE POLICY training_asset_read ON training_assets FOR SELECT USING(deleted_at IS NULL AND lesson_id IS NOT NULL AND jkc_training_asset_read(course_version_id));
DROP POLICY lesson_read ON lessons;
CREATE POLICY lesson_read ON lessons FOR SELECT USING(jkc_assigned(course_version_id) AND EXISTS(SELECT 1 FROM course_assignments a WHERE a.course_version_id=lessons.course_version_id AND a.user_id=jkc_user() AND coalesce(a.starts_at,now())<=now()));
DROP POLICY question_read ON quiz_questions;
CREATE POLICY question_read ON quiz_questions FOR SELECT USING(jkc_assigned(course_version_id) AND EXISTS(SELECT 1 FROM course_assignments a WHERE a.course_version_id=quiz_questions.course_version_id AND a.user_id=jkc_user() AND coalesce(a.starts_at,now())<=now()));
CREATE FUNCTION jkc_training_asset_write(action text,payload jsonb,req text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c courses; v course_versions; a training_assets; lid uuid;
BEGIN
 SELECT * INTO c FROM courses WHERE id=(payload->>'course_id')::uuid FOR UPDATE;
 IF NOT FOUND OR c.created_by IS DISTINCT FROM jkc_user() OR NOT EXISTS(SELECT 1 FROM users WHERE id=jkc_user() AND is_active) THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 SELECT * INTO v FROM course_versions WHERE id=(payload->>'version_id')::uuid AND course_id=c.id FOR UPDATE;
 IF NOT FOUND OR v.status<>'DRAFT' OR v.revision IS DISTINCT FROM (payload->>'revision')::integer THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 IF action='upload' THEN
  lid:=(payload->>'lesson_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM lessons WHERE id=lid AND course_version_id=v.id) THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
  IF (payload->>'mime_type') NOT IN ('image/png','image/jpeg','application/pdf','video/mp4','video/webm') OR
    (payload->>'storage_key') !~ '^[a-f0-9]{32}$' OR (payload->>'sha256') !~ '^[a-f0-9]{64}$' OR (payload->>'byte_size')::bigint NOT BETWEEN 1 AND 52428800 THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  INSERT INTO training_assets(course_version_id,lesson_id,filename,storage_key,mime_type,byte_size,sha256,uploaded_by)
   VALUES(v.id,lid,payload->>'filename',payload->>'storage_key',payload->>'mime_type',(payload->>'byte_size')::bigint,payload->>'sha256',jkc_user()) RETURNING * INTO a;
 ELSIF action='remove' THEN
  UPDATE training_assets SET deleted_at=now() WHERE id=(payload->>'asset_id')::uuid AND course_version_id=v.id AND deleted_at IS NULL RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 ELSE RAISE EXCEPTION 'JKC_INVALID'; END IF;
 UPDATE course_versions SET revision=revision+1 WHERE id=v.id RETURNING * INTO v;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,request_id) VALUES(jkc_user(),'TRAINING_FILE_'||upper(action),'training_asset',a.id,req);
 RETURN jsonb_build_object('asset_id',a.id,'revision',v.revision);
END $$;

DROP POLICY progress_insert ON lesson_progress;
CREATE POLICY progress_insert ON lesson_progress FOR INSERT WITH CHECK(EXISTS(SELECT 1 FROM course_assignments a JOIN lessons l ON l.course_version_id=a.course_version_id WHERE a.id=assignment_id AND a.user_id=jkc_user() AND l.id=lesson_id AND coalesce(a.starts_at,now())<=now()));
DROP POLICY attempt_insert ON quiz_attempts;
CREATE POLICY attempt_insert ON quiz_attempts FOR INSERT WITH CHECK(submitted_at IS NULL AND score IS NULL AND passed IS NULL AND EXISTS(SELECT 1 FROM course_assignments a WHERE a.id=assignment_id AND a.user_id=jkc_user() AND coalesce(a.starts_at,now())<=now()));
CREATE TABLE training_certificates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),assignment_id uuid NOT NULL UNIQUE REFERENCES course_assignments(id),
 user_id uuid NOT NULL REFERENCES users(id),course_version_id uuid NOT NULL REFERENCES course_versions(id),learner_name text NOT NULL,
 course_title text NOT NULL,version_number integer NOT NULL,score numeric NOT NULL,completed_at timestamptz NOT NULL,issued_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE training_certificates ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION jkc_certificate_read(member uuid,vid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM users actor WHERE actor.id=jkc_user() AND actor.is_active) AND (member=jkc_user() OR EXISTS(
 SELECT 1 FROM course_versions v JOIN courses c ON c.id=v.course_id JOIN users u ON u.id=member WHERE v.id=vid AND jkc_head(c.owner_department_id) AND jkc_head(u.department_id)))
$$;
CREATE POLICY certificate_read ON training_certificates FOR SELECT USING(jkc_certificate_read(user_id,course_version_id));
CREATE FUNCTION jkc_certificate_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$ BEGIN RAISE EXCEPTION 'Certificate history is immutable'; END $$;
CREATE TRIGGER fixed_certificate BEFORE UPDATE OR DELETE ON training_certificates FOR EACH ROW EXECUTE FUNCTION jkc_certificate_fixed();
CREATE FUNCTION jkc_issue_certificate(aid uuid,req text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a course_assignments; cert training_certificates;
BEGIN
 SELECT * INTO a FROM course_assignments WHERE id=aid AND user_id=jkc_user() AND EXISTS(SELECT 1 FROM users WHERE id=jkc_user() AND is_active) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 IF a.completed_at IS NULL OR NOT EXISTS(SELECT 1 FROM quiz_attempts WHERE assignment_id=aid AND passed AND submitted_at IS NOT NULL) OR EXISTS(
  SELECT 1 FROM lessons l WHERE l.course_version_id=a.course_version_id AND NOT EXISTS(SELECT 1 FROM lesson_progress p WHERE p.lesson_id=l.id AND p.assignment_id=aid)) THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 INSERT INTO training_certificates(assignment_id,user_id,course_version_id,learner_name,course_title,version_number,score,completed_at)
  SELECT a.id,a.user_id,v.id,u.full_name,c.title,v.version_number,(SELECT max(score) FROM quiz_attempts WHERE assignment_id=aid AND passed),a.completed_at
  FROM course_versions v JOIN courses c ON c.id=v.course_id JOIN users u ON u.id=a.user_id WHERE v.id=a.course_version_id
  ON CONFLICT(assignment_id) DO NOTHING RETURNING * INTO cert;
 IF NOT FOUND THEN SELECT * INTO cert FROM training_certificates WHERE assignment_id=aid;
 ELSE INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,request_id) VALUES(jkc_user(),'CERTIFICATE_ISSUED','training_certificate',cert.id,req); END IF;
 RETURN to_jsonb(cert);
END $$;
REVOKE ALL ON FUNCTION jkc_training_asset_read(uuid),jkc_training_asset_write(text,jsonb,text),jkc_issue_certificate(uuid,text),jkc_certificate_fixed() FROM PUBLIC;
REVOKE ALL ON FUNCTION jkc_certificate_read(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION jkc_course_metrics(uuid) FROM PUBLIC;
