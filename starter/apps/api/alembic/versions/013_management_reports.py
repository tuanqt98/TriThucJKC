from pathlib import Path
from alembic import op

revision = "013"
down_revision = "012"


def upgrade():
    op.get_bind().connection.driver_connection.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    conn = op.get_bind().connection.driver_connection
    conn.execute("DROP FUNCTION jkc_report_rows(text,uuid,timestamptz,timestamptz,timestamptz),jkc_report_departments()")
    conn.execute("DROP FUNCTION jkc_manage_department(uuid)")
    conn.execute("DROP TRIGGER course_requested_time ON course_versions")
    conn.execute("DROP FUNCTION jkc_course_requested_time()")
    conn.execute("ALTER TABLE course_versions DROP COLUMN requested_at")
    conn.execute("DROP INDEX report_reading_created; DROP INDEX report_learning_assigned; DROP INDEX report_occurrences_time")
