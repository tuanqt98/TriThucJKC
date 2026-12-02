"""Admin workflows through the restricted runtime; no employee or HR privilege escalation."""

# ruff: noqa: F811
import json
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import psycopg
import pytest
from fastapi.testclient import TestClient
from app.main import create_app
from app.seed import uid
from test_sprint01 import owner, signin, runtime_url, runtime_client, PASSWORD  # noqa: F401

B = "/api/v1/admin"


def create_account(c, department=None):
    name = "adm-" + uuid4().hex
    r = c.post(
        B + "/users",
        json={
            "username": name,
            "employee_code": name,
            "full_name": "DEMO admin test " + name,
            "department_id": str(department or uid("PRODUCTION")),
            "password": PASSWORD,
        },
    )
    assert r.status_code == 201, r.text
    return c.get(B + "/users", params={"q": name}).json()["items"][0]


def user_payload(row, **changes):
    return {
        "revision": row["revision"],
        "full_name": row["full_name"],
        "employee_code": row["employee_code"],
        "department_id": row["department_id"],
        "is_active": row["is_active"],
        "head_departments": [r["scope_department_id"] for r in row["roles"] if r["code"] == "DEPARTMENT_HEAD"],
        "reason": "DEMO approved administration change",
        **changes,
    }


def create_department(c, parent=None):
    code = "D_" + uuid4().hex[:20].upper()
    data = {"code": code, "name": "DEMO " + code, "parent_id": parent, "active": True, "reason": "DEMO new organization department"}
    r = c.post(B + "/departments", json=data)
    assert r.status_code == 201, r.text
    return {**data, **r.json()}


def test_admin_authentication_and_forbidden_roles(runtime_client):
    c = runtime_client
    assert c.get(B + "/users").status_code == 401
    for name in ["employee", "head", "other"]:
        signin(c, name)
        assert c.get(B + "/users").status_code == 403
        assert c.get(B + "/catalog").status_code == 403
        assert c.post(B + "/departments", json={"code": "DENIED", "name": "Denied", "reason": "DEMO forbidden action"}).status_code == 403
    signin(c, "admin")
    result = c.get(B + "/users").json()
    assert result["summary"]["total"] >= 4
    assert result["summary"]["active"] + result["summary"]["inactive"] == result["summary"]["total"]
    assert not any(key in json.dumps(result) for key in ["password_hash", "token_hash", "session_hash", PASSWORD])
    assert c.get(B + "/users?pageSize=101").status_code == 422
    catalog = c.get(B + "/catalog").json()
    assert {r["code"] for r in catalog["roles"] if r["operator_only"]} == {"HR", "TECH_ADMIN", "SUPER_ADMIN"}


def test_user_creation_first_password_and_filters(runtime_client):
    c = runtime_client
    signin(c, "admin")
    row = create_account(c)
    assert row["can_manage"] and row["must_change_password"]
    assert [r["code"] for r in row["roles"]] == ["EMPLOYEE"]
    result = c.get(
        B + "/users", params={"q": row["username"].upper(), "departmentId": str(uid("PRODUCTION")), "state": "active", "pageSize": 1}
    ).json()
    assert result["total"] == 1 and result["items"][0]["id"] == row["id"]
    assert c.get(B + "/users", params={"q": row["username"], "state": "inactive"}).json()["total"] == 0
    assert (
        c.post(
            B + "/users",
            json={
                "username": row["username"],
                "employee_code": row["employee_code"],
                "full_name": "DEMO duplicate",
                "department_id": row["department_id"],
                "password": PASSWORD,
            },
        ).status_code
        == 409
    )
    assert signin(c, row["username"])["must_change_password"]
    assert c.get("/api/v1/dashboard").status_code == 403


def test_transfer_scope_lock_unlock_and_session_revocation(runtime_client):
    c = runtime_client
    signin(c, "admin")
    row = create_account(c)
    with owner() as db:
        db.execute("UPDATE users SET must_change_password=false WHERE id=%s", (row["id"],))
    signin(c, row["username"])
    token = c.cookies.get("jkc_session")
    signin(c, "admin")
    result = c.put(
        B + "/users/" + row["id"], json=user_payload(row, department_id=str(uid("TECHNICAL")), head_departments=[str(uid("TECHNICAL"))])
    )
    assert result.status_code == 200, result.text
    assert result.json()["sessions_revoked"]
    assert c.put(B + "/users/" + row["id"], json=user_payload(row)).status_code == 409
    with TestClient(create_app(), base_url="http://localhost:3000") as old:
        old.cookies.set("jkc_session", token, domain="localhost.local", path="/api")
        assert old.get("/api/v1/auth/me").status_code == 401
    row = c.get(B + "/users", params={"q": row["username"]}).json()["items"][0]
    assert row["department_id"] == str(uid("TECHNICAL"))
    assert next(r for r in row["roles"] if r["code"] == "DEPARTMENT_HEAD")["scope_department_id"] == str(uid("TECHNICAL"))
    locked = c.put(B + "/users/" + row["id"], json=user_payload(row, is_active=False))
    assert locked.status_code == 200
    assert c.post("/api/v1/auth/login", json={"username": row["username"], "password": PASSWORD}).status_code == 401
    row["is_active"] = False
    row["revision"] = locked.json()["revision"]
    unlocked = c.put(B + "/users/" + row["id"], json=user_payload(row, is_active=True, head_departments=[]))
    assert unlocked.status_code == 200, unlocked.text
    assert {r["code"] for r in signin(c, row["username"])["roles"]} == {"EMPLOYEE"}
    with owner() as db:
        audits = db.execute("SELECT * FROM audit_logs WHERE entity_id=%s AND action='USER_ADMIN_UPDATED'", (row["id"],)).fetchall()
        assert len(audits) == 3
        assert all(a["actor_id"] == uid("admin") and a["request_id"] for a in audits)
        assert PASSWORD not in json.dumps(audits, default=str)


