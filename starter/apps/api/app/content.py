import uuid
from fastapi import APIRouter, Depends, Query, Request
from psycopg.types.json import Jsonb
from app.db import DB
from app.permissions import current_user, READ_ACL, acl_params, approval_scopes, fail, require_role
from app.permissions import is_super_admin
from app.schemas import (
    ContentPage,
    ContentView,
    DashboardView,
    LearningView,
    ApprovalView,
    OdooStatus,
    ArticleInput,
    DraftView,
    Message,
    DecisionInput,
    ProcessView,
)
from app.integrations.odoo import NoOpOdooAdapter

router = APIRouter(prefix="/api/v1", tags=["Knowledge"])
# UI-05: read-only display fields (author, approval time, primary process). Same ACL/WHERE as before;
# process uses the version's process, falling back to the legacy content_processes link.
# UI-05B: approver_name of the published version (read-only LEFT JOIN, never filters rows).
SELECT = """SELECT c.id,c.code,c.kind,coalesce(v.title,c.title) AS title,c.owner_department_id,d.name AS department_name,
    v.id AS version_id,v.version_number,v.body,v.status,v.created_at,v.approved_at,v.effective_at,
    coalesce(v.category_id,c.category_id) AS category_id,cat.name AS category_name,v.section_order,v.change_note,
    c.current_published_version_id=v.id AS is_current,
    v.equipment_id,eq.name AS equipment_name,
    coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'label',t.label) ORDER BY t.label) FROM version_tags vt JOIN tags t ON t.id=vt.tag_id WHERE vt.version_id=v.id),'[]') AS tags,
    u.full_name AS author_name,ua.full_name AS approver_name,pp.id AS process_id,pp.name AS process_name
    FROM contents c JOIN content_versions v ON v.id=c.current_published_version_id
    LEFT JOIN departments d ON d.id=c.owner_department_id
    LEFT JOIN categories cat ON cat.id=coalesce(v.category_id,c.category_id)
    LEFT JOIN equipment eq ON eq.id=v.equipment_id
    LEFT JOIN users u ON u.id=c.creator_id
    LEFT JOIN users ua ON ua.id=v.approved_by
    LEFT JOIN LATERAL (SELECT p.id,p.name FROM production_processes p WHERE p.id=coalesce(v.process_id,
      (SELECT cp.process_id FROM content_processes cp WHERE cp.content_id=c.id ORDER BY cp.process_id LIMIT 1))) pp ON true"""
BASE = f"c.archived_at IS NULL AND v.status='APPROVED' AND {READ_ACL}"


def fold(expr):
    """Accent/case-insensitive Vietnamese form: NFD, drop combining marks, đ->d, lower. Built-ins only (PG13+)."""
    return f"lower(translate(regexp_replace(normalize({expr}, NFD), '[\\u0300-\\u036f]', '', 'g'), 'đĐ', 'dD'))"


# UI-05: every keyword (max 8) must appear in the title or in the text of the *current published* version
# (v is joined via current_published_version_id and BASE keeps ACL/APPROVED), so drafts and newer unapproved
# versions never match. Matching is accent/case-insensitive; LIKE wildcards in the input stay literal.
BODY_TEXT = "(SELECT string_agg(e.value, ' ') FROM jsonb_each_text(CASE WHEN jsonb_typeof(v.body)='object' THEN v.body END) e)"
MAX_TERMS = 8


def like_pattern(term):
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def match(count):
    return (
        " AND ".join(
            f"v.id IN (SELECT sv.id FROM content_versions sv WHERE sv.status='APPROVED' AND sv.search_text LIKE jkc_search_fold(%(t{i})s::text) UNION SELECT lv.id FROM content_versions lv JOIN contents lc ON lc.current_published_version_id=lv.id WHERE lv.title IS NULL AND jkc_search_fold(lc.title) LIKE jkc_search_fold(%(t{i})s::text) UNION SELECT current_published_version_id FROM contents WHERE jkc_search_fold(code) LIKE jkc_search_fold(%(t{i})s::text))"
            for i in range(count)
        )
        or "true"
    )


