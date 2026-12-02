"""Explicit super administrators have global business scope without elevating the DB login."""

# ruff: noqa: F811
from uuid import uuid4
import psycopg
from psycopg.rows import dict_row
import pytest
from app.seed import uid
from app.files import scanner
from app.grant_super_admin import grant
from test_sprint01 import owner, signin, runtime_client, runtime_url, learner, CleanScanner, png  # noqa: F401
from test_workflows import create, version

B = "/api/v1"
W = B + "/workspace"
REF = "DEMO explicit super administrator test authorization"


@pytest.fixture(autouse=True)
def isolate_content():
    with owner() as db:
        existing = [r["id"] for r in db.execute("SELECT id FROM contents")]
    yield
    with owner() as db:
        db.execute("UPDATE contents SET archived_at=now() WHERE NOT(id=ANY(%s::uuid[]))", (existing,))


@pytest.fixture()
def super_user(learner):
    with owner() as db:
        grant(db, learner["name"], REF)
        grant(db, learner["name"], REF)
        assert (
            db.execute(
                "SELECT count(*) AS n FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=%s AND r.code='SUPER_ADMIN'",
                (learner["id"],),
            ).fetchone()["n"]
            == 1
        )
    yield learner
    with owner() as db:
        grant(db, learner["name"], REF, revoke=True)


def private_content():
    cid, vid = uuid4(), uuid4()
    with owner() as db:
        db.execute(
            "INSERT INTO contents(id,code,kind,title,creator_id,owner_department_id,visibility) VALUES(%s,%s,'ARTICLE','DEMO restricted global admin',%s,%s,'RESTRICTED')",
            (cid, "DEMO-SUPER-" + cid.hex, uid("other"), uid("TECHNICAL")),
        )
        db.execute(
            "INSERT INTO content_versions(id,content_id,version_number,title,body,status,created_by) VALUES(%s,%s,1,'DEMO restricted global admin','{}','APPROVED',%s)",
            (vid, cid, uid("other")),
        )
        db.execute("UPDATE contents SET current_published_version_id=%s WHERE id=%s", (vid, cid))
    return cid


def test_explicit_global_scope_in_search_reports_files_and_workspaces(runtime_client, super_user):
    c = runtime_client
    cid = private_content()
    signin(c, "admin")
    assert c.get(f"{B}/articles/{cid}").status_code == 404
    assert c.get(B + "/reports/catalog").status_code == 403
    signin(c, super_user["name"])
    assert c.get(f"{B}/articles/{cid}").status_code == 200
    result = c.get(B + "/library", params={"q": "DEMO restricted global admin"})
    assert str(cid) in [r["id"] for r in result.json()["items"]]
    for path in [
        "/admin/users",
        "/admin/catalog",
        "/reports/catalog",
        "/workspace/contents",
        "/workspace/people",
        "/workspace/courses",
        "/workspace/incidents",
        "/admin/integrations/odoo/status",
        "/approvals",
    ]:
        response = c.get(B + path)
        assert response.status_code == 200, (path, response.text)
    catalog = c.get(B + "/reports/catalog").json()
    assert {str(uid("PRODUCTION")), str(uid("TECHNICAL"))} <= {r["id"] for r in catalog["departments"]}
    role = next(r for r in c.get(B + "/admin/catalog").json()["roles"] if r["code"] == "SUPER_ADMIN")
    assert role["operator_only"]


