from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Literal, Optional
from uuid import UUID
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel
from psycopg.errors import RaiseException
from app.db import DB
from app.permissions import current_user, fail
from app.report_excel import workbook

router = APIRouter(prefix="/api/v1/reports", tags=["Management reports"])
Kind = Literal["reading", "training", "approvals", "incidents"]
TZ = ZoneInfo("Asia/Ho_Chi_Minh")
REPORT_LABELS = {"reading": "Đọc tài liệu", "training": "Học và thi", "approvals": "Phê duyệt", "incidents": "Sự cố tái diễn"}
TEXT_LABELS = {
    "kind": {"ARTICLE": "Tri thức", "DOCUMENT": "Tài liệu", "INCIDENT_GUIDE": "Hướng dẫn sự cố", "COURSE": "Khóa học"},
    "severity": {"LOW": "Thấp", "MEDIUM": "Trung bình", "HIGH": "Cao", "CRITICAL": "Nghiêm trọng"},
}
STATUS = {
    "READ": "Đã đọc",
    "UNREAD": "Chưa đọc",
    "OVERDUE": "Quá hạn",
    "SCHEDULED": "Sắp hiệu lực",
    "COMPLETED": "Hoàn thành",
    "FAILED": "Không đạt",
    "IN_PROGRESS": "Đang học",
    "NOT_STARTED": "Chưa bắt đầu",
    "PENDING": "Chờ duyệt",
    "APPROVED": "Đã duyệt",
    "CHANGES_REQUESTED": "Yêu cầu chỉnh sửa",
    "REJECTED": "Từ chối",
    "VERIFIED": "Đã xác minh",
    "UNVERIFIED": "Chưa xác minh",
}
COMMON = [
    ("department", "Bộ phận", "text"),
    ("person", "Nhân viên / người gửi", "text"),
    ("title", "Tiêu đề", "text"),
    ("status", "Trạng thái", "status"),
]
COLUMNS = {
    "reading": COMMON
    + [
        ("version", "Phiên bản", "number"),
        ("event_at", "Ngày giao", "datetime"),
        ("due_at", "Hạn đọc", "datetime"),
        ("acknowledged_at", "Đã xác nhận lúc", "datetime"),
    ],
    "training": COMMON
    + [
        ("version", "Phiên bản", "number"),
        ("completed_lessons", "Bài đã học", "number"),
        ("total_lessons", "Tổng bài", "number"),
        ("attempts", "Lần thi đã nộp", "number"),
        ("best_score", "Điểm cao nhất", "number"),
        ("latest_score", "Điểm gần nhất", "number"),
        ("pass_score", "Điểm đạt", "number"),
        ("max_attempts", "Lượt thi tối đa", "number"),
        ("event_at", "Ngày giao", "datetime"),
        ("due_at", "Hạn học", "datetime"),
        ("completed_at", "Hoàn thành lúc", "datetime"),
    ],
    "approvals": COMMON
    + [
        ("kind", "Loại nội dung", "text"),
        ("version", "Phiên bản", "number"),
        ("requested_at", "Gửi duyệt lúc", "datetime"),
        ("decided_at", "Quyết định lúc", "datetime"),
        ("wait_hours", "Chờ duyệt (giờ)", "number"),
        ("reviewer", "Người duyệt", "text"),
    ],
    "incidents": COMMON
    + [
        ("process", "Công đoạn", "text"),
        ("severity", "Mức độ", "text"),
        ("event_at", "Thời điểm sự cố", "datetime"),
        ("recurrences", "Tái diễn trong kỳ", "number"),
        ("total_recurrences", "Tái diễn toàn bộ", "number"),
        ("last_recurrence", "Tái diễn gần nhất", "datetime"),
        ("verified_solutions", "Giải pháp xác minh", "number"),
        ("published_guides", "Hướng dẫn đã duyệt", "number"),
    ],
}
NOTES = {
    "reading": "Lọc theo ngày giao; chỉ nhiệm vụ của phiên bản hiện hành. Đã đọc tính theo xác nhận đúng phiên bản.",
    "training": "Lọc theo ngày giao. Điểm chỉ lấy lần thi đã nộp; trạng thái hoàn thành/quá hạn theo nghiệp vụ đào tạo.",
    "approvals": "Lọc theo ngày gửi duyệt; giờ chờ tính tới quyết định hoặc thời điểm xem. Khóa học cũ thiếu mốc gửi vẫn hiển thị, giờ chờ để trống.",
    "incidents": "Hiển thị sự cố xảy ra trong kỳ hoặc có tái diễn trong kỳ. Số tái diễn không bao gồm lần sự cố ban đầu.",
}


class Department(BaseModel):
    id: UUID
    name: str


class Catalog(BaseModel):
    departments: list[Department]
    statuses: dict[str, str]


class Column(BaseModel):
    key: str
    label: str
    type: str


class ReportPage(BaseModel):
    kind: Kind
    items: list[dict[str, Any]]
    total: int
    page: int
    pageSize: int
    columns: list[Column]
    summary: dict[str, int]
    generated_at: datetime
    since: date
    until: date
    note: str


def manager(user):
    if any(r["code"] == "SUPER_ADMIN" and r["scope_department_id"] is None for r in user["roles"]):
        return
    if not any(r["code"] == "HR" or (r["code"] == "DEPARTMENT_HEAD" and r["scope_department_id"]) for r in user["roles"]):
        fail(403, "FORBIDDEN", "Báo cáo dành cho trưởng bộ phận hoặc HR theo phạm vi được cấp.")


@router.get("/catalog", response_model=Catalog)
def catalog(user=Depends(current_user), conn=DB):
    manager(user)
    return {"departments": conn.execute("SELECT jkc_report_departments() AS result").fetchone()["result"], "statuses": STATUS}