def listing(conn, user, kind=None, q="", page=1, size=12, process_id=None, category_id=None):
    terms = q.split()[:MAX_TERMS]
    params = {
        **acl_params(user),
        **{f"t{i}": like_pattern(t) for i, t in enumerate(terms)},
        "kind": kind,
        "process": process_id,
        "category": category_id,
        "limit": size,
        "offset": (page - 1) * size,
    }
    where = BASE + " AND (%(kind)s::text IS NULL OR c.kind=%(kind)s) AND " + match(len(terms))
    where += " AND (%(category)s::uuid IS NULL OR coalesce(v.category_id,c.category_id)=%(category)s)"
    where += " AND (%(process)s::uuid IS NULL OR v.process_id=%(process)s OR (v.process_id IS NULL AND EXISTS (SELECT 1 FROM content_processes cp WHERE cp.content_id=c.id AND cp.process_id=%(process)s)))"
    items = conn.execute(
        SELECT + " WHERE " + where + " ORDER BY v.created_at DESC,c.id LIMIT %(limit)s OFFSET %(offset)s", params
    ).fetchall()
    total = conn.execute(
        "SELECT count(*) AS n FROM contents c JOIN content_versions v ON v.id=c.current_published_version_id WHERE " + where, params
    ).fetchone()["n"]
    return {"items": items, "total": total, "page": page, "pageSize": size}


@router.get("/documents", response_model=ContentPage)
def documents(
    q: str = Query("", max_length=200),
    page: int = Query(1, ge=1),
    pageSize: int = Query(12, ge=1, le=100),
    processId: uuid.UUID = Query(None),
    categoryId: uuid.UUID = Query(None),
    user=Depends(current_user),
    conn=DB,
):
    return listing(conn, user, "DOCUMENT", q, page, pageSize, processId, categoryId)


@router.get("/articles", response_model=ContentPage)
def articles(
    q: str = Query("", max_length=200),
    page: int = Query(1, ge=1),
    pageSize: int = Query(12, ge=1, le=100),
    processId: uuid.UUID = Query(None),
    user=Depends(current_user),
    conn=DB,
):
    return listing(conn, user, "ARTICLE", q, page, pageSize, processId)


@router.get("/incidents", response_model=ContentPage)
def incidents(
    q: str = Query("", max_length=200),
    page: int = Query(1, ge=1),
    pageSize: int = Query(12, ge=1, le=100),
    processId: uuid.UUID = Query(None),
    user=Depends(current_user),
    conn=DB,
):
    return listing(conn, user, "INCIDENT_GUIDE", q, page, pageSize, processId)


@router.get("/search", response_model=ContentPage)
def search(
    q: str = Query("", max_length=200),
    page: int = Query(1, ge=1),
    pageSize: int = Query(12, ge=1, le=100),
    processId: uuid.UUID = Query(None),
    user=Depends(current_user),
    conn=DB,
):
    return listing(conn, user, None, q, page, pageSize, processId)


def detail(conn, user, id, kind):
    row = conn.execute(
        SELECT + " WHERE " + BASE + " AND c.id=%(id)s AND c.kind=%(kind)s", {**acl_params(user), "id": id, "kind": kind}
    ).fetchone()
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Nội dung không tồn tại hoặc bạn không có quyền xem.")
    return row


@router.get("/documents/{id}", response_model=ContentView)
def document(id: uuid.UUID, user=Depends(current_user), conn=DB):
    return detail(conn, user, id, "DOCUMENT")


@router.get("/articles/{id}", response_model=ContentView)
def article(id: uuid.UUID, user=Depends(current_user), conn=DB):
    return detail(conn, user, id, "ARTICLE")


@router.get("/incidents/{id}", response_model=ContentView)
def incident(id: uuid.UUID, user=Depends(current_user), conn=DB):
    # Sprint 0: approved incident knowledge; occurrence/verification workflow remains backlog.
    return detail(conn, user, id, "INCIDENT_GUIDE")


@router.get("/my/learning", response_model=list[LearningView], tags=["Learning"])
def learning(user=Depends(current_user), conn=DB):
    return conn.execute(
        """SELECT a.id,c.title,v.version_number,a.due_at,a.starts_at,a.completed_at,jkc_training_status(a.id) AS status,
        (jkc_course_metrics(v.id)->>'duration_minutes')::integer AS duration_minutes,
        (SELECT count(*) FROM lesson_progress p WHERE p.assignment_id=a.id) AS completed_lessons,
        (jkc_course_metrics(v.id)->>'total_lessons')::integer AS total_lessons
        FROM course_assignments a JOIN course_versions v ON v.id=a.course_version_id
        JOIN courses c ON c.id=v.course_id WHERE a.user_id=%s AND v.status='APPROVED' ORDER BY a.due_at NULLS LAST,a.id""",
        (user["id"],),
    ).fetchall()


