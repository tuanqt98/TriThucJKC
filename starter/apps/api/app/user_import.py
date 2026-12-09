"""Bounded XLSX account import; preview never writes and commit is all-or-nothing."""

from collections import Counter
from hashlib import sha256
from io import BytesIO
import json
from pathlib import PurePosixPath
import re
import secrets
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ValidationError

from app.administration import AdminCreateUser, catalog
from app.auth import create_user
from app.db import DB
from app.permissions import current_user, fail, require_role
from app.report_excel import NS, workbook

router = APIRouter(prefix="/api/v1/admin/users", tags=["Administration"])
HEADERS = ["Tên đăng nhập", "Mã nhân viên", "Họ và tên", "Mã phòng ban"]
MAX_ROWS = 100
MAX_FILE = 1024 * 1024
MAX_EXPANDED = 8 * 1024 * 1024
MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
N = {"s": NS}


class ImportRow(BaseModel):
    row: int
    username: str
    employee_code: str
    full_name: str
    department_code: str
    department_name: str | None = None
    errors: list[str]


class ImportPreview(BaseModel):
    fingerprint: str
    total: int
    valid: int
    can_import: bool
    rows: list[ImportRow]


def invalid(message="File Excel không hợp lệ. Hãy dùng file mẫu .xlsx, không có công thức hoặc liên kết ngoài."):
    fail(422, "INVALID_IMPORT_FILE", message)


def xml(archive, name):
    try:
        raw = archive.read(name).decode("utf-8-sig")
        # Reject DTD/entities before parsing; only UTF-8 OOXML is accepted.
        if "\x00" in raw or re.search(r"<!\s*(DOCTYPE|ENTITY)", raw, re.I):
            invalid()
        return ET.fromstring(raw)
    except (KeyError, UnicodeError, ET.ParseError, RuntimeError, NotImplementedError):
        invalid()


def read_rows(content):
    """Read typed cells without formula evaluation, archive extraction or external IO."""
    try:
        with ZipFile(BytesIO(content)) as archive:
            entries = archive.infolist()
            names = [item.filename for item in entries]
            if (
                len(entries) > 100
                or len(set(names)) != len(names)
                or sum(item.file_size for item in entries) > MAX_EXPANDED
                or any(item.flag_bits & 1 for item in entries)
                or any(".." in PurePosixPath(name).parts or name.startswith("/") for name in names)
                or any("vbaproject" in name.lower() or "externallinks/" in name.lower() or "embeddings/" in name.lower() for name in names)
            ):
                invalid()
            for name in names:
                if name.endswith(".rels"):
                    rels = xml(archive, name)
                    if any(rel.get("TargetMode", "").lower() == "external" for rel in rels):
                        invalid()
            book = xml(archive, "xl/workbook.xml")
            sheets = book.findall("s:sheets/s:sheet", N)
            target = next((s for s in sheets if s.get("name") == "Tai khoan"), None)
            if target is None:
                invalid("Thiếu sheet 'Tai khoan'. Tải file mẫu và giữ nguyên tên sheet, tiêu đề cột.")
            rel_id = target.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
            rels = xml(archive, "xl/_rels/workbook.xml.rels")
            target_path = next((r.get("Target", "") for r in rels if r.get("Id") == rel_id), "")
            path = target_path.lstrip("/") if target_path.startswith("/") else "xl/" + target_path
            if ".." in PurePosixPath(path).parts or not path.startswith("xl/worksheets/"):
                invalid()
            shared = []
            if "xl/sharedStrings.xml" in names:
                shared = [
                    "".join(t.text or "" for t in node.findall(".//s:t", N))
                    for node in xml(archive, "xl/sharedStrings.xml").findall("s:si", N)
                ]
            sheet = xml(archive, path)
            result = []
            previous = 0
            for row in sheet.findall("s:sheetData/s:row", N):
                number = int(row.get("r", "0"))
                if number <= previous or number > MAX_ROWS + 1:
                    invalid(f"Mỗi lần nhập tối đa {MAX_ROWS} dòng; xóa các dòng dư và giữ số dòng liên tục từ đầu file.")
                previous = number
                cells = [""] * 4
                seen = set()
                for cell in row.findall("s:c", N):
                    ref = cell.get("r", "")
                    if not re.fullmatch(r"[A-D]" + str(number), ref) or ref in seen or cell.find("s:f", N) is not None:
                        invalid()
                    seen.add(ref)
                    kind = cell.get("t", "n")
                    value = cell.findtext("s:v", default="", namespaces=N)
                    if kind == "inlineStr":
                        value = "".join(t.text or "" for t in cell.findall("s:is//s:t", N))
                    elif kind == "s":
                        index = int(value)
                        if index < 0 or index >= len(shared):
                            invalid()
                        value = shared[index]
                    elif kind == "str":
                        pass
                    elif not value:
                        value = ""
                    else:
                        invalid(f"Ô {ref}: nhập dạng Văn bản (Text), không dùng số/ngày hoặc công thức để tránh mất số 0 đầu mã.")
                    if len(value) > 512:
                        invalid(f"Ô {ref}: nội dung quá dài (tối đa 512 ký tự).")
                    cells[ord(ref[0]) - ord("A")] = value.strip()
                if number == 1:
                    if cells != HEADERS:
                        invalid("Tiêu đề cột không đúng. Giữ nguyên 4 cột trong file mẫu.")
                elif any(cells):
                    result.append((number, cells))
            if not previous or not result or not sheet.findall("s:sheetData/s:row[@r='1']", N):
                invalid("File chưa có danh sách tài khoản. Nhập dữ liệu từ dòng 2 của sheet 'Tai khoan'.")
            return result
    except (BadZipFile, ValueError, OverflowError, OSError):
        invalid()


