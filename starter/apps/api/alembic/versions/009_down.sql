DROP TRIGGER notify_reading ON reading_assignments;
DROP TRIGGER notify_learning ON course_assignments;
DROP TRIGGER notify_review ON approvals;
DROP TRIGGER notify_content_result ON content_versions;
DROP TRIGGER notify_course ON course_versions;
DROP FUNCTION jkc_notification_event();
DROP FUNCTION jkc_refresh_due_notifications();
DROP FUNCTION jkc_notify(uuid,text,text,uuid,text,text,text);
DROP POLICY notification_select ON notifications;
DROP POLICY notification_read ON notifications;
-- Remain fail-closed even if an operator downgrades before re-provisioning runtime grants.
DROP FUNCTION jkc_notification_visible(text,uuid,text);
-- Keep messages and read timestamps; only remove feature metadata on rollback.
DROP INDEX uq_notification_event;
DROP INDEX idx_notification_feed;
ALTER TABLE notifications DROP COLUMN source_kind, DROP COLUMN source_id, DROP COLUMN event_key;
