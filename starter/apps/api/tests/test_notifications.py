"""Transactional events, reminder deduplication and actual runtime RLS boundaries."""

# ruff: noqa: F811
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import psycopg
import pytest
from psycopg.rows import dict_row
from app.seed import uid
from test_sprint01 import owner, signin, runtime_url, runtime_client  # noqa: F401
from test_workflows import create, version

N = "/api/v1/notifications"
W = "/api/v1/workspace/contents"


@pytest.fixture(autouse=True)
def isolate_notification_content():
    with owner() as db:
        existing = [row["id"] for row in db.execute("SELECT id FROM contents")]
    yield
    with owner() as db:
        db.execute("UPDATE contents SET archived_at=now() WHERE NOT(id=ANY(%s::uuid[]))", (existing,))


def feed(client):
    response = client.get(N, params={"pageSize": 100})
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize(
    "action,kind", [("approve", "CONTENT_APPROVED"), ("request-changes", "CONTENT_CHANGES"), ("reject", "CONTENT_REJECTED")]
)
def test_review_notifications_are_transactional_and_scoped(runtime_client, action, kind):
    c = runtime_client
    signin(c)
    row = create(c)
    pending = c.post(W + "/submit", json=version(row))
    assert pending.status_code == 200, pending.text
    pending = pending.json()
    with owner() as db:
        notices = db.execute("SELECT * FROM notifications WHERE source_id=%s", (row["version_id"],)).fetchall()
    assert {n["user_id"] for n in notices} == {uid("head")}
    review_id = str(notices[0]["id"])
    signin(c, "admin")
    assert review_id not in {n["id"] for n in feed(c)["items"]}
    assert c.post(f"{N}/{review_id}/read").status_code == 404
    signin(c, "head")
    assert review_id in {n["id"] for n in feed(c)["items"]}
    assert c.post(W + "/" + action, json={**version(pending), "remark": "DEMO review"}).status_code == 200
    assert review_id not in {n["id"] for n in feed(c)["items"]}  # no longer actionable
    signin(c)
    result = [n for n in feed(c)["items"] if n["type"] == kind]
    assert result
    notice_id = result[0]["id"]
    assert c.post(f"{N}/{notice_id}/read").status_code == 200
    first = next(n for n in feed(c)["items"] if n["id"] == notice_id)["read_at"]
    assert c.post(f"{N}/{notice_id}/read").status_code == 200
    assert next(n for n in feed(c)["items"] if n["id"] == notice_id)["read_at"] == first
    with owner() as db:
        db.execute("UPDATE contents SET archived_at=now() WHERE id=%s", (row["id"],))
    assert notice_id not in {n["id"] for n in feed(c)["items"]}


def test_hr_recipients_and_role_revocation(runtime_client):
    c = runtime_client
    with owner() as db:
        grant = db.execute(
            "INSERT INTO user_roles(user_id,role_id) SELECT %s,id FROM roles WHERE code='HR' RETURNING id", (uid("head"),)
        ).fetchone()["id"]
    try:
        signin(c)
        row = create(c, "DOCUMENT")
        assert c.post(W + "/submit", json=version(row)).status_code == 200
        signin(c, "head")
        with owner() as db:
            notice = db.execute(
                "SELECT id FROM notifications WHERE source_id=%s AND user_id=%s", (row["version_id"], uid("head"))
            ).fetchone()["id"]
        assert str(notice) in {n["id"] for n in feed(c)["items"]}
        with owner() as db:
            db.execute("DELETE FROM user_roles WHERE id=%s", (grant,))
        assert str(notice) not in {n["id"] for n in feed(c)["items"]}
    finally:
        with owner() as db:
            db.execute("DELETE FROM user_roles WHERE id=%s", (grant,))


