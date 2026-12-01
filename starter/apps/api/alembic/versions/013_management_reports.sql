ALTER TABLE course_versions ADD COLUMN requested_at timestamptz;
CREATE FUNCTION jkc_course_requested_time() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.status='PENDING' AND OLD.status='DRAFT' THEN NEW.requested_at:=now(); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER course_requested_time BEFORE UPDATE OF status ON course_versions FOR EACH ROW EXECUTE FUNCTION jkc_course_requested_time();
CREATE INDEX report_reading_created ON reading_assignments(created_at);
CREATE INDEX report_learning_assigned ON course_assignments(assigned_at);
CREATE INDEX report_occurrences_time ON incident_occurrences(incident_id,occurred_at);

CREATE FUNCTION jkc_manage_department(dept uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jkc_head(dept) OR jkc_hr(dept)
$$;
CREATE FUNCTION jkc_report_departments() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) ORDER BY d.name),'[]')
 FROM departments d WHERE jkc_manage_department(d.id)
$$;

CREATE FUNCTION jkc_report_rows(kind text, dept uuid, since timestamptz, until_time timestamptz, at_time timestamptz)
RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM departments d WHERE jkc_manage_department(d.id))
 OR (dept IS NOT NULL AND NOT jkc_manage_department(dept)) THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 IF kind='reading' THEN
  RETURN QUERY SELECT to_jsonb(t) FROM (
   SELECT a.id,a.created_at AS event_at,d.id AS department_id,d.name AS department,u.full_name AS person,
    coalesce(v.title,c.title) AS title,v.version_number AS version,a.due_at,k.acknowledged_at,
    CASE WHEN k.acknowledged_at IS NOT NULL THEN 'READ' WHEN v.effective_at>at_time THEN 'SCHEDULED'
     WHEN a.due_at<at_time THEN 'OVERDUE' ELSE 'UNREAD' END AS status
   FROM reading_assignments a JOIN users u ON u.id=a.user_id JOIN departments d ON d.id=u.department_id
   JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id LEFT JOIN reading_acks k ON k.assignment_id=a.id
   WHERE jkc_manage_department(d.id) AND (dept IS NULL OR d.id=dept) AND jkc_acl_for(c.id,jkc_user())
    AND c.archived_at IS NULL AND c.kind='DOCUMENT' AND v.status='APPROVED' AND v.id=c.current_published_version_id
    AND a.created_at>=since AND a.created_at<until_time
  ) t;
 ELSIF kind='training' THEN
  RETURN QUERY SELECT to_jsonb(t) FROM (
   SELECT a.id,a.assigned_at AS event_at,d.id AS department_id,d.name AS department,u.full_name AS person,c.title,
    v.version_number AS version,a.due_at,a.completed_at,jkc_training_status(a.id) AS status,
    (SELECT count(*) FROM lessons l WHERE l.course_version_id=v.id) AS total_lessons,
    (SELECT count(*) FROM lesson_progress p WHERE p.assignment_id=a.id) AS completed_lessons,
    (SELECT count(*) FROM quiz_attempts q WHERE q.assignment_id=a.id AND q.submitted_at IS NOT NULL) AS attempts,
    (SELECT max(q.score) FROM quiz_attempts q WHERE q.assignment_id=a.id AND q.submitted_at IS NOT NULL) AS best_score,
    (SELECT q.score FROM quiz_attempts q WHERE q.assignment_id=a.id AND q.submitted_at IS NOT NULL ORDER BY q.attempt_no DESC LIMIT 1) AS latest_score,
    v.pass_score,v.max_attempts
   FROM course_assignments a JOIN users u ON u.id=a.user_id JOIN departments d ON d.id=u.department_id
   JOIN course_versions v ON v.id=a.course_version_id JOIN courses c ON c.id=v.course_id
   WHERE jkc_manage_department(d.id) AND jkc_head(c.owner_department_id) AND (dept IS NULL OR d.id=dept)
    AND v.status='APPROVED' AND a.assigned_at>=since AND a.assigned_at<until_time
  ) t;
 ELSIF kind='approvals' THEN
  RETURN QUERY SELECT to_jsonb(t) FROM (
   SELECT a.id,a.requested_at AS event_at,d.id AS department_id,d.name AS department,u.full_name AS person,
    coalesce(v.title,c.title) AS title,v.version_number AS version,c.kind,a.status,a.requested_at,a.decided_at,
    round((extract(epoch FROM (coalesce(a.decided_at,at_time)-a.requested_at))/3600)::numeric,2) AS wait_hours,
    reviewer.full_name AS reviewer
   FROM approvals a JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id
   JOIN departments d ON d.id=c.owner_department_id JOIN users u ON u.id=c.creator_id LEFT JOIN users reviewer ON reviewer.id=a.decided_by
   WHERE jkc_manage_department(d.id) AND (dept IS NULL OR d.id=dept) AND jkc_acl_for(c.id,jkc_user()) AND c.archived_at IS NULL
    AND ((c.kind='DOCUMENT' AND jkc_hr(d.id,c.visibility='COMPANY')) OR (c.kind IN ('ARTICLE','INCIDENT_GUIDE') AND jkc_head(d.id)))
    AND a.requested_at>=since AND a.requested_at<until_time
   UNION ALL
   SELECT v.id,v.requested_at,d.id,d.name,u.full_name,c.title,v.version_number,'COURSE',v.status::text,v.requested_at,v.approved_at,
    CASE WHEN v.requested_at IS NOT NULL THEN round((extract(epoch FROM (coalesce(v.approved_at,at_time)-v.requested_at))/3600)::numeric,2) END,
    reviewer.full_name
   FROM course_versions v JOIN courses c ON c.id=v.course_id JOIN departments d ON d.id=c.owner_department_id
   JOIN users u ON u.id=c.created_by LEFT JOIN users reviewer ON reviewer.id=v.approved_by
   WHERE jkc_head(d.id) AND (dept IS NULL OR d.id=dept) AND v.status IN ('PENDING','APPROVED')
    AND (v.requested_at IS NULL OR (v.requested_at>=since AND v.requested_at<until_time))
  ) t;
 ELSIF kind='incidents' THEN
  RETURN QUERY SELECT to_jsonb(t) FROM (
   SELECT i.id,coalesce(i.occurred_at,i.created_at) AS event_at,d.id AS department_id,d.name AS department,u.full_name AS person,
    i.title,i.code,i.severity,p.name AS process,
    CASE WHEN EXISTS(SELECT 1 FROM incident_solutions s WHERE s.incident_id=i.id AND s.status='VERIFIED') THEN 'VERIFIED' ELSE 'UNVERIFIED' END AS status,
    (SELECT count(*) FROM incident_solutions s WHERE s.incident_id=i.id AND s.status='VERIFIED') AS verified_solutions,
    (SELECT count(*) FROM incident_occurrences o WHERE o.incident_id=i.id AND o.occurred_at>=since AND o.occurred_at<until_time) AS recurrences,
    (SELECT count(*) FROM incident_occurrences o WHERE o.incident_id=i.id) AS total_recurrences,
    (SELECT max(o.occurred_at) FROM incident_occurrences o WHERE o.incident_id=i.id) AS last_recurrence,
    (SELECT count(*) FROM incident_guide_links l JOIN incident_solutions s ON s.id=l.solution_id
      JOIN contents c ON c.id=l.content_id JOIN content_versions v ON v.id=c.current_published_version_id
      WHERE s.incident_id=i.id AND c.archived_at IS NULL AND v.status='APPROVED' AND jkc_acl_for(c.id,jkc_user())) AS published_guides
   FROM incidents i JOIN departments d ON d.id=i.owner_department_id JOIN users u ON u.id=i.reporter_id
   LEFT JOIN production_processes p ON p.id=i.process_id
   WHERE jkc_manage_department(d.id) AND jkc_incident_read(i.id) AND (dept IS NULL OR d.id=dept)
    AND ((coalesce(i.occurred_at,i.created_at)>=since AND coalesce(i.occurred_at,i.created_at)<until_time)
     OR EXISTS(SELECT 1 FROM incident_occurrences o WHERE o.incident_id=i.id AND o.occurred_at>=since AND o.occurred_at<until_time))
  ) t;
 ELSE RAISE EXCEPTION 'JKC_INVALID'; END IF;
END $$;
REVOKE ALL ON FUNCTION jkc_course_requested_time(),jkc_manage_department(uuid),jkc_report_departments(),jkc_report_rows(text,uuid,timestamptz,timestamptz,timestamptz) FROM PUBLIC;
