"""User-scoped inbox; PostgreSQL RLS also checks the current resource permissions."""

from datetime import datetime
from uuid import UUID
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from app.db import DB
from app.permissions import current_user, fail

router = APIRouter(prefix="/api/v1/notifications", tags=["Notifications"])


class Notification(BaseModel):
    id: UUID
    type: str
    title: str
    description: str | None
    href: str
    created_at: datetime
    read_at: datetime | None


class NotificationPage(BaseModel):
    items: list[Notification]
    total: int
    unread_count: int
    page: int
    pageSize: int


VISIBLE = "user_id=%s AND jkc_notification_visible(source_kind,source_id,type)"


@router.get("", response_model=NotificationPage)
def inbox(
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=100),
    unreadOnly: bool = False,
    user=Depends(current_user),
    conn=DB,
):
    where = VISIBLE + (" AND read_at IS NULL" if unreadOnly else "")
    counts = conn.execute(
        f"SELECT count(*) AS total,count(*) FILTER(WHERE read_at IS NULL) AS unread FROM notifications WHERE {VISIBLE}",
        (user["id"],),
    ).fetchone()
    total = counts["unread"] if unreadOnly else counts["total"]
    rows = conn.execute(
        f"""SELECT id,type,payload->>'title' AS title,payload->>'description' AS description,payload->>'href' AS href,created_at,read_at
        FROM notifications WHERE {where} ORDER BY created_at DESC,id DESC LIMIT %s OFFSET %s""",
        (user["id"], pageSize, (page - 1) * pageSize),
    ).fetchall()
    return {"items": rows, "total": total, "unread_count": counts["unread"], "page": page, "pageSize": pageSize}


@router.post("/read-all", response_model=dict)
def read_all(user=Depends(current_user), conn=DB):
    result = conn.execute(f"UPDATE notifications SET read_at=now() WHERE {VISIBLE} AND read_at IS NULL", (user["id"],))
    return {"updated": result.rowcount}


@router.post("/{id}/read", response_model=dict)
def read(id: UUID, user=Depends(current_user), conn=DB):
    row = conn.execute(
        f"UPDATE notifications SET read_at=coalesce(read_at,now()) WHERE id=%s AND {VISIBLE} RETURNING id",
        (id, user["id"]),
    ).fetchone()
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy thông báo.")
    return {"message": "Đã đánh dấu đã đọc."}
