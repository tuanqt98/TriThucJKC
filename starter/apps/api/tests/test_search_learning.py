"""Indexed ACL search, versioned taxonomy, private lesson assets, schedules and certificates."""

# ruff: noqa: F811
from datetime import datetime, timedelta, timezone
from uuid import uuid4
import pytest
import psycopg
from app.seed import uid
from app.files import scanner
from test_sprint01 import owner, signin, runtime_url, runtime_client, learner, CleanScanner, png  # noqa: F401
from test_workflows import create, version

B = "/api/v1"
W = B + "/workspace"


@pytest.fixture(autouse=True)
def isolate():
    with owner() as db:
        existing = [r["id"] for r in db.execute("SELECT id FROM contents")]
    yield
    with owner() as db:
        db.execute("UPDATE contents SET archived_at=now() WHERE NOT(id=ANY(%s::uuid[]))", (existing,))


def identity(row):
    return {"course_id": row["id"], "version_id": row["version_id"], "revision": row["revision"]}


def course(c):
    signin(c)
    row = c.post(W + "/courses", json={"title": "DEMO · Đa phương tiện " + uuid4().hex}).json()
    payload = {
        "pass_score": 70,
        "max_attempts": 2,
        "lessons": [{"title": "Bài DEMO", "body": {"text": "Chỉ áp dụng tài liệu chính thức"}, "duration_minutes": 8}],
        "questions": [
            {
                "question": "Dùng DEMO ngay?",
                "options": [{"answer_text": "Không", "is_correct": True}, {"answer_text": "Có", "is_correct": False}],
            }
        ],
    }
    result = c.put(W + "/courses", json={**identity(row), **payload})
    assert result.status_code == 200, result.text
    return result.json(), payload


def workspace(c, row):
    return next(v for v in c.get(W + "/courses").json() if v["version_id"] == row["version_id"])


def publish(c, row):
    pending = c.post(W + "/courses/submit", json=identity(row))
    assert pending.status_code == 200, pending.text
    signin(c, "head")
    result = c.post(W + "/courses/approve", json=identity(pending.json()))
    assert result.status_code == 200, result.text
    return result.json()


def test_library_server_pages_filters_and_versioned_labels(runtime_client):
    c = runtime_client
    signin(c, "admin")
    tag = c.post(B + "/taxonomy/tag", json={"label": "DEMO " + uuid4().hex}).json()["id"]
    eq = c.post(
        B + "/taxonomy/equipment", json={"name": "Máy thử DEMO", "code": "DEMO-" + uuid4().hex, "process_id": str(uid("OFFSET"))}
    ).json()["id"]
    signin(c)
    prefix = "DEMO Tìm không dấu " + uuid4().hex
    created = []
    for n in range(10):
        row = create(c)
        r = c.put(
            W + "/contents",
            json={
                **version(row),
                "title": prefix + f" {n}",
                "body": {"text": "Lệch màu đã xác minh"},
                "process_id": str(uid("OFFSET")),
                "equipment_id": eq,
                "tag_ids": [tag],
            },
        )
        assert r.status_code == 200, r.text
        pending = c.post(W + "/contents/submit", json=version(r.json())).json()
        signin(c, "head")
        r = c.post(W + "/contents/approve", json=version(pending))
        assert r.status_code == 200, r.text
        created.append(r.json())
        signin(c)
    query = {"q": prefix, "pageSize": 3, "tagId": tag, "equipmentId": eq, "sort": "title"}
    data = c.get(B + "/library", params=query)
    assert data.status_code == 200, data.text
    data = data.json()
    assert data["total"] == 10 and len(data["items"]) == 3 and data["pages"] == 4
    ids = []
    for page in range(1, 5):
        ids += [r["id"] for r in c.get(B + "/library", params={**query, "page": page}).json()["items"]]
    assert len(set(ids)) == 10
    assert c.get(B + "/library", params={**query, "page": 999}).json()["page"] == 4
    assert c.get(B + "/library", params={"q": "lech mau da xac minh", "tagId": tag}).json()["total"] == 10
    assert c.get(B + "/library", params={**query, "equipmentId": str(uuid4())}).json()["total"] == 0
    first = created[0]
    draft = c.post(W + "/contents/fork", json=version(first)).json()
    own = next(r for r in c.get(W + "/contents").json() if r["version_id"] == draft["version_id"])
    assert own["tag_ids"] == [tag] and own["equipment_id"] == eq
    assert c.get(B + "/library", params=query).json()["total"] == 10
    signin(c, "other")
    private = c.get(B + "/library", params=query)
    assert private.status_code == 200, private.text
    assert private.json()["total"] == 0 and private.json()["facets"]["departments"] == []
    assert c.post(B + "/taxonomy/tag", json={"label": "unauthorized"}).status_code == 403