def test_protected_accounts_and_role_injection(runtime_client):
    c = runtime_client
    signin(c, "admin")
    admin = next(row for row in c.get(B + "/users?q=admin").json()["items"] if row["username"] == "admin")
    assert not admin["can_manage"]
    assert c.put(B + "/users/" + admin["id"], json=user_payload(admin)).status_code == 403
    row = create_account(c)
    assert c.put(B + "/users/" + row["id"], json={**user_payload(row), "roles": ["HR"]}).status_code == 422
    assert (
        c.post(
            B + "/users",
            json={
                "username": "invalid-roles",
                "employee_code": "invalid-roles",
                "full_name": "DEMO injection",
                "department_id": row["department_id"],
                "password": PASSWORD,
                "roles": ["TECH_ADMIN"],
            },
        ).status_code
        == 422
    )
    with owner() as db:
        db.execute("INSERT INTO user_roles(user_id,role_id) SELECT %s,id FROM roles WHERE code='HR'", (row["id"],))
    protected = c.get(B + "/users", params={"q": row["username"]}).json()["items"][0]
    assert not protected["can_manage"] and protected["revision"] > row["revision"]
    assert c.put(B + "/users/" + row["id"], json=user_payload(protected, is_active=False)).status_code == 403


def test_department_hierarchy_stale_and_in_use(runtime_client):
    c = runtime_client
    signin(c, "admin")
    parent = create_department(c)
    child = create_department(c, parent["id"])
    body = {k: v for k, v in parent.items() if k not in ("id", "message")}
    assert c.put(B + "/departments/" + parent["id"], json={**body, "parent_id": child["id"]}).status_code == 422
    assert c.put(B + "/departments/" + parent["id"], json={**body, "active": False}).status_code == 409
    person = create_account(c, child["id"])
    child_body = {k: v for k, v in child.items() if k not in ("id", "message")}
    assert c.put(B + "/departments/" + child["id"], json={**child_body, "active": False}).status_code == 409
    assert c.put(B + "/users/" + person["id"], json=user_payload(person, department_id=str(uid("PRODUCTION")))).status_code == 200
    disabled = c.put(B + "/departments/" + child["id"], json={**child_body, "active": False})
    assert disabled.status_code == 200, disabled.text
    assert c.put(B + "/departments/" + child["id"], json=child_body).status_code == 409
    assert c.put(
        B + "/users/" + person["id"], json=user_payload({**person, "revision": person["revision"] + 1}, department_id=child["id"])
    ).status_code in (409, 422)
    assert c.post(B + "/departments", json={**body, "revision": None}).status_code == 409


def test_concurrent_create_and_department_deactivation(runtime_client):
    c = runtime_client
    signin(c, "admin")
    department = create_department(c)
    token = c.cookies.get("jkc_session")
    csrf = c.headers["X-CSRF-Token"]

    def operation(kind):
        with TestClient(
            create_app(), base_url="http://localhost:3000", headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf}
        ) as parallel:
            parallel.cookies.set("jkc_session", token, domain="localhost.local", path="/api")
            if kind == "create":
                name = "race-" + uuid4().hex
                return parallel.post(
                    B + "/users",
                    json={
                        "username": name,
                        "employee_code": name,
                        "full_name": "DEMO race",
                        "department_id": department["id"],
                        "password": PASSWORD,
                    },
                ).status_code
            return parallel.put(
                B + "/departments/" + department["id"],
                json={k: v for k, v in {**department, "active": False}.items() if k not in ("id", "message")},
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        result = list(pool.map(operation, ["create", "disable"]))
    assert result in ([201, 409], [422, 200]), result
    with owner() as db:
        assert not db.execute(
            "SELECT 1 FROM users u JOIN departments d ON d.id=u.department_id WHERE u.is_active AND NOT d.active AND d.id=%s",
            (department["id"],),
        ).fetchone()


def test_runtime_sql_and_csrf_boundaries(runtime_client, runtime_url):
    c = runtime_client
    signin(c, "admin")
    row = create_account(c)
    assert c.put(B + "/users/" + row["id"], json=user_payload(row), headers={"X-CSRF-Token": "invalid"}).status_code == 403
    for query in ["UPDATE users SET department_id=NULL", "UPDATE departments SET active=false", "DELETE FROM user_roles"]:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with psycopg.connect(runtime_url) as db:
                db.execute(query)
    for statement in ["SELECT jkc_admin_catalog()", "SELECT jkc_admin_users('',NULL,'all',1,20)"]:
        with pytest.raises(psycopg.errors.RaiseException, match="JKC_FORBIDDEN"):
            with psycopg.connect(runtime_url) as db:
                db.execute("SELECT set_config('jkc.user_id',%s,true)", (str(uid("employee")),))
                db.execute(statement)