def test_assignment_events_rollback_and_reminders(runtime_client, runtime_url):
    c = runtime_client
    task = uuid4()
    recipient = uuid4()
    with owner() as db:
        db.execute(
            "INSERT INTO users(id,employee_code,full_name,department_id,password_hash) SELECT %s,%s,'DEMO reminder test',department_id,password_hash FROM users WHERE id=%s",
            (recipient, str(recipient), uid("other")),
        )
    # A rolled-back assignment cannot leave a notification behind.
    with owner() as db:
        db.execute("INSERT INTO reading_assignments(id,user_id,version_id) VALUES (%s,%s,%s)", (task, recipient, uid("docv1")))
        db.rollback()
        assert not db.execute("SELECT 1 FROM notifications WHERE source_id=%s", (task,)).fetchone()
    with owner() as db:
        db.execute(
            "INSERT INTO reading_assignments(id,user_id,version_id,due_at) VALUES (%s,%s,%s,now()+interval '12 hours')",
            (task, recipient, uid("docv1")),
        )

    def tick(_):
        with psycopg.connect(runtime_url) as db:
            db.execute("SELECT jkc_refresh_due_notifications()")

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(tick, range(2)))
    signin(c, "other")
    with owner() as db:
        types = [n["type"] for n in db.execute("SELECT type FROM notifications WHERE source_id=%s", (task,))]
        assert sorted(types) == ["READING_ASSIGNED", "READING_DUE_SOON"]
        db.execute("UPDATE reading_assignments SET due_at=now()-interval '1 hour' WHERE id=%s", (task,))
    tick(0)
    tick(0)
    with owner() as db:
        assert (
            db.execute("SELECT count(*) n FROM notifications WHERE source_id=%s AND type='READING_OVERDUE'", (task,)).fetchone()["n"] == 1
        )
        db.execute("INSERT INTO reading_acks(assignment_id) VALUES (%s)", (task,))
    with psycopg.connect(runtime_url, row_factory=dict_row) as db:
        db.execute("SELECT set_config('jkc.user_id',%s,true)", (str(recipient),))
        assert [r["type"] for r in db.execute("SELECT type FROM notifications WHERE source_id=%s", (task,))] == ["READING_ASSIGNED"]


def test_runtime_cannot_forge_or_read_other_inbox(runtime_client, runtime_url):
    signin(runtime_client)
    page = feed(runtime_client)
    assert runtime_client.get(N + "?page=0").status_code == 422
    assert runtime_client.get(N + "?pageSize=101").status_code == 422
    assert runtime_client.post(N + "/read-all", headers={"X-CSRF-Token": "bad"}).status_code == 403
    assert runtime_client.post(N + "/read-all").status_code == 200
    assert runtime_client.get(N + "?unreadOnly=true").json()["total"] == 0
    assert feed(runtime_client)["total"] == page["total"]
    with psycopg.connect(runtime_url) as db:
        assert db.execute("SELECT count(*) FROM notifications").fetchone()[0] == 0
        db.execute("SELECT set_config('jkc.user_id',%s,true)", (str(uid("admin")),))
        assert db.execute("SELECT count(*) FROM notifications WHERE user_id<>%s", (uid("admin"),)).fetchone()[0] == 0
    for query in [
        "INSERT INTO notifications(user_id,type) VALUES (gen_random_uuid(),'FAKE')",
        "UPDATE notifications SET payload='{}'",
        "UPDATE notifications SET user_id=gen_random_uuid()",
        "SELECT jkc_notify(gen_random_uuid(),'FAKE','reading',gen_random_uuid(),'x','fake','/')",
    ]:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with psycopg.connect(runtime_url) as db:
                db.execute(query)


def test_unauthenticated_inbox(client):
    assert client.get(N).status_code == 401