def dataset(conn, user, kind, department, since, until, status, q, limit, offset):
    manager(user)
    now = datetime.now(timezone.utc)
    until = until or now.astimezone(TZ).date()
    since = since or until - timedelta(days=29)
    if since > until or (until - since).days > 365 or until == date.max:
        fail(422, "VALIDATION_ERROR", "Chọn khoảng ngày hợp lệ, tối đa 366 ngày.")
    params = {
        "kind": kind,
        "dept": department,
        "since": datetime.combine(since, time.min, TZ),
        "until": datetime.combine(until + timedelta(days=1), time.min, TZ),
        "now": now,
        "status": status,
        "q": q.strip().lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_"),
        "limit": limit,
        "offset": offset,
    }
    try:
        result = conn.execute(
            """WITH rows AS MATERIALIZED (
          SELECT value FROM jkc_report_rows(%(kind)s,%(dept)s,%(since)s,%(until)s,%(now)s) value
          WHERE (%(status)s='' OR value->>'status'=%(status)s)
          AND (%(q)s='' OR lower(coalesce(value->>'title','')||' '||coalesce(value->>'person','')||' '||coalesce(value->>'department','')) LIKE '%%'||%(q)s||'%%')
        ) SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(value ORDER BY (value->>'event_at')::timestamptz DESC NULLS LAST,value->>'id') FROM
          (SELECT value FROM rows ORDER BY (value->>'event_at')::timestamptz DESC NULLS LAST,value->>'id' LIMIT %(limit)s OFFSET %(offset)s) p),'[]'),
          'total',(SELECT count(*) FROM rows),'summary',coalesce((SELECT jsonb_object_agg(state,n) FROM (SELECT value->>'status' state,count(*) n FROM rows GROUP BY value->>'status') s),'{}')) AS result""",
            params,
        ).fetchone()["result"]
    except RaiseException as exc:
        conn.rollback()
        if exc.diag.message_primary == "JKC_FORBIDDEN":
            fail(403, "FORBIDDEN", "Bộ phận nằm ngoài phạm vi báo cáo của bạn.")
        raise
    return {
        **result,
        "kind": kind,
        "columns": [{"key": k, "label": label, "type": typ} for k, label, typ in COLUMNS[kind]],
        "generated_at": now,
        "since": since,
        "until": until,
        "note": NOTES[kind],
    }


@router.get("/{kind}", response_model=ReportPage)
def report(
    kind: Kind,
    departmentId: Optional[UUID] = None,
    since: Optional[date] = None,
    until: Optional[date] = None,
    status: str = Query("", max_length=30),
    q: str = Query("", max_length=200),
    page: int = Query(1, ge=1, le=100000),
    pageSize: int = Query(25, ge=1, le=100),
    user=Depends(current_user),
    conn=DB,
):
    return {
        **dataset(conn, user, kind, departmentId, since, until, status, q, pageSize, (page - 1) * pageSize),
        "page": page,
        "pageSize": pageSize,
    }


@router.get(
    "/{kind}/export",
    response_class=Response,
    responses={200: {"content": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {}}}},
)
def export(
    kind: Kind,
    request: Request,
    departmentId: Optional[UUID] = None,
    since: Optional[date] = None,
    until: Optional[date] = None,
    status: str = Query("", max_length=30),
    q: str = Query("", max_length=200),
    user=Depends(current_user),
    conn=DB,
):
    data = dataset(conn, user, kind, departmentId, since, until, status, q, 10001, 0)
    if data["total"] > 10000:
        fail(413, "REPORT_TOO_LARGE", "Báo cáo vượt 10.000 dòng. Thu hẹp khoảng ngày hoặc bộ phận trước khi xuất Excel.")
    rows = [[c["label"] for c in data["columns"]]]
    for row in data["items"]:
        values = []
        for column in data["columns"]:
            value = row.get(column["key"])
            if column["type"] == "status":
                value = "Chưa đến lịch" if kind == "training" and value == "SCHEDULED" else STATUS.get(value, value)
            elif column["type"] == "datetime" and value:
                value = datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(TZ).strftime("%d/%m/%Y %H:%M:%S")
            elif column["key"] in TEXT_LABELS:
                value = TEXT_LABELS[column["key"]].get(value, value)
            values.append(value)
        rows.append(values)
    department = conn.execute("SELECT name FROM departments WHERE id=%s", (departmentId,)).fetchone() if departmentId else None
    metadata = [
        ["Thông tin", "Giá trị"],
        ["Báo cáo", REPORT_LABELS[kind]],
        ["Từ ngày", str(data["since"])],
        ["Đến hết ngày", str(data["until"])],
        ["Bộ phận", department["name"] if department else "Tất cả trong phạm vi được cấp"],
        ["Trạng thái", STATUS.get(status, status) if status else "Tất cả"],
        ["Tìm kiếm", q],
        ["Người xuất", user["full_name"]],
        ["Tạo lúc (giờ Việt Nam)", data["generated_at"].astimezone(TZ).strftime("%d/%m/%Y %H:%M:%S")],
        ["Số dòng", data["total"]],
        ["Cách tính", data["note"]],
    ]
    raw = workbook([("Bao cao", rows), ("Thong tin", metadata)])
    conn.execute(
        "INSERT INTO audit_logs(actor_id,action,entity_type,request_id,new_data) VALUES (%s,'MANAGEMENT_REPORT_EXPORTED',%s,%s,jsonb_build_object('rows',%s::integer))",
        (user["id"], kind, request.state.request_id, data["total"]),
    )
    return Response(
        raw,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="jkc-{kind}-{data["until"]}.xlsx"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
