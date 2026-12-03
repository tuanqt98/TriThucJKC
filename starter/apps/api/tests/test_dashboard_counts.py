"""Dashboard remains equivalent to scoped list APIs after count aggregation."""

# ruff: noqa: F811
from uuid import uuid4

import pytest

from app.seed import uid
from app.grant_super_admin import grant
from test_sprint01 import owner, signin, runtime_url, runtime_client, learner  # noqa: F401

B = "/api/v1"


@pytest.fixture(scope="module", autouse=True)
def dashboard_content_matrix():
    created = []
    with owner() as db:
        for kind in ("DOCUMENT", "ARTICLE", "INCIDENT_GUIDE"):
            for index, visibility in enumerate(("COMPANY", "DEPARTMENT", "CROSS_DEPARTMENT", "RESTRICTED")):
                cid, vid = uuid4(), uuid4()
                created.append(cid)
                department = uid("PRODUCTION" if index % 2 == 0 else "TECHNICAL")
                creator = uid("employee" if index % 2 == 0 else "other")
                db.execute(
                    "INSERT INTO contents(id,code,kind,title,owner_department_id,creator_id,visibility) VALUES (%s,%s,%s,'DEMO dashboard',%s,%s,%s)",
                    (cid, "DEMO-DASH-" + cid.hex, kind, department, creator, visibility),
                )
                db.execute(
                    """INSERT INTO content_versions(id,content_id,version_number,title,body,status,created_by,created_at)
                    VALUES (%s,%s,1,'DEMO published dashboard','{"text":"DEMO approved"}','APPROVED',%s,now()+%s*interval '1 second')""",
                    (vid, cid, creator, index + 1),
                )
                db.execute("UPDATE contents SET current_published_version_id=%s WHERE id=%s", (vid, cid))
                # A newer draft must neither replace the featured body nor add a count.
                db.execute(
                    """INSERT INTO content_versions(id,content_id,version_number,title,body,status,created_by)
                    VALUES (%s,%s,2,'DEMO secret dashboard draft','{"text":"secret_dashboard_draft"}','DRAFT',%s)""",
                    (uuid4(), cid, creator),
                )
                if visibility == "CROSS_DEPARTMENT":
                    opposite = uid("TECHNICAL" if department == uid("PRODUCTION") else "PRODUCTION")
                    db.execute("INSERT INTO content_acl(content_id,department_id) VALUES (%s,%s)", (cid, opposite))
            for status in ("DRAFT", "PENDING", "APPROVED"):
                cid, vid = uuid4(), uuid4()
                created.append(cid)
                db.execute(
                    "INSERT INTO contents(id,code,kind,title,creator_id,visibility) VALUES (%s,%s,%s,'DEMO excluded dashboard',%s,'COMPANY')",
                    (cid, "DEMO-DASH-" + cid.hex, kind, uid("employee")),
                )
                db.execute(
                    "INSERT INTO content_versions(id,content_id,version_number,body,status,created_by) VALUES (%s,%s,1,'{}',%s,%s)",
                    (vid, cid, status, uid("employee")),
                )
                if status == "APPROVED":
                    db.execute("UPDATE contents SET current_published_version_id=%s,archived_at=now() WHERE id=%s", (vid, cid))
    yield
    with owner() as db:
        db.execute("UPDATE contents SET archived_at=now() WHERE id=ANY(%s::uuid[])", (created,))


def assert_dashboard_equivalent(client):
    response = client.get(B + "/dashboard")
    assert response.status_code == 200, response.text
    actual = response.json()
    expected = {}
    for field, route in (("documents", "documents"), ("articles", "articles"), ("incidents", "incidents")):
        page = client.get(f"{B}/{route}?pageSize=3")
        assert page.status_code == 200, page.text
        expected[field] = page.json()["total"]
        if field == "articles":
            expected["featured"] = page.json()["items"]
    expected["learning"] = len(client.get(B + "/my/learning").json())
    queue = client.get(B + "/approvals")
    assert queue.status_code in (200, 403)
    expected["pending_approvals"] = sum(row["status"] == "PENDING" for row in queue.json()) if queue.status_code == 200 else 0
    expected["processes"] = client.get(B + "/processes").json()
    assert actual == expected
    assert "secret_dashboard_draft" not in response.text


@pytest.mark.parametrize("actor", ["employee", "head", "other", "admin"])
def test_dashboard_matches_scoped_lists(runtime_client, actor):
    with owner() as db:
        db.execute("DELETE FROM login_limits")
    signin(runtime_client, actor)
    assert_dashboard_equivalent(runtime_client)


@pytest.mark.parametrize("role,scoped", [("HR", False), ("HR", True), ("SUPER_ADMIN", False), ("SUPER_ADMIN", True)])
def test_dashboard_explicit_role_scope_and_revocation(runtime_client, learner, role, scoped):
    reference = "DEMO dashboard aggregate equivalence test authorization"
    with owner() as db:
        if role == "SUPER_ADMIN" and not scoped:
            grant(db, learner["name"], reference)
            role_id = None
        else:
            role_id = db.execute(
                "INSERT INTO user_roles(user_id,role_id,scope_department_id) SELECT %s,id,%s FROM roles WHERE code=%s RETURNING id",
                (learner["id"], uid("PRODUCTION") if scoped else None, role),
            ).fetchone()["id"]
    try:
        assert_dashboard_equivalent(runtime_client)
    finally:
        with owner() as db:
            if role_id:
                db.execute("DELETE FROM user_roles WHERE id=%s", (role_id,))
            else:
                grant(db, learner["name"], reference, revoke=True)
    # The same session must immediately lose the extra role's scope.
    assert_dashboard_equivalent(runtime_client)
