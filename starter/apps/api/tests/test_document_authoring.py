"""Version metadata, published history and draft-only attachment changes through runtime RLS."""

# ruff: noqa: F811
from datetime import datetime, timezone, timedelta
import psycopg
import pytest
from app.seed import uid
from app.files import scanner
from test_sprint01 import owner, signin, runtime_url, runtime_client, CleanScanner, png  # noqa: F401
from test_workflows import create, version

B = "/api/v1"
W = B + "/workspace/contents"


@pytest.fixture(autouse=True)
def isolate_documents():
    with owner() as db:
        existing = [r["id"] for r in db.execute("SELECT id FROM contents")]
    yield
    with owner() as db:
        db.execute("UPDATE contents SET archived_at=now() WHERE NOT(id=ANY(%s::uuid[]))", (existing,))


@pytest.fixture()
def hr():
    with owner() as db:
        grant = db.execute(
            "INSERT INTO user_roles(user_id,role_id,scope_department_id) SELECT %s,id,%s FROM roles WHERE code='HR' RETURNING id",
            (uid("head"), uid("PRODUCTION")),
        ).fetchone()["id"]
    yield
    with owner() as db:
        db.execute("DELETE FROM user_roles WHERE id=%s", (grant,))


def save(c, row, **extra):
    r = c.put(W, json={**version(row), "body": {"Z. An toàn": "Chú ý", "A. Thao tác": "Thực hiện"}, **extra})
    assert r.status_code == 200, r.text
    return r.json()


def publish(c, row):
    p = c.post(W + "/submit", json=version(row))
    assert p.status_code == 200, p.text
    signin(c, "head")
    approved = c.post(W + "/approve", json=version(p.json()))
    assert approved.status_code == 200, approved.text
    signin(c)
    return approved.json()


def test_category_dates_order_and_immutable_history(runtime_client, hr):
    c = runtime_client
    signin(c)
    categories = c.get(B + "/document-categories").json()
    assert len(categories) == 4
    row = create(c, "DOCUMENT")
    future = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    first = save(
        c,
        row,
        category_id=categories[0]["id"],
        effective_at=future,
        section_order=["Z. An toàn", "A. Thao tác"],
        change_note="Ban hành lần đầu",
    )
    first = publish(c, first)
    doc = c.get(B + "/documents/" + row["id"]).json()
    assert doc["category_id"] == categories[0]["id"] and doc["effective_at"]
    assert doc["section_order"] == ["Z. An toàn", "A. Thao tác"]
    assert c.get(B + "/documents", params={"categoryId": categories[0]["id"]}).json()["total"] >= 1
    assert row["id"] not in {r["id"] for r in c.get(B + "/documents", params={"categoryId": categories[1]["id"]}).json()["items"]}
    second = c.post(W + "/fork", json=version(first)).json()
    second = save(
        c,
        second,
        category_id=categories[1]["id"],
        effective_at=None,
        section_order=["A. Thao tác", "Z. An toàn"],
        change_note="Đổi trình tự",
    )
    assert c.get(B + "/documents/" + row["id"]).json()["category_id"] == categories[0]["id"]
    second = publish(c, second)
    versions = c.get(B + "/documents/" + row["id"] + "/versions").json()
    assert versions["total"] == 2
    assert [r["version_number"] for r in versions["items"]] == [2, 1]
    assert versions["items"][1]["category_id"] == categories[0]["id"]
    assert versions["items"][0]["effective_at"] and versions["items"][0]["change_note"] == "Đổi trình tự"
    old = c.get(f"{B}/documents/{row['id']}/versions/{first['version_id']}")
    assert old.status_code == 200 and not old.json()["is_current"]
    draft = c.post(W + "/fork", json=version(second)).json()
    assert c.get(f"{B}/documents/{row['id']}/versions/{draft['version_id']}").status_code == 404
    signin(c, "other")
    assert c.get(f"{B}/documents/{row['id']}/versions").status_code == 404
    assert c.get(f"{B}/documents/{row['id']}/versions/{first['version_id']}").status_code == 404
    with pytest.raises(psycopg.errors.RaiseException, match="immutable"):
        with owner() as db:
            db.execute("UPDATE content_versions SET change_note='tamper' WHERE id=%s", (first["version_id"],))


