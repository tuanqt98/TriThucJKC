"""Explicit application super administrator; technical admins retain their existing scope."""

from alembic import op

revision = "016"
down_revision = "015"

# Reversible changes to the definitions installed by the preceding migrations.
PATCHES = [
    ("jkc_admin_catalog()", "('TECH_ADMIN','HR')", "('TECH_ADMIN','HR','SUPER_ADMIN')"),
    (
        "jkc_admin_catalog()",
        "('EMPLOYEE','DEPARTMENT_HEAD','TECH_ADMIN','HR')",
        "('EMPLOYEE','DEPARTMENT_HEAD','TECH_ADMIN','HR','SUPER_ADMIN')",
    ),
    ("jkc_head(uuid)", "SELECT EXISTS", "SELECT jkc_super_admin() OR EXISTS"),
    ("jkc_tech_admin()", "SELECT EXISTS", "SELECT jkc_super_admin() OR EXISTS"),
    ("jkc_hr(uuid,boolean)", "SELECT EXISTS", "SELECT jkc_super_admin() OR EXISTS"),
    ("jkc_acl_for(uuid,uuid)", "(c.visibility='COMPANY'", "(jkc_super_admin(actor) OR c.visibility='COMPANY'"),
    ("jkc_version_read(uuid)", "AND ((c.creator_id=jkc_user())", "AND (jkc_super_admin() OR (c.creator_id=jkc_user())"),
    ("jkc_incident_read(uuid)", "(i.reporter_id=u.id OR", "(jkc_super_admin() OR i.reporter_id=u.id OR"),
    ("jkc_content_workspace()", "c.creator_id=jkc_user()", "(c.creator_id=jkc_user() OR jkc_super_admin())"),
    (
        "jkc_content_workflow(text,jsonb,text)",
        "(c.creator_id=actor OR jkc_review(cid))",
        "(c.creator_id=actor OR jkc_review(cid) OR jkc_super_admin())",
    ),
    ("jkc_content_workflow(text,jsonb,text)", "AND c.creator_id<>actor THEN", "AND c.creator_id<>actor AND NOT jkc_super_admin() THEN"),
    ("jkc_content_workflow(text,jsonb,text)", "a.assigned_user_id<>actor)", "a.assigned_user_id<>actor AND NOT jkc_super_admin())"),
    ("jkc_course_workspace()", "c.created_by=jkc_user()", "(c.created_by=jkc_user() OR jkc_super_admin())"),
    ("jkc_course_workflow(text,jsonb,text)", "AND c.created_by<>actor THEN", "AND c.created_by<>actor AND NOT jkc_super_admin() THEN"),
    ("jkc_training_asset_read(uuid)", "(c.created_by=u.id OR", "(jkc_super_admin() OR c.created_by=u.id OR"),
    (
        "jkc_training_asset_write(text,jsonb,text)",
        "c.created_by IS DISTINCT FROM jkc_user()",
        "(c.created_by IS DISTINCT FROM jkc_user() AND NOT jkc_super_admin())",
    ),
    (
        "jkc_remove_draft_attachment(uuid,integer,text)",
        "doc.creator_id IS DISTINCT FROM jkc_user()",
        "(doc.creator_id IS DISTINCT FROM jkc_user() AND NOT jkc_super_admin())",
    ),
    ("jkc_incident_workflow(text,jsonb,text)", "(rec.reporter_id=actor)", "(rec.reporter_id=actor OR jkc_super_admin())"),
    ("jkc_incident_workflow(text,jsonb,text)", "IF i.reporter_id<>actor THEN", "IF i.reporter_id<>actor AND NOT jkc_super_admin() THEN"),
    (
        "jkc_admin_users(text,uuid,text,integer,integer)",
        "r.code IN ('HR','TECH_ADMIN')",
        "(r.code='SUPER_ADMIN' OR (r.code IN ('HR','TECH_ADMIN') AND NOT jkc_super_admin()))",
    ),
    (
        "jkc_admin_user_update(uuid,jsonb,text)",
        "r.code IN ('HR','TECH_ADMIN')",
        "(r.code='SUPER_ADMIN' OR (r.code IN ('HR','TECH_ADMIN') AND NOT jkc_super_admin()))",
    ),
]
READ_TABLES = (
    "contents courses course_versions lessons quiz_questions quiz_options reading_acks lesson_progress quiz_attempts quiz_responses".split()
)


def patch(conn, reverse=False):
    for signature, old, new in reversed(PATCHES) if reverse else PATCHES:
        source = conn.execute("SELECT pg_get_functiondef(%s::regprocedure)", (signature,)).fetchone()[0]
        before, after = (new, old) if reverse else (old, new)
        assert before in source, (signature, before)
        conn.execute(source.replace(before, after))


def upgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute("INSERT INTO roles(code,name) VALUES('SUPER_ADMIN','Quản trị tối cao') ON CONFLICT(code) DO NOTHING")
    conn.execute("""CREATE FUNCTION jkc_super_admin(member uuid DEFAULT jkc_user()) RETURNS boolean
     LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
      SELECT EXISTS(SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
      WHERE u.id=member AND u.is_active AND r.code='SUPER_ADMIN' AND ur.scope_department_id IS NULL)
     $$; REVOKE ALL ON FUNCTION jkc_super_admin(uuid) FROM PUBLIC""")
    patch(conn)
    for table in READ_TABLES:
        conn.execute(f"CREATE POLICY super_admin_read ON {table} FOR SELECT USING(jkc_super_admin())")
    conn.execute("""CREATE POLICY super_admin_attachment_insert ON attachments FOR INSERT WITH CHECK(
     jkc_super_admin() AND uploaded_by=jkc_user() AND deleted_at IS NULL AND section_key IS NULL AND EXISTS(
      SELECT 1 FROM content_versions v JOIN contents c ON c.id=v.content_id WHERE v.id=content_version_id AND v.status='DRAFT' AND c.archived_at IS NULL))""")


def downgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute("DROP POLICY super_admin_attachment_insert ON attachments")
    for table in READ_TABLES:
        conn.execute(f"DROP POLICY super_admin_read ON {table}")
    patch(conn, reverse=True)
    conn.execute("DROP FUNCTION jkc_super_admin(uuid)")
    # Preserve operator grants and their audit trail. Without the helper this role confers no privilege.