def test_course_review_assignment_and_completion(runtime_client, runtime_url):
    course, ver, assignment = uuid4(), uuid4(), uuid4()
    with owner() as db:
        db.execute(
            "INSERT INTO courses(id,code,title,created_by,owner_department_id) VALUES (%s,%s,'DEMO notification course',%s,%s)",
            (course, str(course), uid("employee"), uid("PRODUCTION")),
        )
        db.execute("INSERT INTO course_versions(id,course_id,version_number,pass_score,max_attempts) VALUES (%s,%s,1,70,3)", (ver, course))
        db.execute("UPDATE course_versions SET status='PENDING' WHERE id=%s", (ver,))
        assert {r["user_id"] for r in db.execute("SELECT user_id FROM notifications WHERE source_id=%s", (ver,))} == {uid("head")}
        db.execute("UPDATE course_versions SET status='APPROVED' WHERE id=%s", (ver,))
        assert db.execute(
            "SELECT 1 FROM notifications WHERE source_id=%s AND user_id=%s AND type='COURSE_APPROVED'", (ver, uid("employee"))
        ).fetchone()
        db.execute(
            "INSERT INTO course_assignments(id,course_version_id,user_id,due_at) VALUES (%s,%s,%s,now()+interval '12 hours')",
            (assignment, ver, uid("employee")),
        )
    with psycopg.connect(runtime_url) as db:
        db.execute("SELECT jkc_refresh_due_notifications()")
    signin(runtime_client)
    notices = feed(runtime_client)["items"]
    matching = [n for n in notices if n["href"] == "/learning/" + str(assignment)]
    assert {n["type"] for n in matching} == {"LEARNING_ASSIGNED", "LEARNING_DUE_SOON"}
    assert all(n["description"] == "DEMO notification course" for n in matching)
    with owner() as db:
        db.execute("UPDATE course_assignments SET completed_at=now() WHERE id=%s", (assignment,))
    matching = [n for n in feed(runtime_client)["items"] if n["href"] == "/learning/" + str(assignment)]
    assert [n["type"] for n in matching] == ["LEARNING_ASSIGNED"]


def test_pagination_and_department_change(runtime_client):
    signin(runtime_client)
    before = feed(runtime_client)["total"]
    with owner() as db:
        assignment = db.execute(
            "SELECT id FROM reading_assignments WHERE user_id=%s AND version_id=%s", (uid("employee"), uid("docv1"))
        ).fetchone()["id"]
        db.execute(
            """INSERT INTO notifications(user_id,type,source_kind,source_id,event_key,payload)
        SELECT %s,'READING_ASSIGNED','reading',%s,gen_random_uuid()::text,
        jsonb_build_object('title','DEMO pagination','href','/documents/'||%s::text) FROM generate_series(1,15)""",
            (uid("employee"), assignment, uid("doc")),
        )
    one = runtime_client.get(N + "?pageSize=3").json()
    two = runtime_client.get(N + "?pageSize=3&page=2").json()
    assert one["total"] == before + 15
    assert len(one["items"]) == len(two["items"]) == 3
    assert not {n["id"] for n in one["items"]} & {n["id"] for n in two["items"]}
    # A department-only resource disappears when the viewer changes department.
    signin(runtime_client)
    row = create(runtime_client)
    pending = runtime_client.post(W + "/submit", json=version(row)).json()
    signin(runtime_client, "head")
    assert runtime_client.post(W + "/approve", json=version(pending)).status_code == 200
    with owner() as db:
        task = db.execute(
            "INSERT INTO reading_assignments(user_id,version_id) VALUES (%s,%s) RETURNING id", (uid("other"), row["version_id"])
        ).fetchone()["id"]
        db.execute("UPDATE users SET department_id=%s WHERE id=%s", (uid("PRODUCTION"), uid("other")))
        notice = db.execute("SELECT id FROM notifications WHERE source_id=%s", (task,)).fetchone()["id"]
    try:
        signin(runtime_client, "other")
        assert str(notice) in {n["id"] for n in feed(runtime_client)["items"]}
        with owner() as db:
            db.execute("UPDATE users SET department_id=%s WHERE id=%s", (uid("TECHNICAL"), uid("other")))
        assert str(notice) not in {n["id"] for n in feed(runtime_client)["items"]}
        assert runtime_client.post(f"{N}/{notice}/read").status_code == 404
    finally:
        with owner() as db:
            db.execute("UPDATE users SET department_id=%s WHERE id=%s", (uid("TECHNICAL"), uid("other")))
