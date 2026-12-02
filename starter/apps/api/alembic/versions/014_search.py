from pathlib import Path
from alembic import op

revision = "014"
down_revision = "013"


def upgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))
    source = conn.execute("SELECT pg_get_functiondef('jkc_content_metadata(uuid,jsonb)'::regprocedure)").fetchone()[0]
    # pg_get_functiondef keeps the dollar-quoted body, but chooses its own delimiter.
    position = source.rfind("END")
    source = source[:position] + "PERFORM jkc_content_labels(vid,payload);\n" + source[position:]
    conn.execute(source)
    workspace = conn.execute("SELECT pg_get_functiondef('jkc_content_workspace()'::regprocedure)").fetchone()[0]
    workspace = workspace.replace(
        "v.change_note,",
        "v.change_note,v.equipment_id,coalesce((SELECT jsonb_agg(tag_id) FROM version_tags WHERE version_id=v.id),'[]') AS tag_ids,",
    )
    conn.execute(workspace)


def downgrade():
    conn = op.get_bind().connection.driver_connection
    for name in ["jkc_content_metadata(uuid,jsonb)", "jkc_content_workspace()"]:
        source = conn.execute("SELECT pg_get_functiondef(%s::regprocedure)", (name,)).fetchone()[0]
        source = source.replace("PERFORM jkc_content_labels(vid,payload);\n", "").replace(
            "v.equipment_id,coalesce((SELECT jsonb_agg(tag_id) FROM version_tags WHERE version_id=v.id),'[]') AS tag_ids,", ""
        )
        conn.execute(source)
    conn.execute(
        "DROP FUNCTION jkc_content_labels(uuid,jsonb),jkc_taxonomy_create(text,jsonb,text); DROP TABLE version_tags; DROP FUNCTION IF EXISTS jkc_version_tag_guard(); DROP INDEX IF EXISTS content_code_search,version_legacy_title"
    )
    conn.execute("ALTER TABLE content_versions DROP COLUMN equipment_id,DROP COLUMN search_text; DROP FUNCTION jkc_search_fold(text)")
