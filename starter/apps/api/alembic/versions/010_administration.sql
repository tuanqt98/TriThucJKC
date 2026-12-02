-- Narrow administration functions. No additional raw table UPDATE/DELETE grants.
ALTER TABLE users ADD COLUMN admin_revision integer NOT NULL DEFAULT 1;
ALTER TABLE departments ADD COLUMN admin_revision integer NOT NULL DEFAULT 1;
CREATE FUNCTION jkc_admin_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN NEW.admin_revision:=OLD.admin_revision+1; RETURN NEW; END $$;
CREATE TRIGGER user_admin_revision BEFORE UPDATE OF username,employee_code,full_name,department_id,is_active ON users
 FOR EACH ROW EXECUTE FUNCTION jkc_admin_revision();
CREATE TRIGGER department_admin_revision BEFORE UPDATE OF code,name,parent_id,active ON departments
 FOR EACH ROW EXECUTE FUNCTION jkc_admin_revision();
CREATE FUNCTION jkc_admin_role_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN UPDATE users SET admin_revision=admin_revision+1 WHERE id=OLD.user_id; END IF;
 IF TG_OP<>'DELETE' AND (TG_OP='INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
  UPDATE users SET admin_revision=admin_revision+1 WHERE id=NEW.user_id;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER user_role_admin_revision AFTER INSERT OR UPDATE OR DELETE ON user_roles
 FOR EACH ROW EXECUTE FUNCTION jkc_admin_role_revision();
REVOKE ALL ON FUNCTION jkc_admin_role_revision() FROM PUBLIC;

CREATE FUNCTION jkc_admin_department_available(dept uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT jkc_tech_admin() THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 PERFORM pg_advisory_xact_lock(710010);
 PERFORM 1 FROM departments WHERE id=dept AND active FOR SHARE;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION jkc_admin_department_available(uuid) FROM PUBLIC;

CREATE FUNCTION jkc_admin_users(query text, department uuid, state text, page_number integer, page_size integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF NOT jkc_tech_admin() THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 IF page_number<1 OR page_size NOT BETWEEN 1 AND 100 OR length(query)>150 OR state NOT IN ('all','active','inactive') THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
 WITH matching AS (
  SELECT u.id,u.username,u.employee_code,u.full_name,u.department_id,d.name AS department_name,u.is_active,
   u.must_change_password,u.created_at,u.admin_revision AS revision,
   (u.id<>jkc_user() AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code IN ('HR','TECH_ADMIN'))) AS can_manage,
   coalesce((SELECT jsonb_agg(jsonb_build_object('code',r.code,'name',r.name,'scope_department_id',ur.scope_department_id,'scope_name',sd.name) ORDER BY r.code,sd.name)
    FROM user_roles ur JOIN roles r ON r.id=ur.role_id LEFT JOIN departments sd ON sd.id=ur.scope_department_id WHERE ur.user_id=u.id),'[]') AS roles
  FROM users u LEFT JOIN departments d ON d.id=u.department_id
  WHERE (department IS NULL OR u.department_id=department)
   AND (state='all' OR u.is_active=(state='active'))
   AND (query='' OR strpos(lower(coalesce(u.username,'')),lower(query))>0 OR strpos(lower(u.full_name),lower(query))>0 OR strpos(lower(u.employee_code),lower(query))>0)
 ), paged AS (SELECT * FROM matching ORDER BY full_name,id LIMIT page_size OFFSET (page_number::bigint-1)*page_size)
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.full_name,p.id) FROM paged p),'[]'),
  'total',(SELECT count(*) FROM matching),'page',page_number,'pageSize',page_size,
  'summary',(SELECT jsonb_build_object('total',count(*),'active',count(*) FILTER(WHERE is_active),'inactive',count(*) FILTER(WHERE NOT is_active)) FROM users)) INTO result;
 RETURN result;
END $$;

