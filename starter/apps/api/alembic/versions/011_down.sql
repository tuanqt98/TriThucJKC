DROP FUNCTION jkc_content_metadata(uuid,jsonb);
DROP FUNCTION jkc_remove_draft_attachment(uuid,integer,text);
DROP POLICY attachment_read ON attachments;
DROP POLICY attachment_insert ON attachments;
-- Keep soft-deleted rows excluded after rollback; otherwise old source would expose removed files.
CREATE POLICY attachment_read ON attachments FOR SELECT USING(deleted_at IS NULL AND jkc_version_read(content_version_id));
CREATE POLICY attachment_insert ON attachments FOR INSERT WITH CHECK(deleted_at IS NULL AND uploaded_by=jkc_user() AND EXISTS(
 SELECT 1 FROM content_versions v JOIN contents c ON c.id=v.content_id WHERE v.id=content_version_id AND v.status='DRAFT' AND c.creator_id=jkc_user() AND c.archived_at IS NULL));
ALTER TABLE attachments DROP COLUMN section_key;
-- Retain deleted_at to preserve removed-file state and backups, including across downgrade/re-upgrade.
ALTER TABLE content_versions DROP COLUMN category_id,DROP COLUMN section_order,DROP COLUMN change_note;
