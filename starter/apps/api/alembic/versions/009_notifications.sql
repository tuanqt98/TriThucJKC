-- Transactional in-app notifications. No email, browser push or external delivery.
ALTER TABLE notifications ADD COLUMN source_kind text, ADD COLUMN source_id uuid, ADD COLUMN event_key text;
CREATE UNIQUE INDEX uq_notification_event ON notifications(user_id,event_key);
CREATE INDEX idx_notification_feed ON notifications(user_id,created_at DESC,id DESC);

-- Re-check resource access at read time, including after role/department changes.
CREATE FUNCTION jkc_notification_visible(kind text, source uuid, event_type text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM users WHERE id=jkc_user() AND is_active) AND CASE kind
 WHEN 'reading' THEN EXISTS(
  SELECT 1 FROM reading_assignments a JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id
  WHERE a.id=source AND a.user_id=jkc_user() AND v.status='APPROVED' AND c.current_published_version_id=v.id
   AND jkc_acl_for(c.id,jkc_user()) AND (event_type='READING_ASSIGNED' OR NOT EXISTS(SELECT 1 FROM reading_acks k WHERE k.assignment_id=a.id))
   AND (event_type<>'READING_DUE_SOON' OR a.due_at BETWEEN now() AND now()+interval '24 hours')
   AND (event_type<>'READING_OVERDUE' OR a.due_at<now()))
 WHEN 'learning' THEN EXISTS(
  SELECT 1 FROM course_assignments a JOIN course_versions v ON v.id=a.course_version_id
  WHERE a.id=source AND a.user_id=jkc_user() AND v.status='APPROVED' AND (event_type='LEARNING_ASSIGNED' OR a.completed_at IS NULL)
   AND (event_type<>'LEARNING_DUE_SOON' OR a.due_at BETWEEN now() AND now()+interval '24 hours')
   AND (event_type<>'LEARNING_OVERDUE' OR a.due_at<now()))
 WHEN 'content' THEN EXISTS(
  SELECT 1 FROM content_versions v JOIN contents c ON c.id=v.content_id
  WHERE v.id=source AND c.archived_at IS NULL AND (c.creator_id=jkc_user() OR
   (event_type='CONTENT_REVIEW' AND v.status='PENDING' AND jkc_review(c.id) AND EXISTS(
    SELECT 1 FROM approvals a WHERE a.version_id=v.id AND a.status='PENDING' AND (a.assigned_user_id IS NULL OR a.assigned_user_id=jkc_user())))))
 WHEN 'course' THEN EXISTS(
  SELECT 1 FROM course_versions v JOIN courses c ON c.id=v.course_id
  WHERE v.id=source AND (c.created_by=jkc_user() OR (event_type='COURSE_REVIEW' AND v.status='PENDING'
   AND jkc_head(c.owner_department_id) AND c.created_by<>jkc_user())))
 ELSE false END
$$;
REVOKE ALL ON FUNCTION jkc_notification_visible(text,uuid,text) FROM PUBLIC;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_select ON notifications FOR SELECT USING
 (user_id=jkc_user() AND jkc_notification_visible(source_kind,source_id,type));
CREATE POLICY notification_read ON notifications FOR UPDATE USING
 (user_id=jkc_user() AND jkc_notification_visible(source_kind,source_id,type))
 WITH CHECK (user_id=jkc_user() AND jkc_notification_visible(source_kind,source_id,type));