CREATE FUNCTION jkc_admin_catalog() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT jkc_tech_admin() THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 RETURN jsonb_build_object(
  'departments',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.name,t.id) FROM (
   SELECT d.id,d.code,d.name,d.parent_id,p.name AS parent_name,d.active,d.admin_revision AS revision,
    (SELECT count(*) FROM users u WHERE u.department_id=d.id) AS member_count,
    (SELECT count(*) FROM users u WHERE u.department_id=d.id AND u.is_active) AS active_member_count
   FROM departments d LEFT JOIN departments p ON p.id=d.parent_id) t),'[]'),
  'roles',coalesce((SELECT jsonb_agg(jsonb_build_object('code',r.code,'name',r.name,'operator_only',r.code IN ('TECH_ADMIN','HR')) ORDER BY r.code)
   FROM roles r WHERE r.code IN ('EMPLOYEE','DEPARTMENT_HEAD','TECH_ADMIN','HR')),'[]'));
END $$;

CREATE FUNCTION jkc_admin_user_update(target uuid,payload jsonb,req text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE account users; dept uuid; scope uuid; scopes uuid[]; previous_scopes uuid[]; auth_changed boolean;
BEGIN
 IF NOT jkc_tech_admin() THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 -- Shared with department edits; prevent cross-table races and opposite-order role/user locks.
 PERFORM pg_advisory_xact_lock(710010);
 SELECT * INTO account FROM users WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
 IF target=jkc_user() OR EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=target AND r.code IN ('HR','TECH_ADMIN')) THEN
  RAISE EXCEPTION 'JKC_PROTECTED_ACCOUNT';
 END IF;
 IF account.admin_revision IS DISTINCT FROM (payload->>'revision')::integer THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(payload) k WHERE k NOT IN ('revision','full_name','employee_code','department_id','is_active','head_departments','reason'))
  OR length(trim(coalesce(payload->>'full_name',''))) NOT BETWEEN 2 AND 150
  OR length(trim(coalesce(payload->>'employee_code',''))) NOT BETWEEN 1 AND 50
  OR length(trim(coalesce(payload->>'reason',''))) NOT BETWEEN 8 AND 500
  OR jsonb_typeof(payload->'is_active') IS DISTINCT FROM 'boolean'
  OR jsonb_typeof(payload->'head_departments') IS DISTINCT FROM 'array'
  OR jsonb_array_length(payload->'head_departments')>100 THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
 dept:=(payload->>'department_id')::uuid;
 PERFORM 1 FROM departments WHERE id=dept AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
 SELECT coalesce(array_agg(DISTINCT value::uuid ORDER BY value::uuid),'{}'::uuid[]) INTO scopes FROM jsonb_array_elements_text(payload->'head_departments');
 IF EXISTS(SELECT 1 FROM unnest(scopes) s WHERE s IS NULL OR NOT EXISTS(SELECT 1 FROM departments d WHERE d.id=s AND d.active)) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
 SELECT coalesce(array_agg(DISTINCT ur.scope_department_id ORDER BY ur.scope_department_id),'{}'::uuid[]) INTO previous_scopes
  FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=target AND r.code='DEPARTMENT_HEAD';
 auth_changed:=account.department_id IS DISTINCT FROM dept OR account.is_active IS DISTINCT FROM (payload->>'is_active')::boolean OR scopes IS DISTINCT FROM previous_scopes;
 UPDATE users SET full_name=trim(payload->>'full_name'),employee_code=trim(payload->>'employee_code'),department_id=dept,
  is_active=(payload->>'is_active')::boolean,token_version=token_version+CASE WHEN auth_changed THEN 1 ELSE 0 END WHERE id=target;
 IF scopes IS DISTINCT FROM previous_scopes THEN
  DELETE FROM user_roles ur USING roles r WHERE ur.role_id=r.id AND ur.user_id=target AND r.code='DEPARTMENT_HEAD';
  FOREACH scope IN ARRAY scopes LOOP
   INSERT INTO user_roles(user_id,role_id,scope_department_id) SELECT target,id,scope FROM roles WHERE code='DEPARTMENT_HEAD';
  END LOOP;
 END IF;
 INSERT INTO user_roles(user_id,role_id) SELECT target,id FROM roles WHERE code='EMPLOYEE' ON CONFLICT DO NOTHING;
 IF auth_changed THEN
  UPDATE sessions SET revoked_at=now() WHERE user_id=target AND revoked_at IS NULL;
  UPDATE password_resets SET used_at=now() WHERE user_id=target AND used_at IS NULL;
 END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,old_data,new_data,request_id) VALUES
  (jkc_user(),'USER_ADMIN_UPDATED','user',target,
   jsonb_build_object('department_id',account.department_id,'is_active',account.is_active,'head_departments',previous_scopes),
   jsonb_build_object('department_id',dept,'is_active',(payload->>'is_active')::boolean,'head_departments',scopes,'reason',trim(payload->>'reason'),'sessions_revoked',auth_changed),req);
 RETURN jsonb_build_object('message','Đã cập nhật tài khoản.','sessions_revoked',auth_changed,
  'revision',(SELECT admin_revision FROM users WHERE id=target));
