"""Incident provenance and manager reports through restricted runtime connections."""

# ruff: noqa: F811
from io import BytesIO
from uuid import uuid4
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import psycopg
import pytest
from app.seed import uid
from app.report_excel import workbook
from test_sprint01 import owner, signin, runtime_url, runtime_client  # noqa: F401
from test_workflows import create, version
from test_document_authoring import hr, publish  # noqa: F401

B = "/api/v1"
W = B + "/workspace"


@pytest.fixture(autouse=True)
def isolate_content():
    with owner() as db:
        existing = [r["id"] for r in db.execute("SELECT id FROM contents")]
    yield
    with owner() as db:
        db.execute("UPDATE contents SET archived_at=now() WHERE NOT(id=ANY(%s::uuid[]))", (existing,))


def incident(c):
    result = c.post(
        W + "/incidents",
        json={
            "title": "DEMO · Nguồn " + uuid4().hex,
            "process_id": str(uid("OFFSET")),
            "severity": "MEDIUM",
            "symptoms": "Hiện tượng DEMO cần xác minh",
            "conditions": {"text": "Điều kiện DEMO"},
        },
    )
    assert result.status_code == 201, result.text
    row = result.json()
    solution = c.post(
        W + "/incidents/solutions",
        json={
            "incident_id": row["id"],
            "cause": "Giả thuyết DEMO",
            "steps": ["Ghi bằng chứng", "Đối chiếu quy định"],
            "outcome": "Kết quả DEMO",
        },
    )
    assert solution.status_code == 201, solution.text
    return row, solution.json()


def verified(c):
    signin(c)
    row, sol = incident(c)
    signin(c, "head")
    result = c.post(
        W + "/incidents/verify",
        json={
            "incident_id": row["id"],
            "incident_revision": row["revision"],
            "solution_id": sol["solution_id"],
            "revision": sol["solution_revision"],
            "verified_cause": "Nguyên nhân đã xác minh DEMO",
        },
    )
    assert result.status_code == 200, result.text
    signin(c)
    return {
        "incident_id": row["id"],
        "incident_revision": row["revision"],
        "solution_id": sol["solution_id"],
        "solution_revision": result.json()["solution_revision"],
    }


def test_verified_solution_to_reviewed_guide_and_source(runtime_client, runtime_url):
    c = runtime_client
    payload = verified(c)
    stale = c.post(W + "/incidents/guides", json={**payload, "incident_revision": 999})
    assert stale.status_code == 409, stale.text
    result = c.post(W + "/incidents/guides", json=payload)
    assert result.status_code == 201, result.text
    guide = result.json()
    assert c.post(W + "/incidents/guides", json=payload).json()["id"] == guide["id"]
    assert c.get(B + "/incidents/" + guide["id"]).status_code == 404
    assert len(c.get(f"{W}/incidents/{payload['incident_id']}/guides").json()) == 1
    pending = c.post(W + "/contents/submit", json=version(guide))
    assert pending.status_code == 200, pending.text
    assert c.post(W + "/contents/approve", json=version(pending.json())).status_code == 403
    signin(c, "admin")
    assert c.get(f"{W}/incidents/{payload['incident_id']}/guides").status_code == 404
    assert c.get(f"{B}/incident-guides/{guide['id']}/source").status_code == 404
    signin(c, "head")
    queue = c.get(W + "/contents").json()
    assert any(r["id"] == guide["id"] and r["can_review"] for r in queue)
    approved = c.post(W + "/contents/approve", json=version(pending.json()))
    assert approved.status_code == 200, approved.text
    signin(c)
    public = c.get(B + "/incidents/" + guide["id"])
    assert public.status_code == 200 and public.json()["kind"] == "INCIDENT_GUIDE"
    assert public.json()["body"]["3. Nguyên nhân đã xác minh"] == "Nguyên nhân đã xác minh DEMO"
    source = c.get(f"{B}/incident-guides/{guide['id']}/source")
    assert source.status_code == 200 and source.json()["solution_id"] == payload["solution_id"]
    assert source.json()["verified_by"] and source.json()["verified_at"]
    with pytest.raises(psycopg.errors.RaiseException, match="immutable"):
        with owner() as db:
            db.execute("DELETE FROM incident_guide_links WHERE solution_id=%s", (payload["solution_id"],))
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with psycopg.connect(runtime_url) as db:
            db.execute("UPDATE incident_guide_links SET created_at=now()")


def test_unverified_solution_and_cross_department_cannot_create_guide(runtime_client):
    c = runtime_client
    signin(c)
    row, sol = incident(c)
    payload = {
        "incident_id": row["id"],
        "incident_revision": row["revision"],
        "solution_id": sol["solution_id"],
        "solution_revision": sol["solution_revision"],
    }
    assert c.post(W + "/incidents/guides", json=payload).status_code == 409
    signin(c, "other")
    assert c.post(W + "/incidents/guides", json=payload).status_code == 404


