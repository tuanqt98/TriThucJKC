from pathlib import Path
from alembic import op

revision = "010"
down_revision = "009"


def upgrade():
    op.get_bind().connection.driver_connection.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    op.get_bind().connection.driver_connection.execute(Path(__file__).with_name("010_down.sql").read_text(encoding="utf-8"))