def test_media_edit_fork_and_private_download(runtime_client):
    c = runtime_client
    row, payload = course(c)
    v = workspace(c, row)
    lid = v["lessons"][0]["id"]
    c.app.dependency_overrides[scanner] = lambda: CleanScanner()
    try:
        upload = c.post(f"{B}/training/lessons/{lid}/assets", params=identity(row), files={"file": ("demo.png", png(), "image/png")})
        assert upload.status_code == 201, upload.text
        row["revision"] = upload.json()["revision"]
        aid = upload.json()["asset_id"]
        payload["lessons"][0]["id"] = lid
        payload["lessons"][0]["title"] = "Bài sửa DEMO"
        saved = c.put(W + "/courses", json={**identity(row), **payload})
        assert saved.status_code == 200, saved.text
        row = saved.json()
        assert c.get(f"{B}/training/versions/{row['version_id']}/assets").json()[0]["id"] == aid
        assert workspace(c, row)["lessons"][0]["id"] == lid
        approved = publish(c, row)
        signin(c, "admin")
        assert c.get(f"{B}/training/assets/{aid}/download").status_code == 404
        signin(c)
        assert c.get(f"{B}/training/assets/{aid}/download").status_code == 200
        assert c.request("DELETE", f"{B}/training/assets/{aid}", json=identity(approved)).status_code == 409
        fork = c.post(W + "/courses/fork", json=identity(approved))
        assert fork.status_code == 200, fork.text
        clone = c.get(f"{B}/training/versions/{fork.json()['version_id']}/assets").json()[0]
        assert clone["id"] != aid and clone["lesson_id"] != lid
        assert c.get(f"{B}/training/assets/{clone['id']}/download").content == c.get(f"{B}/training/assets/{aid}/download").content
        removed = c.request("DELETE", f"{B}/training/assets/{clone['id']}", json=identity(fork.json()))
        assert removed.status_code == 200, removed.text
        assert c.get(f"{B}/training/assets/{clone['id']}/download").status_code == 404
        assert c.get(f"{B}/training/assets/{aid}/download").status_code == 200
    finally:
        c.app.dependency_overrides.clear()


def test_schedule_blocks_progress_quiz_and_certificate(runtime_client, learner, runtime_url):
    c = runtime_client
    row, _ = course(c)
    approved = publish(c, row)
    starts = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    with owner() as db:
        lesson_id = db.execute("SELECT id FROM lessons WHERE course_version_id=%s", (approved["version_id"],)).fetchone()["id"]
    result = c.post(W + "/courses/assign", json={**identity(approved), "user_id": str(learner["id"]), "starts_at": starts})
    assert result.status_code == 201, result.text
    signin(c, learner["name"])
    task = next(a for a in c.get(B + "/my/learning").json() if a["title"].startswith("DEMO · Đa phương tiện"))
    assert task["status"] == "SCHEDULED" and task["starts_at"]
    detail = c.get(B + "/my/learning/" + task["id"]).json()
    assert detail["duration_minutes"] == 8 and detail["total_lessons"] == 1
    assert detail["questions"] == [] and all(not lesson["body"] for lesson in detail["lessons"])
    assert c.post(f"{B}/my/learning/{task['id']}/quiz-attempts").status_code == 409
    assert c.post(f"{B}/my/learning/{task['id']}/lessons/{lesson_id}/complete").status_code == 409
    assert c.post(f"{B}/my/learning/{task['id']}/certificate").status_code == 409
    with psycopg.connect(runtime_url) as db:
        db.execute("SELECT set_config('jkc.user_id',%s,true)", (str(learner["id"]),))
        assert db.execute("SELECT count(*) FROM lessons WHERE course_version_id=%s", (approved["version_id"],)).fetchone()[0] == 0