@pytest.mark.parametrize("username", ["employee", "admin"])
def test_manager_reports_and_exports_deny_unscoped_roles(runtime_client, username):
    c = runtime_client
    signin(c, username)
    for path in [
        "/reports/catalog",
        "/reports/reading",
        "/reports/training",
        "/reports/approvals",
        "/reports/incidents",
        "/reports/reading/export",
    ]:
        assert c.get(B + path).status_code == 403, path


def test_report_scope_pagination_filters_and_export_agree(runtime_client, hr):
    c = runtime_client
    signin(c)
    prefix = "DEMO · REPORT " + uuid4().hex
    ids = []
    for index in range(3):
        row = create(c, "DOCUMENT")
        saved = c.put(W + "/contents", json={**version(row), "title": prefix + f" {index}", "body": {"text": "DEMO"}})
        assert saved.status_code == 200, saved.text
        approved = publish(c, saved.json())
        with owner() as db:
            task = db.execute(
                "INSERT INTO reading_assignments(user_id,version_id,due_at) VALUES (%s,%s,now()-interval '1 day') RETURNING id",
                (uid("employee"), approved["version_id"]),
            ).fetchone()["id"]
            ids.append(str(task))
            if index == 0:
                db.execute("INSERT INTO reading_acks(assignment_id) VALUES (%s)", (task,))
    signin(c, "head")
    catalog = c.get(B + "/reports/catalog")
    assert catalog.status_code == 200, catalog.text
    assert {r["id"] for r in catalog.json()["departments"]} == {str(uid("PRODUCTION"))}
    query = {"q": prefix, "pageSize": 1}
    first = c.get(B + "/reports/reading", params=query)
    assert first.status_code == 200, first.text
    data = first.json()
    assert data["total"] == 3 and data["summary"] == {"READ": 1, "OVERDUE": 2}
    pages = [c.get(B + "/reports/reading", params={**query, "page": n}).json()["items"][0]["id"] for n in range(1, 4)]
    assert set(pages) == set(ids)
    filtered = c.get(B + "/reports/reading", params={"q": prefix, "status": "OVERDUE"}).json()
    assert filtered["total"] == 2
    export = c.get(B + "/reports/reading/export", params={"q": prefix, "status": "OVERDUE", "departmentId": str(uid("PRODUCTION"))})
    assert export.status_code == 200, export.text if export.status_code != 200 else ""
    assert export.headers["cache-control"] == "no-store"
    with ZipFile(BytesIO(export.content)) as archive:
        for name in archive.namelist():
            if name.endswith((".xml", ".rels")):
                ET.fromstring(archive.read(name))
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        assert len(sheet.findall("s:sheetData/s:row", ns)) == 3  # header plus both filtered rows, not just the UI page
        metadata = archive.read("xl/worksheets/sheet2.xml").decode()
        assert "Sản xuất" in metadata and str(uid("PRODUCTION")) not in metadata
    for endpoint in ["reading", "training", "approvals", "incidents"]:
        denied = c.get(f"{B}/reports/{endpoint}", params={"departmentId": str(uid("TECHNICAL"))})
        assert denied.status_code == 403, denied.text
    assert c.get(B + "/reports/reading", params={"since": "2026-02-02", "until": "2026-02-01"}).status_code == 422
    assert c.get(B + "/reports/reading", params={"since": "2020-01-01", "until": "2026-01-01"}).status_code == 422
    signin(c, "other")
    assert c.get(B + "/reports/reading", params={"q": prefix}).json()["total"] == 0


def test_incident_report_recurrence_and_pending_guide_wait(runtime_client):
    c = runtime_client
    payload = verified(c)
    guide = c.post(W + "/incidents/guides", json=payload).json()
    pending = c.post(W + "/contents/submit", json=version(guide))
    assert pending.status_code == 200, pending.text
    occurrence = {"incident_id": payload["incident_id"], "request_key": str(uuid4()), "note": "DEMO tái diễn"}
    assert c.post(W + "/incidents/occurrences", json=occurrence).status_code == 201
    assert c.post(W + "/incidents/occurrences", json=occurrence).status_code == 201
    signin(c, "head")
    report = c.get(B + "/reports/incidents")
    assert report.status_code == 200, report.text
    item = next(r for r in report.json()["items"] if r["id"] == payload["incident_id"])
    assert item["recurrences"] == item["total_recurrences"] == 1
    assert item["verified_solutions"] == 1 and item["published_guides"] == 0
    approvals = c.get(B + "/reports/approvals", params={"status": "PENDING"})
    assert approvals.status_code == 200, approvals.text
    item = next(r for r in approvals.json()["items"] if r["title"] == item["title"])
    assert item["kind"] == "INCIDENT_GUIDE" and item["wait_hours"] >= 0