-- Helpers are trigger/worker only; runtime cannot choose arbitrary recipients or payloads.
CREATE FUNCTION jkc_notify(recipient uuid, event_type text, kind text, source uuid, key text, heading text, link text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 INSERT INTO notifications(user_id,type,source_kind,source_id,event_key,payload)
 SELECT recipient,event_type,kind,source,key,jsonb_build_object('title',heading,'href',link,'description',
  CASE kind
   WHEN 'reading' THEN (SELECT coalesce(v.title,c.title) FROM reading_assignments a JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id WHERE a.id=source)
   WHEN 'learning' THEN (SELECT c.title FROM course_assignments a JOIN course_versions v ON v.id=a.course_version_id JOIN courses c ON c.id=v.course_id WHERE a.id=source)
   WHEN 'content' THEN (SELECT coalesce(v.title,c.title) FROM content_versions v JOIN contents c ON c.id=v.content_id WHERE v.id=source)
   WHEN 'course' THEN (SELECT c.title FROM course_versions v JOIN courses c ON c.id=v.course_id WHERE v.id=source)
  END)
 WHERE EXISTS(SELECT 1 FROM users WHERE id=recipient AND is_active)
 ON CONFLICT(user_id,event_key) DO NOTHING
$$;
REVOKE ALL ON FUNCTION jkc_notify(uuid,text,text,uuid,text,text,text) FROM PUBLIC;

CREATE FUNCTION jkc_notification_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c record; recipient uuid; event_type text; heading text;
BEGIN
 IF TG_TABLE_NAME='reading_assignments' THEN
  PERFORM jkc_notify(NEW.user_id,'READING_ASSIGNED','reading',NEW.id,'reading:'||NEW.id,
   'Bạn được giao đọc tài liệu mới','/documents/'||(SELECT content_id FROM content_versions WHERE id=NEW.version_id));
 ELSIF TG_TABLE_NAME='course_assignments' THEN
  PERFORM jkc_notify(NEW.user_id,'LEARNING_ASSIGNED','learning',NEW.id,'learning:'||NEW.id,
   'Bạn được giao khóa học mới','/learning/'||NEW.id);
 ELSIF TG_TABLE_NAME='approvals' AND NEW.status='PENDING' THEN
  SELECT contents.* INTO c FROM contents JOIN content_versions v ON v.content_id=contents.id WHERE v.id=NEW.version_id;
  FOR recipient IN
   SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
   WHERE u.is_active AND u.id<>c.creator_id AND jkc_acl_for(c.id,u.id)
    AND (NEW.assigned_user_id IS NULL OR NEW.assigned_user_id=u.id) AND
    ((c.kind='ARTICLE' AND r.code='DEPARTMENT_HEAD' AND ur.scope_department_id=c.owner_department_id) OR
     (c.kind='DOCUMENT' AND r.code='HR' AND (ur.scope_department_id IS NULL OR
       (c.visibility<>'COMPANY' AND ur.scope_department_id=c.owner_department_id))))
  LOOP
   PERFORM jkc_notify(recipient,'CONTENT_REVIEW','content',NEW.version_id,'content-review:'||NEW.id,
    'Có nội dung đang chờ bạn duyệt','/approvals');
  END LOOP;
 ELSIF TG_TABLE_NAME='content_versions' THEN
  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('APPROVED','CHANGES_REQUESTED','REJECTED') THEN
   SELECT * INTO c FROM contents WHERE id=NEW.content_id;
   event_type:=CASE NEW.status WHEN 'APPROVED' THEN 'CONTENT_APPROVED' WHEN 'CHANGES_REQUESTED' THEN 'CONTENT_CHANGES' ELSE 'CONTENT_REJECTED' END;
   heading:=CASE NEW.status WHEN 'APPROVED' THEN 'Nội dung của bạn đã được duyệt' WHEN 'CHANGES_REQUESTED' THEN 'Nội dung của bạn cần chỉnh sửa' ELSE 'Nội dung của bạn bị từ chối' END;
   PERFORM jkc_notify(c.creator_id,event_type,'content',NEW.id,event_type||':'||NEW.id,heading,
    CASE WHEN c.kind='ARTICLE' THEN '/knowledge/mine' ELSE '/workspace' END);
  END IF;
 ELSIF TG_TABLE_NAME='course_versions' THEN
  SELECT * INTO c FROM courses WHERE id=NEW.course_id;
  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status='PENDING' THEN
   FOR recipient IN SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
    WHERE u.is_active AND u.id<>c.created_by AND r.code='DEPARTMENT_HEAD' AND ur.scope_department_id=c.owner_department_id
   LOOP
    PERFORM jkc_notify(recipient,'COURSE_REVIEW','course',NEW.id,'course-review:'||NEW.id,
     'Có khóa học đang chờ bạn duyệt','/learning/manage');
   END LOOP;
  ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status='APPROVED' THEN
   PERFORM jkc_notify(c.created_by,'COURSE_APPROVED','course',NEW.id,'course-approved:'||NEW.id,
    'Khóa học của bạn đã được duyệt','/learning/manage');
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION jkc_notification_event() FROM PUBLIC;
CREATE TRIGGER notify_reading AFTER INSERT ON reading_assignments FOR EACH ROW EXECUTE FUNCTION jkc_notification_event();
CREATE TRIGGER notify_learning AFTER INSERT ON course_assignments FOR EACH ROW EXECUTE FUNCTION jkc_notification_event();
CREATE TRIGGER notify_review AFTER INSERT OR UPDATE OF assigned_user_id,status ON approvals FOR EACH ROW EXECUTE FUNCTION jkc_notification_event();
CREATE TRIGGER notify_content_result AFTER UPDATE OF status ON content_versions FOR EACH ROW EXECUTE FUNCTION jkc_notification_event();
CREATE TRIGGER notify_course AFTER UPDATE OF status ON course_versions FOR EACH ROW EXECUTE FUNCTION jkc_notification_event();

-- Called by a dedicated service every five minutes; fixed queries, no recipient or clock supplied by callers.
-- One reminder per assignment/deadline and phase, including concurrent worker retries.
CREATE FUNCTION jkc_refresh_due_notifications() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE task_row record; phase text;
BEGIN
 IF NOT pg_try_advisory_xact_lock(709009) THEN RETURN; END IF;
 FOR task_row IN
  SELECT a.id,a.user_id,a.due_at,c.id AS content_id FROM reading_assignments a
  JOIN users u ON u.id=a.user_id AND u.is_active JOIN content_versions v ON v.id=a.version_id
  JOIN contents c ON c.id=v.content_id
  WHERE v.status='APPROVED' AND c.current_published_version_id=v.id AND jkc_acl_for(c.id,a.user_id)
   AND a.due_at<=now()+interval '24 hours' AND NOT EXISTS(SELECT 1 FROM reading_acks k WHERE k.assignment_id=a.id)
 LOOP
  phase:=CASE WHEN task_row.due_at<now() THEN 'OVERDUE' ELSE 'DUE_SOON' END;
  PERFORM jkc_notify(task_row.user_id,'READING_'||phase,'reading',task_row.id,'reading:'||task_row.id||':'||task_row.due_at||':'||phase,
   CASE phase WHEN 'OVERDUE' THEN 'Tài liệu bạn cần đọc đã quá hạn' ELSE 'Tài liệu bạn cần đọc sắp đến hạn' END,'/documents/'||task_row.content_id);
 END LOOP;
 FOR task_row IN
  SELECT a.id,a.user_id,a.due_at FROM course_assignments a JOIN users u ON u.id=a.user_id AND u.is_active
  JOIN course_versions v ON v.id=a.course_version_id
  WHERE v.status='APPROVED' AND a.completed_at IS NULL AND a.due_at<=now()+interval '24 hours'
 LOOP
  phase:=CASE WHEN task_row.due_at<now() THEN 'OVERDUE' ELSE 'DUE_SOON' END;
  PERFORM jkc_notify(task_row.user_id,'LEARNING_'||phase,'learning',task_row.id,'learning:'||task_row.id||':'||task_row.due_at||':'||phase,
   CASE phase WHEN 'OVERDUE' THEN 'Khóa học của bạn đã quá hạn' ELSE 'Khóa học của bạn sắp đến hạn' END,'/learning/'||task_row.id);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION jkc_refresh_due_notifications() FROM PUBLIC;

-- Existing assignments receive an inbox entry as well; original timestamps preserve chronology.
INSERT INTO notifications(user_id,type,source_kind,source_id,event_key,payload,created_at)
 SELECT a.user_id,'READING_ASSIGNED','reading',a.id,'reading:'||a.id,
 jsonb_build_object('title','Bạn được giao đọc tài liệu','href','/documents/'||v.content_id,'description',coalesce(v.title,c.title)),a.created_at
 FROM reading_assignments a JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id
 ON CONFLICT(user_id,event_key) DO NOTHING;
INSERT INTO notifications(user_id,type,source_kind,source_id,event_key,payload,created_at)
 SELECT a.user_id,'LEARNING_ASSIGNED','learning',a.id,'learning:'||a.id,
 jsonb_build_object('title','Bạn được giao khóa học','href','/learning/'||a.id,'description',c.title),a.assigned_at
 FROM course_assignments a JOIN course_versions v ON v.id=a.course_version_id JOIN courses c ON c.id=v.course_id
 ON CONFLICT(user_id,event_key) DO NOTHING;

-- Include pending work that existed before this release, without changing its workflow state.
DO $$
DECLARE pending record;
BEGIN
 FOR pending IN
  SELECT DISTINCT u.id AS recipient,a.id AS approval_id,v.id AS version_id FROM approvals a
  JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id
  CROSS JOIN users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
  WHERE a.status='PENDING' AND v.status='PENDING' AND u.is_active AND u.id<>c.creator_id AND jkc_acl_for(c.id,u.id)
   AND (a.assigned_user_id IS NULL OR a.assigned_user_id=u.id)
   AND ((c.kind='ARTICLE' AND r.code='DEPARTMENT_HEAD' AND ur.scope_department_id=c.owner_department_id)
    OR (c.kind='DOCUMENT' AND r.code='HR' AND (ur.scope_department_id IS NULL OR
      (c.visibility<>'COMPANY' AND ur.scope_department_id=c.owner_department_id))))
 LOOP
  PERFORM jkc_notify(pending.recipient,'CONTENT_REVIEW','content',pending.version_id,'content-review:'||pending.approval_id,
   'Có nội dung đang chờ bạn duyệt','/approvals');
 END LOOP;
 FOR pending IN
  SELECT DISTINCT u.id AS recipient,v.id AS version_id FROM course_versions v JOIN courses c ON c.id=v.course_id
  CROSS JOIN users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
  WHERE v.status='PENDING' AND u.is_active AND u.id<>c.created_by
   AND r.code='DEPARTMENT_HEAD' AND ur.scope_department_id=c.owner_department_id
 LOOP
  PERFORM jkc_notify(pending.recipient,'COURSE_REVIEW','course',pending.version_id,'course-review:'||pending.version_id,
   'Có khóa học đang chờ bạn duyệt','/learning/manage');
 END LOOP;
END $$;
