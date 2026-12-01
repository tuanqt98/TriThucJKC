from uuid import UUID
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from app.db import DB
from app.permissions import current_user, fail, acl_params
from app.content import SELECT, BASE, detail
from app.schemas import ContentView, ContentPage

router = APIRouter(prefix="/api/v1", tags=["Documents"])
HISTORICAL = SELECT.replace("v.id=c.current_published_version_id", "v.content_id=c.id")


class DocumentCategory(BaseModel):
    id: UUID
    name: str
    slug: str


@router.get("/document-categories", response_model=list[DocumentCategory])
def categories(user=Depends(current_user), conn=DB):
    return conn.execute(
        "SELECT id,name,slug FROM categories WHERE slug IN ('doc-general','doc-process','doc-safety','doc-form') ORDER BY CASE slug WHEN 'doc-general' THEN 1 WHEN 'doc-process' THEN 2 WHEN 'doc-safety' THEN 3 ELSE 4 END"
    ).fetchall()


@router.get("/documents/{id}/versions", response_model=ContentPage)
def history(id: UUID, page: int = Query(1, ge=1, le=100000), pageSize: int = Query(20, ge=1, le=100), user=Depends(current_user), conn=DB):
    detail(conn, user, id, "DOCUMENT")
    params = {**acl_params(user), "id": id, "limit": pageSize, "offset": (page - 1) * pageSize}
    where = BASE + " AND c.id=%(id)s AND c.kind='DOCUMENT'"
    rows = conn.execute(
        HISTORICAL + " WHERE " + where + " ORDER BY v.version_number DESC LIMIT %(limit)s OFFSET %(offset)s", params
    ).fetchall()
    total = conn.execute(
        "SELECT count(*) n FROM contents c JOIN content_versions v ON v.content_id=c.id WHERE " + where, params
    ).fetchone()["n"]
    return {"items": rows, "total": total, "page": page, "pageSize": pageSize}


@router.get("/documents/{id}/versions/{version_id}", response_model=ContentView)
def historical_version(id: UUID, version_id: UUID, user=Depends(current_user), conn=DB):
    row = conn.execute(
        HISTORICAL + " WHERE " + BASE + " AND c.id=%(id)s AND v.id=%(version)s AND c.kind='DOCUMENT'",
        {**acl_params(user), "id": id, "version": version_id},
    ).fetchone()
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy phiên bản đã duyệt trong phạm vi của bạn.")
    return row