@router.get("/approvals", response_model=list[ApprovalView], tags=["Approvals"])
def approvals(user=Depends(current_user), conn=DB):
    scopes = approval_scopes(user)
    if not scopes:
        fail(403, "FORBIDDEN", "Chỉ trưởng bộ phận được phân công có quyền duyệt.")
    return conn.execute(
        """SELECT a.id,coalesce(v.title,c.title) AS title,u.full_name AS author,v.version_number,a.status,a.requested_at,v.body
        FROM approvals a JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id
        JOIN users u ON u.id=c.creator_id WHERE a.assigned_department_id=ANY(%(scopes)s::uuid[])
        AND (a.assigned_user_id IS NULL OR a.assigned_user_id=%(user)s OR jkc_super_admin())
        AND c.creator_id<>%(user)s AND c.kind IN ('ARTICLE','INCIDENT_GUIDE') AND """
        + READ_ACL
        + """ ORDER BY a.requested_at DESC""",
        {**acl_params(user), "scopes": scopes},
    ).fetchall()


@router.get("/processes", response_model=list[ProcessView], tags=["Dashboard"])
def processes(user=Depends(current_user), conn=DB):
    return conn.execute(
        "SELECT id,code,name FROM production_processes ORDER BY CASE code WHEN 'OFFSET' THEN 1 WHEN 'FINISHING' THEN 2 WHEN 'PREPRESS' THEN 3 WHEN 'DIGITAL' THEN 4 ELSE 5 END"
    ).fetchall()


@router.get("/dashboard", response_model=DashboardView, tags=["Dashboard"])
def dashboard(user=Depends(current_user), conn=DB):
    # Same published-version/ACL scope as listing(), aggregated in one scan.
    # Only the featured cards need bodies and display joins; counts do not.
    counts = conn.execute(
        """SELECT count(*) FILTER (WHERE c.kind='DOCUMENT') AS documents,
        count(*) FILTER (WHERE c.kind='ARTICLE') AS articles,
        count(*) FILTER (WHERE c.kind='INCIDENT_GUIDE') AS incidents
        FROM contents c JOIN content_versions v ON v.id=c.current_published_version_id WHERE """
        + BASE,
        acl_params(user),
    ).fetchone()
    featured = conn.execute(
        SELECT + " WHERE " + BASE + " AND c.kind='ARTICLE' ORDER BY v.created_at DESC,c.id LIMIT 3", acl_params(user)
    ).fetchall()
    return {
        **counts,
        "learning": len(learning(user, conn)),
        "pending_approvals": sum(a["status"] == "PENDING" for a in approvals(user, conn)) if approval_scopes(user) else 0,
        "processes": processes(user, conn),
        "featured": featured,
    }


@router.get("/admin/integrations/odoo/status", response_model=OdooStatus, tags=["Integration"])
def odoo(user=Depends(current_user)):
    require_role(user, "TECH_ADMIN")
    return NoOpOdooAdapter().probe()


@router.post("/articles", response_model=DraftView, status_code=201)
def draft(data: ArticleInput, request: Request, user=Depends(current_user), conn=DB):
    if not user["department_id"]:
        fail(403, "FORBIDDEN", "Tài khoản chưa được gán bộ phận.")
    content_id, version_id = uuid.uuid4(), uuid.uuid4()
    conn.execute(
        "INSERT INTO contents(id,code,kind,title,creator_id,owner_department_id) VALUES (%s,%s,'ARTICLE',%s,%s,%s)",
        (content_id, "KB-" + str(content_id), data.title, user["id"], user["department_id"]),
    )
    conn.execute(
        "INSERT INTO content_versions(id,content_id,version_number,body,created_by) VALUES (%s,%s,1,%s,%s)",
        (version_id, content_id, Jsonb(data.body), user["id"]),
    )
    conn.execute(
        "INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,request_id) VALUES (%s,'DRAFT_CREATED','content',%s,%s)",
        (user["id"], content_id, request.state.request_id),
    )
    return {"id": content_id, "version_id": version_id, "status": "DRAFT"}


