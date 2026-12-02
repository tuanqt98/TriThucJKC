from datetime import datetime
from uuid import UUID
from fastapi import APIRouter, Depends, Request
from psycopg.errors import RaiseException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field
from app.db import DB
from app.permissions import current_user, fail
from app.workflows import StrictInput
from app.workspace_schemas import VersionResult

router = APIRouter(prefix="/api/v1", tags=["Incident guides"])


class GuideInput(StrictInput):
    incident_id: UUID
    solution_id: UUID
    incident_revision: int = Field(ge=1)
    solution_revision: int = Field(ge=1)


class GuideLink(BaseModel):
    solution_id: UUID
    content_id: UUID
    version_id: UUID
    version_number: int
    title: str
    status: str
    created_at: datetime


class GuideSource(BaseModel):
    incident_id: UUID
    incident_code: str
    incident_title: str
    solution_id: UUID
    verified_at: datetime
    verified_by: str
    created_at: datetime
    recurrences: int


@router.post("/workspace/incidents/guides", response_model=VersionResult, status_code=201)
def create(data: GuideInput, request: Request, user=Depends(current_user), conn=DB):
    try:
        return conn.execute(
            "SELECT jkc_incident_guide_create(%s,%s) AS result", (Jsonb(data.model_dump(mode="json")), request.state.request_id)
        ).fetchone()["result"]
    except RaiseException as exc:
        conn.rollback()
        errors = {
            "JKC_NOT_FOUND": (404, "RESOURCE_NOT_FOUND", "Không tìm thấy hồ sơ trong phạm vi của bạn."),
            "JKC_FORBIDDEN": (403, "FORBIDDEN", "Chỉ người ghi nhận, đề xuất hoặc trưởng bộ phận được tổng hợp hướng dẫn."),
            "JKC_CONFLICT": (
                409,
                "VERSION_CONFLICT",
                "Phương án chưa xác minh, dữ liệu đã thay đổi hoặc đã có người tạo hướng dẫn. Tải lại hồ sơ.",
            ),
        }
        if exc.diag.message_primary in errors:
            fail(*errors[exc.diag.message_primary])
        raise


@router.get("/workspace/incidents/{id}/guides", response_model=list[GuideLink])
def links(id: UUID, user=Depends(current_user), conn=DB):
    try:
        return conn.execute("SELECT jkc_incident_guides(%s) AS result", (id,)).fetchone()["result"]
    except RaiseException:
        conn.rollback()
        fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy hồ sơ trong phạm vi của bạn.")


@router.get("/incident-guides/{id}/source", response_model=GuideSource)
def source(id: UUID, user=Depends(current_user), conn=DB):
    row = conn.execute("SELECT jkc_incident_guide_source(%s) AS result", (id,)).fetchone()["result"]
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Chưa có nguồn được quyền xem.")
    return row
