"""Link verified incident solutions to versioned, reviewed guides."""

from pathlib import Path
from alembic import op

revision = "012"
down_revision = "011"

CHANGES = {
    "jkc_review(uuid)": [("c.kind='ARTICLE'", "c.kind IN ('ARTICLE','INCIDENT_GUIDE')")],
    "jkc_content_workflow(text,jsonb,text)": [
        ("c.kind NOT IN ('DOCUMENT','ARTICLE')", "c.kind NOT IN ('DOCUMENT','ARTICLE','INCIDENT_GUIDE')"),
        ("c.kind='ARTICLE' AND v.process_id", "c.kind IN ('ARTICLE','INCIDENT_GUIDE') AND v.process_id"),
    ],
    "jkc_content_workspace()": [("c.kind IN ('DOCUMENT','ARTICLE')", "c.kind IN ('DOCUMENT','ARTICLE','INCIDENT_GUIDE')")],
    "jkc_notification_event()": [("c.kind='ARTICLE' AND r.code", "c.kind IN ('ARTICLE','INCIDENT_GUIDE') AND r.code")],
}


def patch_functions(conn, reverse=False):
    for signature, changes in CHANGES.items():
        source = conn.execute("SELECT pg_get_functiondef(%s::regprocedure)", (signature,)).fetchone()[0]
        for old, new in changes:
            if reverse:
                old, new = new, old
            assert old in source, (signature, old)
            source = source.replace(old, new)
        conn.execute(source)


def upgrade():
    conn = op.get_bind().connection.driver_connection
    patch_functions(conn)
    conn.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute("DROP FUNCTION jkc_incident_guide_create(jsonb,text),jkc_incident_guides(uuid),jkc_incident_guide_source(uuid)")
    conn.execute("DROP TABLE incident_guide_links")
    conn.execute("DROP FUNCTION IF EXISTS jkc_fixed_guide_link()")
    patch_functions(conn, reverse=True)