@router.post("/articles/{id}/submit", response_model=Message)
def submit(id: uuid.UUID, request: Request, user=Depends(current_user), conn=DB):
    row = conn.execute(
        "SELECT c.*,v.id AS vid,v.status FROM contents c JOIN content_versions v ON v.content_id=c.id WHERE c.id=%s AND c.kind='ARTICLE' AND c.creator_id=%s ORDER BY v.version_number DESC LIMIT 1 FOR UPDATE OF c,v",
        (id, user["id"]),
    ).fetchone()
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Không tìm thấy bản nháp của bạn.")
    if row["status"] != "DRAFT":
        fail(409, "VERSION_CONFLICT", "Bài viết đã được gửi hoặc không còn là bản nháp.")
    conn.execute("UPDATE content_versions SET status='PENDING' WHERE id=%s", (row["vid"],))
    conn.execute("INSERT INTO approvals(version_id,assigned_department_id) VALUES (%s,%s)", (row["vid"], row["owner_department_id"]))
    conn.execute(
        "INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,request_id) VALUES (%s,'SUBMITTED','content',%s,%s)",
        (user["id"], id, request.state.request_id),
    )
    return {"message": "Đã gửi trưởng bộ phận phê duyệt."}


@router.post("/approvals/{id}/approve", response_model=Message, tags=["Approvals"])
def approve(id: uuid.UUID, data: DecisionInput, request: Request, user=Depends(current_user), conn=DB):
    row = conn.execute(
        """SELECT a.*,v.revision AS revision,v.version_number,v.status AS version_status,c.id AS content_id,c.creator_id,c.kind
        FROM approvals a JOIN content_versions v ON v.id=a.version_id JOIN contents c ON c.id=v.content_id
        WHERE a.id=%(id)s AND """
        + READ_ACL
        + " FOR UPDATE OF a,v,c",
        {**acl_params(user), "id": id},
    ).fetchone()
    if not row:
        fail(404, "RESOURCE_NOT_FOUND", "Yêu cầu không tồn tại hoặc bạn không có quyền xem.")
    if (
        row["assigned_department_id"] not in approval_scopes(user)
        or row["creator_id"] == user["id"]
        or (row["assigned_user_id"] and row["assigned_user_id"] != user["id"] and not is_super_admin(user))
        or row["kind"] != "ARTICLE"
    ):
        fail(403, "FORBIDDEN", "Không được tự duyệt hoặc duyệt ngoài phạm vi bộ phận.")
    if row["status"] != "PENDING" or row["version_status"] != "PENDING" or row["version_number"] != data.expectedVersion:
        fail(409, "VERSION_CONFLICT", "Phiên bản hoặc trạng thái đã thay đổi.")
    if is_super_admin(user):
        conn.execute(
            "SELECT jkc_content_workflow('approve',%s,%s)",
            (
                Jsonb(
                    {
                        "content_id": str(row["content_id"]),
                        "version_id": str(row["version_id"]),
                        "revision": row["revision"],
                        "remark": data.remark,
                    }
                ),
                request.state.request_id,
            ),
        )
        return {"message": "Đã phê duyệt phiên bản bài viết."}
    conn.execute(
        "UPDATE content_versions SET status='APPROVED',approved_by=%s,approved_at=now() WHERE id=%s", (user["id"], row["version_id"])
    )
    conn.execute("UPDATE contents SET current_published_version_id=%s WHERE id=%s", (row["version_id"], row["content_id"]))
    conn.execute(
        "UPDATE approvals SET status='APPROVED',decided_at=now(),decided_by=%s,remark=%s WHERE id=%s", (user["id"], data.remark, id)
    )
    conn.execute(
        "INSERT INTO approval_events(approval_id,actor_id,decision,remark) VALUES (%s,%s,'APPROVE',%s)", (id, user["id"], data.remark)
    )
    conn.execute(
        "INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,request_id) VALUES (%s,'APPROVED','content',%s,%s)",
        (user["id"], row["content_id"], request.state.request_id),
    )
    return {"message": "Đã phê duyệt phiên bản bài viết."}
