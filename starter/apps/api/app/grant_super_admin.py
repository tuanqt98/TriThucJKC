"""Owner-only explicit grant/revocation of the application super administrator."""

import argparse
from psycopg.types.json import Jsonb
from app.db import connection


def grant(db, username, reference, revoke=False):
    if not db.execute("SELECT pg_get_userbyid(relowner)=current_user AS owner FROM pg_class WHERE oid='user_roles'::regclass").fetchone()[
        "owner"
    ]:
        raise PermissionError("Only the migrator/table owner can grant or revoke SUPER_ADMIN")
    if len(reference.strip()) < 12:
        raise ValueError("Supply a reviewable authorization reference")
    db.execute("SELECT pg_advisory_xact_lock(710010)")
    user = db.execute("SELECT id FROM users WHERE username=%s AND is_active FOR UPDATE", (username,)).fetchone()
    if not user:
        raise ValueError("Active account not found")
    role = db.execute("SELECT id FROM roles WHERE code='SUPER_ADMIN'").fetchone()
    if not role:
        raise ValueError("Apply migration 016 first")
    if revoke:
        row = db.execute("DELETE FROM user_roles WHERE user_id=%s AND role_id=%s RETURNING id", (user["id"], role["id"])).fetchone()
    else:
        row = db.execute(
            "INSERT INTO user_roles(user_id,role_id) SELECT %s,%s WHERE NOT EXISTS(SELECT 1 FROM user_roles WHERE user_id=%s AND role_id=%s AND scope_department_id IS NULL) RETURNING id",
            (user["id"], role["id"], user["id"], role["id"]),
        ).fetchone()
    if row:
        db.execute(
            "INSERT INTO audit_logs(action,entity_type,entity_id,new_data) VALUES(%s,'user_role',%s,%s)",
            (
                "SUPER_ADMIN_REVOKED_BY_OPERATOR" if revoke else "SUPER_ADMIN_GRANTED_BY_OPERATOR",
                row["id"],
                Jsonb({"user_id": str(user["id"]), "authorization_reference": reference}),
            ),
        )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--username", required=True)
    parser.add_argument("--authorization-reference", required=True)
    parser.add_argument("--revoke", action="store_true")
    args = parser.parse_args()
    with connection() as db:
        grant(db, args.username, args.authorization_reference, args.revoke)
    print("Explicit SUPER_ADMIN operation completed and audited.")


if __name__ == "__main__":
    main()