def test_xlsx_text_cannot_become_formula_or_break_xml():
    raw = workbook([("Bao cao", [['=HYPERLINK("https://invalid")', "+1", "@cmd", "<DEMO> & \x00", 12.5, None]])])
    with ZipFile(BytesIO(raw)) as archive:
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    assert sheet.findall(".//s:f", ns) == []
    assert sheet.find(".//s:c", ns).attrib["t"] == "inlineStr"
    assert sheet.findall(".//s:t", ns)[3].text == "<DEMO> & "


def test_training_scores_and_new_course_approval_clock(runtime_client):
    c = runtime_client
    signin(c)
    title = "DEMO · Thi báo cáo " + uuid4().hex
    row = c.post(W + "/courses", json={"title": title}).json()

    def ident(v):
        return {"course_id": v["id"], "version_id": v["version_id"], "revision": v["revision"]}

    row = c.put(
        W + "/courses",
        json={
            **ident(row),
            "pass_score": 70,
            "max_attempts": 1,
            "lessons": [{"title": "DEMO", "body": {"text": "Cần xác minh trước khi áp dụng"}}],
            "questions": [
                {
                    "question": "Áp dụng ngay?",
                    "options": [{"answer_text": "Không", "is_correct": True}, {"answer_text": "Có", "is_correct": False}],
                }
            ],
        },
    ).json()
    pending = c.post(W + "/courses/submit", json=ident(row))
    assert pending.status_code == 200, pending.text
    signin(c, "head")
    result = c.get(B + "/reports/approvals", params={"q": title})
    assert result.status_code == 200, result.text
    waiting = result.json()["items"][0]
    assert waiting["kind"] == "COURSE" and waiting["requested_at"] and waiting["wait_hours"] >= 0
    approved = c.post(W + "/courses/approve", json=ident(pending.json()))
    assert approved.status_code == 200, approved.text
    assigned = c.post(W + "/courses/assign", json={**ident(approved.json()), "user_id": str(uid("employee"))})
    assert assigned.status_code == 201, assigned.text
    signin(c)
    task = next(a for a in c.get(B + "/my/learning").json() if a["title"] == title)
    detail = c.get(B + "/my/learning/" + task["id"]).json()
    lesson = detail["lessons"][0]
    assert c.post(f"{B}/my/learning/{task['id']}/lessons/{lesson['id']}/complete").status_code == 200
    attempt = c.post(f"{B}/my/learning/{task['id']}/quiz-attempts").json()["id"]
    question = detail["questions"][0]
    wrong = next(o for o in question["options"] if o["answer_text"] == "Có")
    submitted = c.post(f"{B}/quiz-attempts/{attempt}/submit", json={"answers": [{"question_id": question["id"], "option_id": wrong["id"]}]})
    assert submitted.status_code == 200, submitted.text
    signin(c, "head")
    report = c.get(B + "/reports/training", params={"q": title})
    assert report.status_code == 200, report.text
    item = report.json()["items"][0]
    assert item["status"] == "FAILED" and item["attempts"] == 1
    assert item["best_score"] == item["latest_score"] == 0
    assert item["completed_lessons"] == item["total_lessons"] == 1
    assert "questions" not in item and "answers" not in item


def test_private_reading_title_and_count_do_not_leak_to_manager(runtime_client):
    c = runtime_client
    title = "DEMO · Bí mật báo cáo " + uuid4().hex
    with owner() as db:
        cid = db.execute(
            "INSERT INTO contents(code,kind,title,owner_department_id,creator_id,visibility) VALUES (%s,'DOCUMENT',%s,%s,%s,'RESTRICTED') RETURNING id",
            (uuid4().hex, title, uid("PRODUCTION"), uid("employee")),
        ).fetchone()["id"]
        vid = db.execute(
            "INSERT INTO content_versions(content_id,version_number,body,status,created_by) VALUES (%s,1,'{}','APPROVED',%s) RETURNING id",
            (cid, uid("employee")),
        ).fetchone()["id"]
        db.execute("UPDATE contents SET current_published_version_id=%s WHERE id=%s", (vid, cid))
        db.execute("INSERT INTO reading_assignments(user_id,version_id) VALUES (%s,%s)", (uid("employee"), vid))
    signin(c, "head")
    result = c.get(B + "/reports/reading", params={"q": title})
    assert result.status_code == 200, result.text
    assert result.json()["total"] == 0 and result.json()["summary"] == {}
    exported = c.get(B + "/reports/reading/export", params={"q": title})
    assert exported.status_code == 200
    with ZipFile(BytesIO(exported.content)) as archive:
        assert title not in archive.read("xl/worksheets/sheet1.xml").decode()
