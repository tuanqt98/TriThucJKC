"""Excel import through runtime permissions, including atomicity and untrusted files."""

# ruff: noqa: F811
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from uuid import uuid4
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

from fastapi.testclient import TestClient

from app.main import create_app
from app.permissions import fail
from app.report_excel import NS, workbook
from app.user_import import HEADERS, MAX_EXPANDED, MAX_FILE, read_rows
from test_sprint01 import owner, signin, runtime_url, runtime_client  # noqa: F401

B = "/api/v1/admin/users/import"


def account(**changes):
    name = "excel-" + uuid4().hex[:16]
    return {"username": name, "employee_code": name, "full_name": "DEMO Nhập Excel", "department_code": "PRODUCTION", **changes}


def make_file(rows, headers=HEADERS):
    return workbook([("Tai khoan", [headers, *[[r["username"], r["employee_code"], r["full_name"], r["department_code"]] for r in rows]])])


def post(client, content, commit=False, fingerprint=None, filename="users.xlsx"):
    if commit and fingerprint is None:
        result = client.post(B + "/preview", files={"file": (filename, content)})
        if result.status_code != 200:
            return result
        fingerprint = result.json()["fingerprint"]
    return client.post(
        B if commit else B + "/preview",
        files={"file": (filename, content)},
        data={"fingerprint": fingerprint} if commit else {},
    )


def rewrite(content, path, replacement):
    output = BytesIO()
    with ZipFile(BytesIO(content)) as source, ZipFile(output, "w", ZIP_DEFLATED) as target:
        for name in source.namelist():
            if name != path:
                target.writestr(name, source.read(name))
        target.writestr(path, replacement)
    return output.getvalue()


def test_permissions_template_and_csrf(runtime_client):
    c = runtime_client
    content = make_file([account()])
    assert c.get(B + "/template").status_code == 401
    assert post(c, content).status_code == 401
    for name in ["employee", "head", "other"]:
        signin(c, name)
        assert c.get(B + "/template").status_code == 403
        assert post(c, content).status_code == 403
        assert post(c, content, True).status_code == 403
    signin(c, "admin")
    response = c.get(B + "/template")
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    with ZipFile(BytesIO(response.content)) as archive:
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        assert [t.text for t in sheet.findall(f".//{{{NS}}}t")] == HEADERS
        assert sheet.find(f"{{{NS}}}cols/{{{NS}}}col").get("style") == "1"
        assert b'numFmtId="49"' in archive.read("xl/styles.xml")
        assert "PRODUCTION" in archive.read("xl/worksheets/sheet2.xml").decode()
    del c.headers["X-CSRF-Token"]
    assert post(c, content).status_code == 403
    assert post(c, content, True).status_code == 403


def test_preview_commit_passwords_replay_and_audit(runtime_client):
    c = runtime_client
    signin(c, "admin")
    rows = [account(employee_code="00" + uuid4().hex[:12]), account()]
    content = make_file(rows)
    response = post(c, content)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["can_import"] and preview["valid"] == preview["total"] == 2
    assert preview["rows"][0]["employee_code"] == rows[0]["employee_code"]
    with owner() as conn:
        assert not conn.execute("SELECT 1 FROM users WHERE username=%s", (rows[0]["username"],)).fetchone()
    response = post(c, content, True, preview["fingerprint"])
    assert response.status_code == 201, response.text
    assert response.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert response.headers["cache-control"] == "no-store"
    with ZipFile(BytesIO(response.content)) as archive:
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        values = [
            ["".join(t.text or "" for t in cell.findall(f".//{{{NS}}}t")) for cell in r.findall(f"{{{NS}}}c")]
            for r in sheet.findall(f"{{{NS}}}sheetData/{{{NS}}}row")
        ]
    passwords = [r[4] for r in values[1:]]
    assert len(set(passwords)) == 2 and all(len(p) >= 12 for p in passwords)
    assert post(c, content, True).status_code == 409
    assert not post(c, content).json()["can_import"]
    with owner() as conn:
        users = conn.execute(
            "SELECT id,username,password_hash,must_change_password FROM users WHERE username=ANY(%s)", ([r["username"] for r in rows],)
        ).fetchall()
        assert len(users) == 2 and all(u["must_change_password"] for u in users)
        for u in users:
            roles = conn.execute(
                "SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=%s", (u["id"],)
            ).fetchall()
            assert [r["code"] for r in roles] == ["EMPLOYEE"]
        audits = conn.execute(
            "SELECT * FROM audit_logs WHERE entity_id=ANY(%s) AND action='USER_CREATED'", ([u["id"] for u in users],)
        ).fetchall()
        assert len(audits) == 2 and all(a["request_id"] for a in audits)
        assert all(p not in json.dumps(audits, default=str) for p in passwords)
    response = c.post("/api/v1/auth/login", json={"username": values[1][0], "password": passwords[0]})
    assert response.status_code == 200 and response.json()["must_change_password"]