def upload(file):
    try:
        if not (file.filename or "").lower().endswith(".xlsx"):
            invalid("Chỉ nhận file .xlsx. Hãy lưu lại file Excel đúng định dạng mẫu.")
        content = file.file.read(MAX_FILE + 1)
        if len(content) > MAX_FILE:
            fail(413, "FILE_TOO_LARGE", "File nhập tài khoản tối đa 1 MiB.")
        return content
    finally:
        file.file.close()


def preview(content, user, conn):
    raw = read_rows(content)
    departments = {d["code"]: d for d in catalog(user, conn)["departments"]}
    names = [values[0].lower() for _, values in raw]
    codes = [values[1] for _, values in raw]
    name_counts, code_counts = Counter(names), Counter(codes)
    existing = conn.execute(
        "SELECT username,employee_code FROM users WHERE lower(username::text)=ANY(%s) OR employee_code=ANY(%s)", (names, codes)
    ).fetchall()
    old_names = {str(row["username"]).lower() for row in existing if row["username"]}
    old_codes = {row["employee_code"] for row in existing}
    rows = []
    for number, values in raw:
        username, code, name, dept = values
        errors = []
        department = departments.get(dept)
        if not department or not department["active"]:
            errors.append("Mã phòng ban không tồn tại hoặc đã ngừng hoạt động.")
        if not re.fullmatch(r"[a-zA-Z0-9._-]{3,50}", username):
            errors.append("Tên đăng nhập: 3–50 ký tự, chỉ chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang.")
        if not 1 <= len(code) <= 50:
            errors.append("Mã nhân viên cần 1–50 ký tự.")
        if not 2 <= len(name) <= 150:
            errors.append("Họ tên cần 2–150 ký tự.")
        if name_counts[username.lower()] > 1:
            errors.append("Trùng tên đăng nhập trong file.")
        if code_counts[code] > 1:
            errors.append("Trùng mã nhân viên trong file.")
        if username.lower() in old_names:
            errors.append("Tên đăng nhập đã tồn tại.")
        if code in old_codes:
            errors.append("Mã nhân viên đã tồn tại.")
        rows.append(
            ImportRow(
                row=number,
                username=username,
                employee_code=code,
                full_name=name,
                department_code=dept,
                department_name=department["name"] if department else None,
                errors=errors,
            )
        )
    valid = sum(not row.errors for row in rows)
    # Bind confirmation to both the file and the department mapping reviewed by
    # the administrator. A renamed/reassigned/disabled department requires review.
    department_snapshot = {
        code: [str(departments[code]["id"]), departments[code]["revision"]]
        for code in sorted({row.department_code for row in rows})
        if code in departments
    }
    fingerprint = sha256(content + json.dumps(department_snapshot, sort_keys=True).encode()).hexdigest()
    return ImportPreview(fingerprint=fingerprint, total=len(rows), valid=valid, can_import=valid == len(rows), rows=rows)


