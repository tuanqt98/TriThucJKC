ALTER TABLE content_versions ADD COLUMN category_id uuid REFERENCES categories(id),
 ADD COLUMN section_order text[] NOT NULL DEFAULT '{}', ADD COLUMN change_note text NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN section_key text, ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
INSERT INTO categories(name,slug) VALUES ('Nội quy chung','doc-general'),('Quy trình','doc-process'),
 ('An toàn','doc-safety'),('Biểu mẫu','doc-form') ON CONFLICT(slug) DO NOTHING;

CREATE FUNCTION jkc_content_metadata(vid uuid,payload jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ver content_versions; ordered text[]; category uuid;
BEGIN
 SELECT * INTO ver FROM content_versions WHERE id=vid FOR UPDATE;
 IF NOT FOUND OR ver.status<>'DRAFT' THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 IF payload ? 'category_id' THEN
  category:=(payload->>'category_id')::uuid;
  IF category IS NOT NULL AND NOT EXISTS(SELECT 1 FROM categories WHERE id=category AND slug IN ('doc-general','doc-process','doc-safety','doc-form')) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  UPDATE content_versions SET category_id=category WHERE id=vid;
 END IF;
 IF payload ? 'effective_at' THEN UPDATE content_versions SET effective_at=(payload->>'effective_at')::timestamptz WHERE id=vid; END IF;
 IF payload ? 'change_note' THEN
  IF length(coalesce(payload->>'change_note',''))>2000 THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  UPDATE content_versions SET change_note=coalesce(payload->>'change_note','') WHERE id=vid;
 END IF;
 IF payload ? 'section_order' THEN
  IF jsonb_typeof(payload->'section_order') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'section_order')>50 THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  SELECT coalesce(array_agg(value ORDER BY ordinal),'{}') INTO ordered FROM jsonb_array_elements_text(payload->'section_order') WITH ORDINALITY AS x(value,ordinal);
  IF cardinality(ordered)<>(SELECT count(*) FROM jsonb_object_keys(ver.body)) OR
   cardinality(ordered)<>(SELECT count(DISTINCT k) FROM unnest(ordered) k) OR
   EXISTS(SELECT 1 FROM unnest(ordered) k WHERE length(trim(k)) NOT BETWEEN 1 AND 200 OR NOT ver.body ? k) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  UPDATE content_versions SET section_order=ordered WHERE id=vid;
 ELSIF cardinality(ver.section_order)>0 AND
  (cardinality(ver.section_order)<>(SELECT count(*) FROM jsonb_object_keys(ver.body)) OR EXISTS(SELECT 1 FROM unnest(ver.section_order) k WHERE NOT ver.body ? k)) THEN
  UPDATE content_versions SET section_order='{}' WHERE id=vid;
 END IF;
 -- A removed/renamed heading cannot silently leave an image bound to a nonexistent section.
 UPDATE attachments SET section_key=NULL WHERE content_version_id=vid AND deleted_at IS NULL AND section_key IS NOT NULL AND NOT ver.body ? section_key;
 IF payload ? 'attachment_sections' THEN
  IF jsonb_typeof(payload->'attachment_sections') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each(payload->'attachment_sections') x LEFT JOIN attachments a ON a.id=x.key::uuid
   WHERE a.id IS NULL OR a.content_version_id<>vid OR a.deleted_at IS NOT NULL OR
    (x.value<>'null'::jsonb AND (jsonb_typeof(x.value)<>'string' OR NOT ver.body ? (x.value#>>'{}') OR a.mime_type NOT IN ('image/png','image/jpeg')))) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  UPDATE attachments a SET section_key=x.value#>>'{}' FROM jsonb_each(payload->'attachment_sections') x WHERE a.id=x.key::uuid AND a.content_version_id=vid AND a.deleted_at IS NULL;
 END IF;
END $$;
REVOKE ALL ON FUNCTION jkc_content_metadata(uuid,jsonb) FROM PUBLIC;

DROP POLICY attachment_read ON attachments;
CREATE POLICY attachment_read ON attachments FOR SELECT USING(deleted_at IS NULL AND jkc_version_read(content_version_id));
DROP POLICY attachment_insert ON attachments;
CREATE POLICY attachment_insert ON attachments FOR INSERT WITH CHECK(deleted_at IS NULL AND section_key IS NULL AND uploaded_by=jkc_user() AND EXISTS(
 SELECT 1 FROM content_versions v JOIN contents c ON c.id=v.content_id WHERE v.id=content_version_id AND v.status='DRAFT' AND c.creator_id=jkc_user() AND c.archived_at IS NULL));

CREATE FUNCTION jkc_remove_draft_attachment(aid uuid,expected_revision integer,req text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE file_row attachments; ver content_versions; doc contents;
BEGIN
 SELECT * INTO file_row FROM attachments WHERE id=aid AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 SELECT c.* INTO doc FROM contents c JOIN content_versions v ON v.content_id=c.id WHERE v.id=file_row.content_version_id FOR UPDATE OF c;
 IF doc.archived_at IS NOT NULL OR doc.creator_id IS DISTINCT FROM jkc_user() OR NOT EXISTS(SELECT 1 FROM users WHERE id=jkc_user() AND is_active) THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 SELECT * INTO ver FROM content_versions WHERE id=file_row.content_version_id FOR UPDATE;
 IF ver.status<>'DRAFT' OR ver.revision IS DISTINCT FROM expected_revision THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 UPDATE attachments SET deleted_at=now(),section_key=NULL WHERE id=aid AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 UPDATE content_versions SET revision=revision+1 WHERE id=ver.id RETURNING * INTO ver;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,request_id) VALUES(jkc_user(),'FILE_REMOVED_FROM_DRAFT','attachment',aid,req);
 RETURN jsonb_build_object('id',doc.id,'version_id',ver.id,'version_number',ver.version_number,'revision',ver.revision,'status',ver.status);
END $$;
REVOKE ALL ON FUNCTION jkc_remove_draft_attachment(uuid,integer,text) FROM PUBLIC;
