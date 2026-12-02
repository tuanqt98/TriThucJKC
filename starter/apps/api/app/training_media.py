"""Scanned private lesson media, scheduled access and immutable completion certificates."""

import hashlib
import os
import re
import stat
from datetime import datetime
from uuid import UUID, uuid4
from urllib.parse import quote
from fastapi import APIRouter, Depends, File, UploadFile, Request, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel
from psycopg.types.json import Jsonb
from psycopg.errors import RaiseException
from app.db import DB
from app.config import settings
from app.permissions import current_user, fail
from app.files import scanner, Scanner, filename_safe, normalize
from app.training_authoring import CourseVersionInput

router = APIRouter(prefix="/api/v1", tags=["Training media and certificates"])


class TrainingAsset(BaseModel):
    id: UUID
    lesson_id: UUID | None
    course_version_id: UUID
    filename: str
    mime_type: str
    byte_size: int
    created_at: datetime


class Certificate(BaseModel):
    id: UUID
    assignment_id: UUID
    user_id: UUID
    course_version_id: UUID
    learner_name: str
    course_title: str
    version_number: int
    score: float
    completed_at: datetime
    issued_at: datetime


def change(conn, action, payload, request):
    try:
        return conn.execute(
            "SELECT jkc_training_asset_write(%s,%s,%s) AS result", (action, Jsonb(payload), request.state.request_id)
        ).fetchone()["result"]
    except RaiseException as exc:
        conn.rollback()
        if exc.diag.message_primary == "JKC_NOT_FOUND":
            fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy bài học của bạn.")
        if exc.diag.message_primary == "JKC_CONFLICT":
            fail(409, "VERSION_CONFLICT", "Khóa học đã thay đổi hoặc đã gửi duyệt. Tải lại trước khi tiếp tục.")
        raise


@router.get("/training/versions/{id}/assets", response_model=list[TrainingAsset])
def assets(id: UUID, user=Depends(current_user), conn=DB):
    if not conn.execute("SELECT jkc_training_asset_read(%s) AS ok", (id,)).fetchone()["ok"]:
        fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy khóa học được quyền xem.")
    return conn.execute(
        "SELECT * FROM training_assets WHERE course_version_id=%s AND lesson_id IS NOT NULL AND deleted_at IS NULL ORDER BY created_at,id",
        (id,),
    ).fetchall()


@router.post("/training/lessons/{lesson_id}/assets", response_model=dict, status_code=201)
def upload(
    lesson_id: UUID,
    request: Request,
    course_id: UUID = Query(),
    version_id: UUID = Query(),
    revision: int = Query(ge=1),
    file: UploadFile = File(),
    user=Depends(current_user),
    conn=DB,
    av: Scanner = Depends(scanner),
):
    workspace = conn.execute("SELECT jkc_course_workspace() AS rows").fetchone()["rows"]
    if not any(
        r["id"] == str(course_id)
        and r["version_id"] == str(version_id)
        and r["can_edit"]
        and r["status"] == "DRAFT"
        and any(lesson["id"] == str(lesson_id) for lesson in r["lessons"])
        for r in workspace
    ):
        fail(404, "RESOURCE_NOT_FOUND", "Chỉ tác giả được tải tệp vào bài học đã lưu của bản nháp.")
    name = filename_safe(file.filename)
    parts = []
    size = 0
    try:
        while chunk := file.file.read(65536):
            size += len(chunk)
            if size > 50 * 1024 * 1024:
                fail(413, "FILE_TOO_LARGE", "Video tối đa 50 MB; ảnh/PDF tối đa 10 MB.")
            parts.append(chunk)
    finally:
        file.file.close()
    raw = b"".join(parts)
    if not raw:
        fail(422, "VALIDATION_ERROR", "Tệp rỗng.")
    if not av.scan(raw):
        fail(422, "UNSAFE_FILE", "Tệp không vượt qua kiểm tra mã độc.")
    if name.lower().endswith(".mp4") and file.content_type == "video/mp4" and len(raw) > 12 and raw[4:8] == b"ftyp":
        data, mime = raw, "video/mp4"
    elif name.lower().endswith(".webm") and file.content_type == "video/webm" and raw.startswith(b"\x1aE\xdf\xa3"):
        data, mime = raw, "video/webm"
    else:
        if len(raw) > 10 * 1024 * 1024:
            fail(413, "FILE_TOO_LARGE", "Ảnh/PDF tối đa 10 MB.")
        data, mime = normalize(raw, name, file.content_type)
        if not av.scan(data):
            fail(422, "UNSAFE_FILE", "Tệp không vượt qua kiểm tra mã độc.")
    key = uuid4().hex
    root = settings().file_storage_path.resolve()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = root / key
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        result = change(
            conn,
            "upload",
            {
                "course_id": str(course_id),
                "version_id": str(version_id),
                "revision": revision,
                "lesson_id": str(lesson_id),
                "filename": name,
                "storage_key": key,
                "mime_type": mime,
                "byte_size": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            },
            request,
        )
        conn.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return result


@router.delete("/training/assets/{id}", response_model=dict)
def remove(id: UUID, data: CourseVersionInput, request: Request, user=Depends(current_user), conn=DB):
    return change(conn, "remove", {**data.model_dump(mode="json"), "asset_id": str(id)}, request)


@router.get("/training/assets/{id}/download", response_class=FileResponse)
def download(id: UUID, user=Depends(current_user), conn=DB):
    row = conn.execute("SELECT * FROM training_assets WHERE id=%s AND deleted_at IS NULL AND lesson_id IS NOT NULL", (id,)).fetchone()
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy tệp được quyền xem.")
    if not re.fullmatch(r"[a-f0-9]{32}", row["storage_key"]):
        fail(503, "FILE_UNAVAILABLE", "Tệp chưa sẵn sàng.")
    path = settings().file_storage_path.resolve() / row["storage_key"]
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_size != row["byte_size"]:
                raise OSError()
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
            if digest != row["sha256"]:
                raise OSError()
    except OSError:
        fail(503, "FILE_UNAVAILABLE", "Tệp thiếu hoặc không vượt qua kiểm tra toàn vẹn.")
    return FileResponse(
        path,
        media_type=row["mime_type"],
        headers={
            "Content-Disposition": ("attachment" if row["mime_type"] == "application/pdf" else "inline")
            + "; filename*=UTF-8''"
            + quote(row["filename"], safe=""),
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox; default-src 'none'",
        },
    )


@router.post("/my/learning/{id}/certificate", response_model=Certificate)
def issue(id: UUID, request: Request, user=Depends(current_user), conn=DB):
    try:
        return conn.execute("SELECT jkc_issue_certificate(%s,%s) AS result", (id, request.state.request_id)).fetchone()["result"]
    except RaiseException as exc:
        conn.rollback()
        if exc.diag.message_primary == "JKC_NOT_FOUND":
            fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy khóa học của bạn.")
        if exc.diag.message_primary == "JKC_CONFLICT":
            fail(409, "COURSE_NOT_COMPLETED", "Cần hoàn thành toàn bộ bài học và đạt bài thi để nhận chứng nhận.")
        raise


@router.get("/training/certificates/{id}", response_model=Certificate)
def certificate(id: UUID, user=Depends(current_user), conn=DB):
    row = conn.execute("SELECT * FROM training_certificates WHERE id=%s", (id,)).fetchone()
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy chứng nhận được quyền xem.")
    return row
