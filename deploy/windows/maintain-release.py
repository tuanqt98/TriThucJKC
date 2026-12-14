"""Owner-only operations for the dedicated Tri Thuc JKC Windows staging database."""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tarfile
from pathlib import Path

import psycopg
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from dotenv import dotenv_values
from psycopg.conninfo import conninfo_to_dict


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["status", "snapshot", "migrate"])
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--backup", type=Path)
    args = parser.parse_args()
    root = args.root.resolve()
    release = Path(__file__).resolve().parents[1]
    api = release / "api"
    sys.path.insert(0, str(api))
    from app.provision_runtime import provision

    server = json.loads((root / "config/server.json").read_text(encoding="utf-8-sig"))
    runtime = dotenv_values(root / "config/runtime.env", interpolate=False)
    migrator = dotenv_values(root / "config/migration.env", interpolate=False)
    upload_root = (root / "uploads").resolve()
    if (
        runtime["APP_ENV"] != "staging"
        or runtime["APP_ORIGIN"] != server["origin"]
        or not runtime["APP_ORIGIN"].startswith("https://")
        or any(
            runtime.get(key) != "true"
            for key in ["COOKIE_SECURE", "REQUIRE_RUNTIME_ROLE", "REQUIRE_FILE_STORAGE"]
        )
        or Path(runtime["FILE_STORAGE_PATH"]).resolve() != upload_root
        or not upload_root.is_dir()
    ):
        raise ValueError("Invalid JKC staging runtime configuration.")

    owner_url = migrator["DATABASE_URL"]
    targets = [
        (conninfo_to_dict(owner_url), "jkc_owner"),
        (conninfo_to_dict(runtime["DATABASE_URL"]), "jkc_runtime"),
    ]
    for info, user in targets:
        if (
            info.get("host"),
            info.get("port"),
            info.get("dbname"),
            info.get("user"),
        ) != (
            "127.0.0.1",
            str(server["postgresPort"]),
            "jkc_staging",
            user,
        ) or set(info) != {"host", "port", "dbname", "user", "password"}:
            raise ValueError(
                "Expected dedicated loopback jkc_staging database and roles."
            )
    if (
        migrator["DB_RUNTIME_USER"] != "jkc_runtime"
        or targets[1][0]["password"] != migrator["DB_RUNTIME_PASSWORD"]
        or min(len(info["password"]) for info, _ in targets) < 20
        or targets[0][0]["password"] == targets[1][0]["password"]
        or any(
            not re.fullmatch(r"[A-Za-z0-9_-]+", info["password"]) for info, _ in targets
        )
    ):
        raise ValueError(
            "Set two distinct URL-safe owner/runtime passwords of at least 20 characters."
        )

    config = Config(str(api / "alembic.ini"))
    scripts = ScriptDirectory.from_config(config)
    target = scripts.get_current_head()
    with psycopg.connect(owner_url, connect_timeout=5) as connection:
        if (
            connection.execute(
                "SELECT current_setting('jkc.environment', true)"
            ).fetchone()[0]
            != "staging"
        ):
            raise ValueError(
                "Database must be explicitly marked jkc.environment=staging."
            )
        table = connection.execute(
            "SELECT to_regclass('public.alembic_version')"
        ).fetchone()[0]
        revisions = (
            connection.execute(
                "SELECT version_num FROM public.alembic_version"
            ).fetchall()
            if table
            else []
        )
        if len(revisions) > 1:
            raise ValueError("Multiple database revisions are not supported.")
        current = revisions[0][0] if revisions else None
        if (
            current is None
            and connection.execute(
                "SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename<>'alembic_version'"
            ).fetchone()[0]
        ):
            raise ValueError("Unversioned database is not empty.")
    if current and current not in {item.revision for item in scripts.walk_revisions()}:
        raise ValueError(
            "Database revision does not belong to this release; refusing migration or downgrade."
        )

    if args.action == "status":
        print(json.dumps({"current": current, "target": target}))
    elif args.action == "migrate":
        os.environ["DATABASE_URL"] = owner_url
        command.upgrade(config, "head")
        with psycopg.connect(owner_url, connect_timeout=5) as connection:
            provision(
                connection, migrator["DB_RUNTIME_USER"], migrator["DB_RUNTIME_PASSWORD"]
            )
    else:
        backup = args.backup
        if backup is None:
            parser.error("--backup is required for snapshot")
        backup.mkdir(parents=True, exist_ok=False)
        database = backup / "database.dump"
        pg_dump = Path(server["pgDumpExecutable"])
        if not pg_dump.is_file():
            raise ValueError("pg_dump executable was not found.")
        result = subprocess.run(
            [
                str(pg_dump),
                "--no-password",
                "--host",
                "127.0.0.1",
                "--port",
                str(server["postgresPort"]),
                "--username",
                "jkc_owner",
                "--dbname",
                "jkc_staging",
                "--format",
                "custom",
                "--file",
                str(database),
            ],
            env={**os.environ, "PGPASSWORD": targets[0][0]["password"]},
            check=False,
        )
        if result.returncode:
            raise RuntimeError("pg_dump failed; backup set is incomplete.")
        uploads = backup / "uploads.tar.gz"
        with tarfile.open(uploads, "w:gz") as archive:
            archive.add(upload_root, arcname="uploads")
        with (backup / "SHA256SUMS").open("w", encoding="ascii") as checksums:
            for file in [database, uploads]:
                with file.open("rb") as contents:
                    checksums.write(
                        f"{hashlib.file_digest(contents, 'sha256').hexdigest()}  {file.name}\n"
                    )
        (backup / "COMPLETE").write_text(
            f"Backup schema: {current or 'empty'}\n", encoding="ascii"
        )


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # noqa: BLE001 - suppress tracebacks that may expose connection details
        if isinstance(error, (ValueError, RuntimeError)) and not isinstance(
            error, psycopg.Error
        ):
            print(str(error), file=sys.stderr)
        else:
            print(f"JKC maintenance failed ({type(error).__name__}).", file=sys.stderr)
        raise SystemExit(1) from None
