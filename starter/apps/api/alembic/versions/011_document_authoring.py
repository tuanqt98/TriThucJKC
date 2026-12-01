"""Extend the immutable 007 workflow without changing baseline migrations."""

from pathlib import Path
from alembic import op

revision = "011"
down_revision = "010"


def previous(name):
    source = Path(__file__).with_name("007_titles.sql").read_text(encoding="utf-8")
    start = source.index("CREATE OR REPLACE FUNCTION " + name)
    return source[start : source.index("$$;", start) + 3]


def upgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))
    workflow = previous("jkc_content_workflow")
    fork = "VALUES(cid,v.version_number+1,v.body,actor,v.process_id,coalesce(v.title,c.title)) RETURNING * INTO v;"
    assert fork in workflow
    workflow = workflow.replace(
        fork,
        fork
        + "\n   UPDATE content_versions n SET category_id=coalesce(p.category_id,c.category_id),section_order=p.section_order FROM content_versions p WHERE n.id=v.id AND p.content_id=cid AND p.version_number=v.version_number-1;",
    )
    status = "UPDATE content_versions SET status=target_status,revision=revision+1,"
    assert status in workflow
    workflow = workflow.replace(
        status,
        status
        + "\n    effective_at=CASE WHEN target_status='APPROVED' AND c.kind='DOCUMENT' THEN coalesce(effective_at,now()) ELSE effective_at END,",
    )
    audit = " INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,new_data,request_id)"
    assert audit in workflow
    workflow = workflow.replace(
        audit, " IF action IN ('create','save','fork') THEN PERFORM jkc_content_metadata(v.id,payload); END IF;\n" + audit
    )
    conn.execute(workflow)
    workspace = previous("jkc_content_workspace")
    workspace = workspace.replace(
        "v.body,v.process_id,v.created_at,", "v.body,v.process_id,v.created_at,v.category_id,v.effective_at,v.section_order,v.change_note,"
    )
    conn.execute(workspace)


def downgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute(previous("jkc_content_workflow"))
    conn.execute(previous("jkc_content_workspace"))
    conn.execute(Path(__file__).with_name("011_down.sql").read_text(encoding="utf-8"))