def test_future_effective_date_blocks_ack(runtime_client, hr):
    c = runtime_client
    signin(c)
    row = create(c, "DOCUMENT")
    row = save(c, row, effective_at=(datetime.now(timezone.utc) + timedelta(days=1)).isoformat())
    approved = publish(c, row)
    signin(c, "head")
    result = c.post(
        B + "/workspace/reading", json={"content_id": row["id"], "version_id": approved["version_id"], "user_id": str(uid("employee"))}
    )
    assert result.status_code == 201, result.text
    signin(c)
    task = next(t for t in c.get(B + "/my/reading").json() if t["content_id"] == row["id"])
    r = c.post(f"{B}/reading-assignments/{task['id']}/acknowledge", json={"version_id": approved["version_id"]})
    assert r.status_code == 409, r.text
    with owner() as db:
        assert not db.execute("SELECT 1 FROM reading_acks WHERE assignment_id=%s", (task["id"],)).fetchone()


def test_attachment_sections_and_draft_removal(runtime_client):
    c = runtime_client
    # The test client app exposes its dependency override map.
    c.app.dependency_overrides[scanner] = lambda: CleanScanner()
    try:
        signin(c)
        row = create(c, "DOCUMENT")
        file = c.post(f"{B}/content-versions/{row['version_id']}/attachments", files={"file": ("demo.png", png(), "image/png")})
        assert file.status_code == 201, file.text
        aid = file.json()["id"]
        row = save(c, row, section_order=["Z. An toàn", "A. Thao tác"], attachment_sections={aid: "Z. An toàn"})
        assert c.get(f"{B}/content-versions/{row['version_id']}/attachments").json()[0]["section_key"] == "Z. An toàn"
        signin(c, "admin")
        assert c.delete(f"{B}/attachments/{aid}?revision={row['revision']}").status_code == 404
        signin(c)
        assert c.delete(f"{B}/attachments/{aid}?revision={row['revision']}", headers={"X-CSRF-Token": "bad"}).status_code == 403
        removed = c.delete(f"{B}/attachments/{aid}?revision={row['revision']}")
        assert removed.status_code == 200, removed.text
        assert c.get(f"{B}/attachments/{aid}/download").status_code == 404
        assert c.get(f"{B}/content-versions/{row['version_id']}/attachments").json() == []
        assert c.put(W, json={**version(row), "body": {"text": "stale"}}).status_code == 409
        with owner() as db:
            assert db.execute("SELECT deleted_at FROM attachments WHERE id=%s", (aid,)).fetchone()["deleted_at"]
    finally:
        c.app.dependency_overrides.clear()


def test_submitted_attachment_cannot_be_removed(runtime_client, hr):
    c = runtime_client
    c.app.dependency_overrides[scanner] = lambda: CleanScanner()
    try:
        signin(c)
        row = create(c, "DOCUMENT")
        uploaded = c.post(f"{B}/content-versions/{row['version_id']}/attachments", files={"file": ("evidence.png", png(), "image/png")})
        assert uploaded.status_code == 201, uploaded.text
        aid = uploaded.json()["id"]
        pending = c.post(W + "/submit", json=version(row)).json()
        assert c.delete(f"{B}/attachments/{aid}?revision={pending['revision']}").status_code == 409
        signin(c, "head")
        approved = c.post(W + "/approve", json=version(pending)).json()
        signin(c)
        assert c.delete(f"{B}/attachments/{aid}?revision={approved['revision']}").status_code == 409
        assert c.get(f"{B}/attachments/{aid}/download").status_code == 200
    finally:
        c.app.dependency_overrides.clear()


def test_invalid_metadata_rolls_back_and_private_helper_denied(runtime_client, runtime_url):
    c = runtime_client
    signin(c)
    row = create(c, "DOCUMENT")
    for extra in [
        {"section_order": ["missing"]},
        {"section_order": ["text", "text"]},
        {"attachment_sections": {str(uid("fake-file")): "text"}},
    ]:
        result = c.put(W, json={**version(row), "body": {"text": "Hello"}, **extra})
        assert result.status_code == 422, result.text
    assert c.put(W, json={**version(row), "body": {"text": "Valid"}}).status_code == 200
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with psycopg.connect(runtime_url) as db:
            db.execute("SELECT jkc_content_metadata(%s,'{}')", (row["version_id"],))
