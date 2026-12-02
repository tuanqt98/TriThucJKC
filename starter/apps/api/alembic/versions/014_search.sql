CREATE FUNCTION jkc_search_fold(value text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=public,pg_temp AS $$
 SELECT lower(translate(regexp_replace(normalize(coalesce(value,''),NFD),'[\u0300-\u036f]','','g'),'đĐ','dD'))
$$;
ALTER TABLE content_versions ADD COLUMN search_text text GENERATED ALWAYS AS (jkc_search_fold(coalesce(title,'')||' '||body::text)) STORED,
 ADD COLUMN equipment_id uuid REFERENCES equipment(id);
CREATE INDEX version_search_trgm ON content_versions USING gin(search_text gin_trgm_ops) WHERE status='APPROVED';
CREATE INDEX version_equipment ON content_versions(equipment_id) WHERE status='APPROVED';
CREATE INDEX content_code_search ON contents USING gin(jkc_search_fold(code) gin_trgm_ops);
CREATE INDEX version_legacy_title ON content_versions(content_id) WHERE title IS NULL;
CREATE TABLE version_tags(version_id uuid REFERENCES content_versions(id),tag_id uuid REFERENCES tags(id),PRIMARY KEY(version_id,tag_id));
INSERT INTO version_tags SELECT v.id,t.tag_id FROM content_versions v JOIN content_tags t ON t.content_id=v.content_id;
CREATE INDEX version_tag_lookup ON version_tags(tag_id,version_id);
ALTER TABLE version_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY version_tag_read ON version_tags FOR SELECT USING(jkc_version_read(version_id));
CREATE FUNCTION jkc_version_tag_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM content_versions WHERE id=OLD.version_id AND status<>'DRAFT') THEN RAISE EXCEPTION 'Published classification is immutable'; END IF;
 IF EXISTS(SELECT 1 FROM content_versions WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.version_id ELSE NEW.version_id END AND status<>'DRAFT') THEN RAISE EXCEPTION 'Published classification is immutable'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER version_tag_guard BEFORE INSERT OR UPDATE OR DELETE ON version_tags FOR EACH ROW EXECUTE FUNCTION jkc_version_tag_guard();
CREATE FUNCTION jkc_content_labels(vid uuid,payload jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v content_versions; eq uuid;
BEGIN
 SELECT * INTO v FROM content_versions WHERE id=vid FOR UPDATE;
 IF v.status<>'DRAFT' THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 IF payload ? 'equipment_id' THEN
  eq:=(payload->>'equipment_id')::uuid;
  IF eq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM equipment WHERE id=eq AND (v.process_id IS NULL OR process_id IS NULL OR process_id=v.process_id)) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  UPDATE content_versions SET equipment_id=eq WHERE id=vid;
 END IF;
 IF payload ? 'tag_ids' THEN
  IF jsonb_typeof(payload->'tag_ids')<>'array' OR jsonb_array_length(payload->'tag_ids')>20 OR EXISTS(
   SELECT 1 FROM jsonb_array_elements_text(payload->'tag_ids') x WHERE NOT EXISTS(SELECT 1 FROM tags WHERE id=x::uuid)) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  DELETE FROM version_tags WHERE version_id=vid;
  INSERT INTO version_tags SELECT vid,value::uuid FROM jsonb_array_elements_text(payload->'tag_ids') ON CONFLICT DO NOTHING;
 END IF;
 -- New versions inherit classification without changing published metadata.
 IF v.version_number>1 AND v.revision=1 AND NOT(payload ? 'tag_ids') THEN
  INSERT INTO version_tags SELECT vid,t.tag_id FROM version_tags t JOIN content_versions p ON p.id=t.version_id WHERE p.content_id=v.content_id AND p.version_number=v.version_number-1 ON CONFLICT DO NOTHING;
 END IF;
 IF v.version_number>1 AND v.revision=1 AND NOT(payload ? 'equipment_id') THEN
  UPDATE content_versions n SET equipment_id=p.equipment_id FROM content_versions p WHERE n.id=vid AND p.content_id=v.content_id AND p.version_number=v.version_number-1;
 END IF;
END $$;
CREATE FUNCTION jkc_taxonomy_create(kind text,payload jsonb,req text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result uuid;
BEGIN
 IF NOT jkc_tech_admin() THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 IF kind='tag' THEN
  IF length(trim(payload->>'label')) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  INSERT INTO tags(label,slug) VALUES(trim(payload->>'label'),jkc_search_fold(trim(payload->>'label'))) ON CONFLICT(slug) DO UPDATE SET label=tags.label RETURNING id INTO result;
 ELSIF kind='equipment' THEN
  IF length(trim(payload->>'name')) NOT BETWEEN 1 AND 150 OR length(trim(payload->>'code')) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
  INSERT INTO equipment(code,name,process_id) VALUES(upper(trim(payload->>'code')),trim(payload->>'name'),(payload->>'process_id')::uuid) ON CONFLICT(code) DO NOTHING RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 ELSE RAISE EXCEPTION 'JKC_INVALID'; END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,request_id) VALUES(jkc_user(),'CATALOG_CREATED',kind,result,req);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION jkc_content_labels(uuid,jsonb),jkc_taxonomy_create(text,jsonb,text) FROM PUBLIC;
