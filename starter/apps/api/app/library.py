"""One server snapshot for filtering, facets, counts and the requested page only."""

from typing import Literal, Optional
from uuid import UUID
from datetime import datetime
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from psycopg.errors import RaiseException, ForeignKeyViolation
from psycopg.types.json import Jsonb
from app.db import DB
from app.permissions import current_user, acl_params, fail
from app.content import SELECT, BASE, match, like_pattern, MAX_TERMS
from app.schemas import ContentView
from app.workflows import StrictInput

router = APIRouter(prefix="/api/v1", tags=["Library search"])


class LibraryPage(BaseModel):
    items: list[ContentView]
    total: int
    page: int
    pageSize: int
    pages: int
    facets: dict
    summary: dict
    required: list[ContentView]
    generated_at: datetime


class TaxonomyInput(StrictInput):
    label: str = Field(default="", max_length=60)
    name: str = Field(default="", max_length=150)
    code: str = Field(default="", max_length=50)
    process_id: Optional[UUID] = None


@router.get("/taxonomy", response_model=dict)
def taxonomy(user=Depends(current_user), conn=DB):
    return {
        "tags": conn.execute("SELECT id,label FROM tags ORDER BY label,id").fetchall(),
        "equipment": conn.execute("SELECT id,code,name,process_id FROM equipment ORDER BY name,id").fetchall(),
    }


@router.post("/taxonomy/{kind}", response_model=dict, status_code=201)
def create_taxonomy(kind: Literal["tag", "equipment"], data: TaxonomyInput, request: Request, user=Depends(current_user), conn=DB):
    try:
        return {
            "id": conn.execute(
                "SELECT jkc_taxonomy_create(%s,%s,%s) AS id", (kind, Jsonb(data.model_dump(mode="json")), request.state.request_id)
            ).fetchone()["id"]
        }
    except (RaiseException, ForeignKeyViolation) as exc:
        conn.rollback()
        reason = exc.diag.message_primary
        if reason == "JKC_FORBIDDEN":
            fail(403, "FORBIDDEN", "Chỉ quản trị kỹ thuật được thêm danh mục thẻ và thiết bị.")
        if reason == "JKC_CONFLICT":
            fail(409, "VERSION_CONFLICT", "Mã thiết bị đã tồn tại.")
        fail(422, "VALIDATION_ERROR", "Kiểm tra tên, mã và công đoạn.")


READING = """CASE WHEN a.id IS NULL THEN 'NOT_ASSIGNED' WHEN k.acknowledged_at IS NOT NULL THEN 'ACKNOWLEDGED'
 WHEN a.due_at<now() THEN 'OVERDUE' ELSE 'PENDING' END"""