def test_certificate_after_real_pass_is_immutable_and_scoped(runtime_client, learner):
    c = runtime_client
    row, _ = course(c)
    approved = publish(c, row)
    assert c.post(W + "/courses/assign", json={**identity(approved), "user_id": str(learner["id"])}).status_code == 201
    signin(c, learner["name"])
    task = next(a for a in c.get(B + "/my/learning").json() if a["title"].startswith("DEMO · Đa phương tiện"))
    detail = c.get(B + "/my/learning/" + task["id"]).json()
    lesson = detail["lessons"][0]
    assert detail["duration_minutes"] == 8
    assert c.post(f"{B}/my/learning/{task['id']}/certificate").status_code == 409
    assert c.post(f"{B}/my/learning/{task['id']}/lessons/{lesson['id']}/complete").status_code == 200
    attempt = c.post(f"{B}/my/learning/{task['id']}/quiz-attempts").json()["id"]
    question = detail["questions"][0]
    option = next(o for o in question["options"] if o["answer_text"] == "Không")
    r = c.post(f"{B}/quiz-attempts/{attempt}/submit", json={"answers": [{"question_id": question["id"], "option_id": option["id"]}]})
    assert r.status_code == 200, r.text
    cert = c.post(f"{B}/my/learning/{task['id']}/certificate")
    assert cert.status_code == 200, cert.text
    cert = cert.json()
    assert cert["score"] == 100 and cert["version_number"] == 1
    assert c.post(f"{B}/my/learning/{task['id']}/certificate").json()["id"] == cert["id"]
    with pytest.raises(psycopg.errors.RaiseException, match="immutable"):
        with owner() as db:
            db.execute("UPDATE training_certificates SET score=0 WHERE id=%s", (cert["id"],))
    signin(c, "admin")
    assert c.get(f"{B}/training/certificates/{cert['id']}").status_code == 404
    signin(c, "head")
    assert c.get(f"{B}/training/certificates/{cert['id']}").status_code == 200


def test_large_library_uses_index_and_returns_one_page(runtime_client):
    prefix = "DEMO-INDEX-" + uuid4().hex
    with owner() as db:
        db.execute(
            "INSERT INTO contents(code,kind,title,creator_id,owner_department_id,visibility) SELECT %s||n,'ARTICLE',%s||n,%s,%s,'DEPARTMENT' FROM generate_series(1,2100) n",
            (prefix, prefix, uid("employee"), uid("PRODUCTION")),
        )
        db.execute(
            "INSERT INTO content_versions(content_id,version_number,title,body,status,created_by) SELECT id,1,title,jsonb_build_object('text',title),'APPROVED',%s FROM contents WHERE code LIKE %s",
            (uid("employee"), prefix + "%"),
        )
        db.execute(
            "UPDATE contents c SET current_published_version_id=v.id FROM content_versions v WHERE v.content_id=c.id AND c.code LIKE %s",
            (prefix + "%",),
        )
        db.execute("ANALYZE content_versions")
        db.execute("SELECT gin_clean_pending_list('version_search_trgm')")
        db.execute("SET LOCAL enable_seqscan=off")
        plan = db.execute(
            "EXPLAIN SELECT id FROM content_versions WHERE status='APPROVED' AND search_text LIKE %s",
            ("%" + prefix[-4:].lower() + "2099%",),
        ).fetchall()
        assert "version_search_trgm" in str(plan)
    c = runtime_client
    signin(c)
    result = c.get(B + "/library", params={"q": prefix, "pageSize": 8, "page": 200})
    assert result.status_code == 200, result.text
    assert result.json()["total"] == 2100 and len(result.json()["items"]) == 8
    assert result.json()["page"] == 200


def test_video_ranges_malware_and_csrf(runtime_client):
    c = runtime_client
    row, _ = course(c)
    lid = workspace(c, row)["lessons"][0]["id"]

    class Reject:
        def scan(self, data):
            return False

    c.app.dependency_overrides[scanner] = lambda: Reject()
    try:
        denied = c.post(
            f"{B}/training/lessons/{lid}/assets",
            params=identity(row),
            files={"file": ("demo.mp4", b"\x00\x00\x00\x18ftypisom" + b"\0" * 24, "video/mp4")},
        )
        assert denied.status_code == 422
        c.app.dependency_overrides[scanner] = lambda: CleanScanner()
        assert (
            c.post(
                f"{B}/training/lessons/{lid}/assets",
                params=identity(row),
                files={"file": ("demo.png", png(), "image/png")},
                headers={"X-CSRF-Token": "bad"},
            ).status_code
            == 403
        )
        # Exercise the media-specific body limit beyond the original 10 MiB boundary.
        raw = b"\x00\x00\x00\x18ftypisom" + b"\0" * (11 * 1024 * 1024)
        uploaded = c.post(f"{B}/training/lessons/{lid}/assets", params=identity(row), files={"file": ("demo.mp4", raw, "video/mp4")})
        assert uploaded.status_code == 201, uploaded.text
        response = c.get(f"{B}/training/assets/{uploaded.json()['asset_id']}/download", headers={"Range": "bytes=0-7"})
        assert response.status_code == 206 and response.content == raw[:8]
        assert response.headers["cache-control"] == "no-store"
    finally:
        c.app.dependency_overrides.clear()