END $$;

CREATE FUNCTION jkc_admin_department_save(target uuid,payload jsonb,req text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE department_row departments; parent uuid; result departments;
BEGIN
 IF NOT jkc_tech_admin() THEN RAISE EXCEPTION 'JKC_FORBIDDEN'; END IF;
 PERFORM pg_advisory_xact_lock(710010);
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(payload) k WHERE k NOT IN ('revision','code','name','parent_id','active','reason'))
  OR coalesce(payload->>'code','') !~ '^[A-Z0-9][A-Z0-9_-]{1,29}$'
  OR length(trim(coalesce(payload->>'name',''))) NOT BETWEEN 2 AND 150
  OR length(trim(coalesce(payload->>'reason',''))) NOT BETWEEN 8 AND 500
  OR jsonb_typeof(payload->'active') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
 parent:=(payload->>'parent_id')::uuid;
 IF target IS NOT NULL THEN
  SELECT * INTO department_row FROM departments WHERE id=target FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'JKC_NOT_FOUND'; END IF;
  IF department_row.admin_revision IS DISTINCT FROM (payload->>'revision')::integer THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;
 END IF;
 IF parent IS NOT NULL THEN
  IF parent=target OR NOT EXISTS(SELECT 1 FROM departments WHERE id=parent AND active) OR EXISTS(
   WITH RECURSIVE ancestors AS (SELECT id,parent_id FROM departments WHERE id=parent
    UNION SELECT d.id,d.parent_id FROM departments d JOIN ancestors a ON a.parent_id=d.id)
   SELECT 1 FROM ancestors WHERE id=target) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
 END IF;
 IF target IS NOT NULL AND NOT (payload->>'active')::boolean AND
  (EXISTS(SELECT 1 FROM users WHERE department_id=target AND is_active)
   OR EXISTS(SELECT 1 FROM departments WHERE parent_id=target AND active)
   OR EXISTS(SELECT 1 FROM user_roles ur JOIN users u ON u.id=ur.user_id WHERE ur.scope_department_id=target AND u.is_active)) THEN
  RAISE EXCEPTION 'JKC_DEPARTMENT_IN_USE';
 END IF;
 IF target IS NULL THEN
  INSERT INTO departments(code,name,parent_id,active) VALUES(payload->>'code',trim(payload->>'name'),parent,(payload->>'active')::boolean) RETURNING * INTO result;
 ELSE
  UPDATE departments SET code=payload->>'code',name=trim(payload->>'name'),parent_id=parent,active=(payload->>'active')::boolean WHERE id=target RETURNING * INTO result;
 END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,new_data,request_id) VALUES
  (jkc_user(),CASE WHEN target IS NULL THEN 'DEPARTMENT_CREATED' ELSE 'DEPARTMENT_UPDATED' END,'department',result.id,
   jsonb_build_object('code',result.code,'name',result.name,'parent_id',result.parent_id,'active',result.active,'reason',trim(payload->>'reason')),req);
 RETURN jsonb_build_object('message','Đã lưu phòng ban.','id',result.id,'revision',result.admin_revision);
END $$;
REVOKE ALL ON FUNCTION jkc_admin_users(text,uuid,text,integer,integer),jkc_admin_catalog(),
 jkc_admin_user_update(uuid,jsonb,text),jkc_admin_department_save(uuid,jsonb,text) FROM PUBLIC;