@router.get("/library", response_model=LibraryPage)
def library(
    kind: Literal["KNOWLEDGE", "DOCUMENT", "ARTICLE", "INCIDENT_GUIDE", "ALL"] = "KNOWLEDGE",
    q: str = Query("", max_length=200),
    processId: Optional[UUID] = None,
    equipmentId: Optional[UUID] = None,
    tagId: Optional[UUID] = None,
    department: str = Query("", max_length=36),
    categoryId: Optional[UUID] = None,
    version: Optional[int] = Query(None, ge=1),
    reading: Literal["", "PENDING", "ACKNOWLEDGED", "OVERDUE", "NOT_ASSIGNED"] = "",
    required: Literal["", "yes", "no"] = "",
    publication: Literal["", "APPROVED", "EFFECTIVE", "SCHEDULED"] = "",
    sort: Literal["newest", "oldest", "title"] = "newest",
    page: int = Query(1, ge=1, le=1000000),
    pageSize: int = Query(12, ge=1, le=100),
    user=Depends(current_user),
    conn=DB,
):
    terms = q.split()[:MAX_TERMS]
    params = {
        **acl_params(user),
        **{f"t{i}": like_pattern(t) for i, t in enumerate(terms)},
        "process": processId,
        "equipment": equipmentId,
        "tag": tagId,
        "dept": department,
        "category": categoryId,
        "version": version,
        "reading": reading,
        "required": required,
        "publication": publication,
        "kind": kind,
        "page": page,
        "size": pageSize,
    }
    where = BASE + " AND " + match(len(terms))
    where += " AND (%(process)s::uuid IS NULL OR v.process_id=%(process)s OR (v.process_id IS NULL AND EXISTS(SELECT 1 FROM content_processes cp WHERE cp.content_id=c.id AND cp.process_id=%(process)s)))"
    where += " AND (%(equipment)s::uuid IS NULL OR v.equipment_id=%(equipment)s) AND (%(tag)s::uuid IS NULL OR EXISTS(SELECT 1 FROM version_tags vt WHERE vt.version_id=v.id AND vt.tag_id=%(tag)s))"
    group = "c.kind='DOCUMENT'" if kind == "DOCUMENT" else "true" if kind == "ALL" else "c.kind IN ('ARTICLE','INCIDENT_GUIDE')"
    order = {"newest": "stamp DESC NULLS LAST,id", "oldest": "stamp ASC NULLS FIRST,id", "title": "title_key,id"}[sort]
    # Content SELECT is evaluated only for page IDs / twelve reading tasks, not every matching body.
    detail_select = SELECT
    detail_select = detail_select.replace(
        "v.status,v.created_at",
        "v.status,"
        + READING
        + " AS reading_state,to_jsonb(a)||jsonb_build_object('acknowledged_at',k.acknowledged_at,'is_current',true) AS reading_task,v.created_at",
    )
    detail_select += (
        " LEFT JOIN reading_assignments a ON a.version_id=v.id AND a.user_id=%(user)s LEFT JOIN reading_acks k ON k.assignment_id=a.id"
    )
    statement = (
        """WITH base AS MATERIALIZED(SELECT c.id,c.kind,c.owner_department_id,d.name AS department_name,v.id AS vid,
      coalesce(v.category_id,c.category_id) AS category_id,v.version_number,v.effective_at,coalesce(v.approved_at,v.created_at) AS stamp,
      jkc_search_fold(coalesce(v.title,c.title)) AS title_key,a.id AS task_id,a.due_at,"""
        + READING
        + " AS reading_state FROM contents c JOIN content_versions v ON v.id=c.current_published_version_id LEFT JOIN departments d ON d.id=c.owner_department_id LEFT JOIN reading_assignments a ON a.version_id=v.id AND a.user_id=%(user)s LEFT JOIN reading_acks k ON k.assignment_id=a.id WHERE "
        + group
        + " AND "
        + where
        + """),
      filtered AS MATERIALIZED(SELECT * FROM base WHERE (%(kind)s IN ('KNOWLEDGE','ALL') OR kind=%(kind)s)
       AND (%(dept)s='' OR owner_department_id::text=%(dept)s OR (%(dept)s='unknown' AND owner_department_id IS NULL))
       AND (%(category)s::uuid IS NULL OR category_id=%(category)s) AND (%(version)s::integer IS NULL OR version_number=%(version)s)
       AND (%(reading)s='' OR reading_state=%(reading)s) AND (%(required)s='' OR (%(required)s='yes')=(task_id IS NOT NULL))
       AND (%(publication)s IN ('','APPROVED') OR (%(publication)s='SCHEDULED' AND effective_at>now()) OR (%(publication)s='EFFECTIVE' AND effective_at<=now()))),
      totals AS(SELECT count(*)::integer AS n FROM filtered),
      bounds AS(SELECT n,greatest(1,ceil(n::numeric/%(size)s)::integer) AS pages,least(%(page)s,greatest(1,ceil(n::numeric/%(size)s)::integer)) AS page FROM totals),
      selected AS(SELECT id FROM filtered ORDER BY """
        + order
        + " LIMIT %(size)s OFFSET (SELECT (page-1)*%(size)s FROM bounds)), details AS("
        + detail_select
        + " WHERE c.id IN(SELECT id FROM selected)), task_details AS("
        + detail_select
        + " WHERE c.id IN(SELECT id FROM base WHERE task_id IS NOT NULL ORDER BY (reading_state='ACKNOWLEDGED'),due_at NULLS LAST,id LIMIT 12)) "
        + """SELECT jsonb_build_object(
      'items',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY """
        + {
            "newest": "coalesce(d.approved_at,d.created_at) DESC,d.id",
            "oldest": "coalesce(d.approved_at,d.created_at),d.id",
            "title": "jkc_search_fold(d.title),d.id",
        }[sort]
        + """ ) FROM details d),'[]'),
      'total',(SELECT n FROM bounds),'page',(SELECT page FROM bounds),'pages',(SELECT pages FROM bounds),'pageSize',%(size)s,'generated_at',now(),
      'facets',jsonb_build_object('departments',coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM(SELECT DISTINCT owner_department_id AS id,department_name AS name FROM base ORDER BY department_name) t),'[]'),
        'versions',coalesce((SELECT jsonb_agg(version_number ORDER BY version_number DESC) FROM(SELECT DISTINCT version_number FROM base) t),'[]'),
        'categories',coalesce((SELECT jsonb_object_agg(category_id,n) FROM(SELECT category_id,count(*) n FROM base WHERE category_id IS NOT NULL GROUP BY category_id) t),'{}')),
      'summary',jsonb_build_object('total',(SELECT count(*) FROM base),'assigned',(SELECT count(*) FROM base WHERE task_id IS NOT NULL),
        'acknowledged',(SELECT count(*) FROM base WHERE reading_state='ACKNOWLEDGED'),'pending',(SELECT count(*) FROM base WHERE reading_state='PENDING'),'overdue',(SELECT count(*) FROM base WHERE reading_state='OVERDUE')),
      'required',coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM task_details t),'[]')) AS result"""
    )
    return conn.execute(statement, params).fetchone()["result"]