def test_super_can_edit_other_drafts_but_published_history_and_self_review_stay_protected(runtime_client, super_user):
    c = runtime_client
    signin(c, "other")
    row = create(c)
    signin(c, super_user["name"])
    draft = next(r for r in c.get(W + "/contents").json() if r["id"] == row["id"])
    assert draft["can_edit"]
    c.app.dependency_overrides[scanner] = lambda: CleanScanner()
    try:
        file = c.post(f"{B}/content-versions/{row['version_id']}/attachments", files={"file": ("demo.png", png(), "image/png")})
        assert file.status_code == 201, file.text
        assert c.get(f"{B}/attachments/{file.json()['id']}/download").status_code == 200
    finally:
        c.app.dependency_overrides.clear()
    saved = c.put(
        W + "/contents",
        json={**version(row), "title": "DEMO super edits another draft", "body": {"text": "DEMO"}, "process_id": str(uid("OFFSET"))},
    )
    assert saved.status_code == 200, saved.text
    pending = c.post(W + "/contents/submit", json=version(saved.json()))
    assert pending.status_code == 200, pending.text
    approved = c.post(W + "/contents/approve", json=version(pending.json()))
    assert approved.status_code == 200, approved.text
    assert c.put(W + "/contents", json={**version(approved.json()), "body": {"text": "overwrite published"}}).status_code == 409
    own = create(c)
    pending = c.post(W + "/contents/submit", json=version(own))
    assert pending.status_code == 200, pending.text
    assert c.post(W + "/contents/approve", json=version(pending.json())).status_code == 403


def test_super_manages_cross_department_training_and_media(runtime_client, super_user):
    c = runtime_client
    signin(c, "other")
    course = c.post(W + "/courses", json={"title": "DEMO super global course"}).json()

    def identity(row):
        return {"course_id": row["id"], "version_id": row["version_id"], "revision": row["revision"]}

    signin(c, super_user["name"])
    selected = next(r for r in c.get(W + "/courses").json() if r["id"] == course["id"])
    assert selected["can_edit"]
    saved = c.put(
        W + "/courses",
        json={
            **identity(course),
            "pass_score": 70,
            "max_attempts": 2,
            "lessons": [{"title": "DEMO lesson", "body": {"text": "demo"}, "duration_minutes": 5}],
            "questions": [
                {"question": "DEMO?", "options": [{"answer_text": "A", "is_correct": True}, {"answer_text": "B", "is_correct": False}]}
            ],
        },
    )
    assert saved.status_code == 200, saved.text
    course = saved.json()
    lesson = next(r for r in c.get(W + "/courses").json() if r["id"] == course["id"])["lessons"][0]
    c.app.dependency_overrides[scanner] = lambda: CleanScanner()
    try:
        asset = c.post(
            f"{B}/training/lessons/{lesson['id']}/assets", params=identity(course), files={"file": ("demo.png", png(), "image/png")}
        )
        assert asset.status_code == 201, asset.text
        course["revision"] = asset.json()["revision"]
        assert c.get(f"{B}/training/assets/{asset.json()['asset_id']}/download").status_code == 200
    finally:
        c.app.dependency_overrides.clear()
    pending = c.post(W + "/courses/submit", json=identity(course))
    assert pending.status_code == 200, pending.text
    approved = c.post(W + "/courses/approve", json=identity(pending.json()))
    assert approved.status_code == 200, approved.text
    assigned = c.post(W + "/courses/assign", json={**identity(approved.json()), "user_id": str(uid("employee"))})
    assert assigned.status_code == 201, assigned.text
    assert c.get(W + "/courses/progress").status_code == 200


def test_revocation_applies_to_existing_session_and_runtime_cannot_grant(runtime_client, runtime_url, super_user):
    c = runtime_client
    signin(c, super_user["name"])
    assert c.get(B + "/reports/catalog").status_code == 200
    with psycopg.connect(runtime_url, row_factory=dict_row) as db:
        with pytest.raises(PermissionError):
            grant(db, super_user["name"], REF)
    with owner() as db:
        grant(db, super_user["name"], REF, revoke=True)
    assert c.get(B + "/reports/catalog").status_code == 403
    with owner() as db:
        assert (
            db.execute(
                "SELECT count(*) AS n FROM audit_logs WHERE action='SUPER_ADMIN_REVOKED_BY_OPERATOR' AND new_data->>'user_id'=%s",
                (str(super_user["id"]),),
            ).fetchone()["n"]
            == 1
        )
