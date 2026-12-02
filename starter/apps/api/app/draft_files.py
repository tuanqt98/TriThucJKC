from uuid import UUID
from fastapi import APIRouter, Depends, Query, Request
from psycopg.errors import RaiseException
from app.db import DB
from app.permissions import current_user, fail
from app.workspace_schemas import VersionResult

router = APIRouter(prefix="/api/v1/attachments", tags=["Files"])


@router.delete("/{id}", response_model=VersionResult)
def remove(id: UUID, request: Request, revision: int = Query(ge=1), user=Depends(current_user), conn=DB):
    try:
        return conn.execute("SELECT jkc_remove_draft_attachment(%s,%s,%s) AS result", (id, revision, request.state.request_id)).fetchone()[
            "result"
        ]
    except RaiseException as exc:
        conn.rollback()
        if exc.diag.message_primary == "JKC_NOT_FOUND":
            fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy tệp thuộc bản nháp của bạn.")
        if exc.diag.message_primary == "JKC_CONFLICT":
            fail(409, "VERSION_CONFLICT", "Bản nháp đã thay đổi hoặc đã gửi duyệt. Tải lại trước khi xóa tệp.")
        raise