@router.get("/import/template", response_class=Response, responses={200: {"content": {MIME: {}}}})
def template(user=Depends(current_user), conn=DB):
    require_role(user, "TECH_ADMIN")
    departments = catalog(user, conn)["departments"]
    content = workbook(
        [
            ("Tai khoan", [HEADERS]),
            ("Phong ban", [["Mã phòng ban", "Tên phòng ban"], *[[d["code"], d["name"]] for d in departments if d["active"]]]),
            (
                "Huong dan",
                [
                    ["Hướng dẫn nhập tài khoản JKC"],
                    ["Điền 4 cột của sheet Tai khoan, dữ liệu từ dòng 2. Giữ nguyên tiêu đề và tên sheet."],
                    ["Tên đăng nhập: 3–50 ký tự a-z, A-Z, 0-9, dấu chấm, gạch ngang hoặc gạch dưới."],
                    ["Mã nhân viên và mã phòng ban phải là Văn bản (Text) để giữ số 0 đầu. Mã phòng ban lấy từ sheet Phong ban."],
                    ["Tối đa 100 tài khoản/file, 1 MiB. Không thêm cột vai trò, mật khẩu, công thức hoặc liên kết ngoài."],
                    ["Chỉ tạo nhân viên mới. File có lỗi sẽ không tạo tài khoản nào; không cập nhật tài khoản đã tồn tại."],
                    [
                        "Mỗi người có mật khẩu tạm ngẫu nhiên và buộc đổi lần đầu. Tải file kết quả sau khi nhập và chuyển từng mật khẩu qua kênh riêng."
                    ],
                ],
            ),
        ],
        text_sheets={"Tai khoan": 4},
    )
    return excel(content, "jkc-mau-nhap-tai-khoan.xlsx")


def excel(content, filename):
    return Response(
        content, media_type=MIME, headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"}
    )


@router.post("/import/preview", response_model=ImportPreview)
def import_preview(file: UploadFile = File(...), user=Depends(current_user), conn=DB):
    require_role(user, "TECH_ADMIN")
    return preview(upload(file), user, conn)


@router.post("/import", response_class=Response, status_code=201, responses={201: {"content": {MIME: {}}}})
def import_users(
    request: Request,
    file: UploadFile = File(...),
    fingerprint: str = Form(..., pattern=r"^[a-f0-9]{64}$"),
    user=Depends(current_user),
    conn=DB,
):
    require_role(user, "TECH_ADMIN")
    content = upload(file)
    conn.execute("SELECT pg_advisory_xact_lock(hashtextextended('jkc_user_excel_import',0))")
    conn.execute("SELECT pg_advisory_xact_lock(710010)")
    checked = preview(content, user, conn)
    if checked.fingerprint != fingerprint:
        fail(409, "IMPORT_CHANGED", "File hoặc phòng ban đã thay đổi. Kiểm tra lại danh sách trước khi tạo tài khoản.")
    if not checked.can_import:
        fail(409, "IMPORT_CONFLICT", "Danh sách còn lỗi hoặc đã thay đổi. Kiểm tra lại file; chưa có tài khoản nào được tạo.")
    departments = {d["code"]: d["id"] for d in catalog(user, conn)["departments"]}
    output = [[*HEADERS, "Mật khẩu tạm", "Yêu cầu"]]
    for row in checked.rows:
        password = secrets.token_urlsafe(18)
        try:
            data = AdminCreateUser(
                username=row.username,
                employee_code=row.employee_code,
                full_name=row.full_name,
                department_id=departments[row.department_code],
                password=password,
            )
        except ValidationError:
            invalid("Dữ liệu tài khoản không hợp lệ. Kiểm tra lại file.")
        create_user(data, request, user, conn)
        output.append([row.username, row.employee_code, row.full_name, row.department_code, password, "Bắt buộc đổi khi đăng nhập lần đầu"])
    # No uploaded file or plaintext password is persisted. Existing per-user audits
    # contain IDs only; a lost download must be handled through password reset.
    response = excel(workbook([("Tai khoan da tao", output)], text_sheets={"Tai khoan da tao": 6}), "jkc-tai-khoan-da-tao.xlsx")
    response.status_code = 201
    return response