def test_invalid_rows_never_partially_create(runtime_client):
    c = runtime_client
    signin(c, "admin")
    row = account()
    content = make_file([row, account(username="a b", full_name="X", department_code="DOES_NOT_EXIST")])
    response = post(c, content)
    assert response.status_code == 200
    data = response.json()
    assert data["valid"] == 1 and not data["can_import"]
    assert len(data["rows"][1]["errors"]) == 3
    assert post(c, content, True).status_code == 409
    assert post(c, make_file([row]), True, "0" * 64).status_code == 409
    with owner() as conn:
        assert not conn.execute("SELECT 1 FROM users WHERE username=%s", (row["username"],)).fetchone()
    duplicate = post(c, make_file([row, {**row, "username": row["username"].upper()}])).json()
    assert duplicate["valid"] == 0
    assert all(len(r["errors"]) == 2 for r in duplicate["rows"])


def test_failure_after_first_insert_rolls_back_everything(runtime_client, monkeypatch):
    import app.user_import as module

    original = module.create_user
    count = 0

    def fail_second(*args):
        nonlocal count
        count += 1
        if count == 2:
            fail(409, "VERSION_CONFLICT", "DEMO failure during import")
        return original(*args)

    monkeypatch.setattr(module, "create_user", fail_second)
    c = runtime_client
    signin(c, "admin")
    rows = [account(), account()]
    assert post(c, make_file(rows), True).status_code == 409
    with owner() as conn:
        assert not conn.execute("SELECT 1 FROM users WHERE username=ANY(%s)", ([r["username"] for r in rows],)).fetchone()


def test_concurrent_imports_create_once(runtime_client):
    c = runtime_client
    signin(c, "admin")
    cookie, csrf = c.cookies.get("jkc_session"), c.headers["X-CSRF-Token"]
    content = make_file([account()])

    def perform(_):
        with TestClient(
            create_app(), base_url="http://localhost:3000", headers={"Origin": "http://localhost:3000", "X-CSRF-Token": csrf}
        ) as client:
            client.cookies.set("jkc_session", cookie, domain="localhost.local", path="/api")
            return post(client, content, True).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(perform, range(2))) == [201, 409]


def test_department_changes_require_new_preview(runtime_client):
    from test_administration import create_department

    c = runtime_client
    signin(c, "admin")
    department = create_department(c)
    content = make_file([account(department_code=department["code"])])
    checked = post(c, content).json()
    payload = {k: v for k, v in department.items() if k not in ("id", "message")}
    changed = c.put("/api/v1/admin/departments/" + department["id"], json={**payload, "active": False})
    assert changed.status_code == 200, changed.text
    assert post(c, content, True, checked["fingerprint"]).status_code == 409
    current = post(c, content).json()
    assert not current["can_import"] and current["rows"][0]["errors"]


def test_file_limits_formulas_types_entities_and_external_links(runtime_client):
    c = runtime_client
    signin(c, "admin")
    valid = make_file([account()])
    assert post(c, valid, filename="users.xls").status_code == 422
    assert post(c, b"not-a-workbook").status_code == 422
    assert post(c, b"x" * (MAX_FILE + 1)).status_code == 413
    assert post(c, make_file([])).status_code == 422
    assert post(c, make_file([account() for _ in range(101)])).status_code == 422
    assert post(c, make_file([account()], headers=[*HEADERS, "Vai trò"])).status_code == 422
    with ZipFile(BytesIO(valid)) as archive:
        sheet = archive.read("xl/worksheets/sheet1.xml").decode()
    for extra in ['<f>HYPERLINK("https://example.invalid")</f>', "<f>1+1</f>"]:
        assert (
            post(
                c, rewrite(valid, "xl/worksheets/sheet1.xml", sheet.replace('<c r="A2" t="inlineStr">', '<c r="A2" t="inlineStr">' + extra))
            ).status_code
            == 422
        )
    assert post(c, make_file([account(employee_code=123)])).status_code == 422
    entity = '<!DOCTYPE workbook [<!ENTITY x "bad">]>'
    assert post(c, rewrite(valid, "xl/worksheets/sheet1.xml", entity + sheet)).status_code == 422
    rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="external" TargetMode="External" Target="https://example.invalid"/></Relationships>'
    assert post(c, rewrite(valid, "xl/worksheets/_rels/sheet1.xml.rels", rels)).status_code == 422
    assert post(c, rewrite(valid, "xl/vbaProject.bin", b"macro")).status_code == 422
    assert post(c, rewrite(valid, "big.xml", b"a" * (MAX_EXPANDED + 1))).status_code == 422


def test_shared_strings_and_leading_zero_text():
    valid = make_file([account(username="user001", employee_code="000012")])
    with ZipFile(BytesIO(valid)) as archive:
        sheet = archive.read("xl/worksheets/sheet1.xml").decode()
    sheet = sheet.replace('<c r="B2" t="inlineStr"><is><t xml:space="preserve">000012</t></is></c>', '<c r="B2" t="s"><v>0</v></c>')
    raw = rewrite(valid, "xl/worksheets/sheet1.xml", sheet)
    raw = rewrite(raw, "xl/sharedStrings.xml", f'<sst xmlns="{NS}"><si><t>000012</t></si></sst>')
    assert read_rows(raw)[0][1][1] == "000012"
