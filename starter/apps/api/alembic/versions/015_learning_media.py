from pathlib import Path
from alembic import op

revision = "015"
down_revision = "014"


def definition(conn, signature):
    return conn.execute("SELECT pg_get_functiondef(%s::regprocedure)", (signature,)).fetchone()[0]


def replace(source, old, new):
    assert old in source, old
    return source.replace(old, new)


def original(name, filename="006_training.sql"):
    source = Path(__file__).with_name(filename).read_text(encoding="utf-8")
    start = source.index("CREATE", source.index("FUNCTION " + name) - 30)
    return source[start : source.index("$$;", start) + 3].replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION", 1)


def upgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))
    workflow = definition(conn, "jkc_course_workflow(text,jsonb,text)")
    workflow = replace(workflow, "assigned uuid;", "assigned uuid; kept uuid[]:='{}'; lid uuid; legacy boolean;")
    workflow = replace(
        workflow,
        "DELETE FROM lessons WHERE course_version_id=v.id;",
        "legacy:=NOT EXISTS(SELECT 1 FROM jsonb_array_elements(payload->'lessons') x WHERE x->>'id' IS NOT NULL); UPDATE lessons SET order_no=-order_no WHERE course_version_id=v.id;",
    )
    workflow = replace(
        workflow,
        "INSERT INTO lessons(course_version_id,title,body,order_no) VALUES(v.id,lesson->>'title',lesson->'body',pos);",
        """
    lid:=(lesson->>'id')::uuid;
    IF lid IS NULL AND legacy THEN SELECT id INTO lid FROM lessons WHERE course_version_id=v.id AND order_no=-pos; END IF;
    IF lid IS NOT NULL THEN
     IF lid=ANY(kept) OR NOT EXISTS(SELECT 1 FROM lessons WHERE id=lid AND course_version_id=v.id) THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;
     UPDATE lessons SET title=lesson->>'title',body=lesson->'body',order_no=pos,duration_minutes=coalesce((lesson->>'duration_minutes')::integer,0) WHERE id=lid;
    ELSE INSERT INTO lessons(course_version_id,title,body,order_no,duration_minutes) VALUES(v.id,lesson->>'title',lesson->'body',pos,coalesce((lesson->>'duration_minutes')::integer,0)) RETURNING id INTO lid; END IF;
    kept:=array_append(kept,lid);""",
    )
    marker = "   pos:=0;\n   FOR question"
    workflow = replace(
        workflow,
        marker,
        "   UPDATE training_assets SET deleted_at=now() WHERE course_version_id=v.id AND NOT(lesson_id=ANY(kept)) AND deleted_at IS NULL;\n   DELETE FROM lessons WHERE course_version_id=v.id AND NOT(id=ANY(kept));\n"
        + marker,
    )
    workflow = replace(
        workflow,
        "INSERT INTO lessons(course_version_id,title,body,order_no) SELECT assigned,title,body,order_no FROM lessons WHERE course_version_id=v.id;",
        """INSERT INTO lessons(course_version_id,title,body,order_no,duration_minutes) SELECT assigned,title,body,order_no,duration_minutes FROM lessons WHERE course_version_id=v.id;
   INSERT INTO training_assets(course_version_id,lesson_id,filename,storage_key,mime_type,byte_size,sha256,uploaded_by)
    SELECT assigned,n.id,a.filename,a.storage_key,a.mime_type,a.byte_size,a.sha256,actor FROM training_assets a JOIN lessons old ON old.id=a.lesson_id JOIN lessons n ON n.course_version_id=assigned AND n.order_no=old.order_no WHERE a.course_version_id=v.id AND a.deleted_at IS NULL;""",
    )
    workflow = replace(
        workflow,
        "INSERT INTO course_assignments(course_version_id,user_id,due_at) VALUES(v.id,member,(payload->>'due_at')::timestamptz)",
        "INSERT INTO course_assignments(course_version_id,user_id,due_at,starts_at) VALUES(v.id,member,(payload->>'due_at')::timestamptz,(payload->>'starts_at')::timestamptz)",
    )
    workflow = replace(
        workflow,
        "IF action='create' THEN",
        "IF action='assign' AND payload->>'starts_at' IS NOT NULL AND payload->>'due_at' IS NOT NULL AND (payload->>'starts_at')::timestamptz>(payload->>'due_at')::timestamptz THEN RAISE EXCEPTION 'JKC_INVALID'; END IF;\n IF action='create' THEN",
    )
    conn.execute(workflow)
    submit = definition(conn, "jkc_submit_quiz(uuid,jsonb,text)")
    submit = replace(
        submit,
        "IF a.completed_at IS NOT NULL",
        "IF a.starts_at>now() THEN RAISE EXCEPTION 'JKC_CONFLICT'; END IF;\n IF a.completed_at IS NOT NULL",
    )
    conn.execute(submit)
    status = definition(conn, "jkc_training_status(uuid)")
    conn.execute(replace(status, "WHEN a.due_at<now()", "WHEN a.starts_at>now() THEN 'SCHEDULED' WHEN a.due_at<now()"))


def downgrade():
    conn = op.get_bind().connection.driver_connection
    for name in ["jkc_course_workflow", "jkc_training_status"]:
        conn.execute(original(name))
    conn.execute(original("jkc_submit_quiz", "008_quiz_after_pass.sql"))
    conn.execute(Path(__file__).with_name("015_down.sql").read_text(encoding="utf-8"))
