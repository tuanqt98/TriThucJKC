"""Technical administration without HR grants, password reset issuance or content ACL bypass."""

from datetime import datetime
from typing import Literal
from uuid import UUID
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from psycopg.errors import RaiseException, UniqueViolation
from psycopg.types.json import Jsonb
from app.auth import create_user
from app.db import DB
from app.permissions import current_user, fail, require_role
from app.schemas import Message, UserInput

router = APIRouter(prefix="/api/v1/admin", tags=["Administration"])


class AdminRole(BaseModel):
    code: str
    name: str
    scope_department_id: UUID | None = None
    scope_name: str | None = None
    operator_only: bool = False


class AdminUser(BaseModel):
    id: UUID
    username: str | None
    employee_code: str
    full_name: str
    department_id: UUID | None
    department_name: str | None
    is_active: bool
    must_change_password: bool
    created_at: datetime
    revision: int
    can_manage: bool
    roles: list[AdminRole]


class UserSummary(BaseModel):
    total: int
    active: int
    inactive: int


class AdminUserPage(BaseModel):
    items: list[AdminUser]
    total: int
    page: int
    pageSize: int
    summary: UserSummary


class Department(BaseModel):
    id: UUID
    code: str
    name: str
    parent_id: UUID | None
    parent_name: str | None
    active: bool
    revision: int
    member_count: int
    active_member_count: int


class Catalog(BaseModel):
    departments: list[Department]
    roles: list[AdminRole]


class AdminCreateUser(UserInput):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)

    @field_validator("username", "employee_code", "full_name", mode="before")
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class UpdateUser(StrictInput):
    revision: int = Field(ge=1)
    full_name: str = Field(min_length=2, max_length=150)
    employee_code: str = Field(min_length=1, max_length=50)
    department_id: UUID
    is_active: bool
    head_departments: list[UUID] = Field(max_length=100)
    reason: str = Field(min_length=8, max_length=500)


class SaveDepartment(StrictInput):
    revision: int | None = Field(default=None, ge=1)
    code: str = Field(pattern=r"^[A-Z0-9][A-Z0-9_-]{1,29}$")
    name: str = Field(min_length=2, max_length=150)
    parent_id: UUID | None = None
    active: bool = True
    reason: str = Field(min_length=8, max_length=500)


class UserSaved(Message):
    revision: int
    sessions_revoked: bool


class DepartmentSaved(Message):
    id: UUID
    revision: int


def call(conn, statement, params=()):
    try:
        return conn.execute(statement, params).fetchone()["result"]
    except RaiseException as exc:
        code = exc.diag.message_primary
        conn.rollback()
        mapping = {
            "JKC_FORBIDDEN": (403, "FORBIDDEN", "Chỉ quản trị kỹ thuật được quản lý tài khoản và phòng ban."),
            "JKC_NOT_FOUND": (404, "RESOURCE_NOT_FOUND", "Không tìm thấy đối tượng."),
            "JKC_CONFLICT": (409, "VERSION_CONFLICT", "Dữ liệu đã thay đổi. Tải lại trước khi lưu."),
            "JKC_INVALID": (422, "VALIDATION_ERROR", "Kiểm tra phòng ban, phạm vi và thông tin nhập."),
            "JKC_PROTECTED_ACCOUNT": (
                403,
                "PROTECTED_ACCOUNT",
                "Tài khoản quản trị/HR và tài khoản của bạn được bảo vệ. Liên hệ người phụ trách cấp quyền.",
            ),
            "JKC_DEPARTMENT_IN_USE": (
                409,
                "DEPARTMENT_IN_USE",
                "Phòng ban còn nhân sự hoạt động, phạm vi quyền hoặc phòng ban trực thuộc.",
            ),
        }
        if code in mapping:
            fail(*mapping[code])
        raise
    except UniqueViolation:
        conn.rollback()
        fail(409, "VERSION_CONFLICT", "Mã nhân viên hoặc mã phòng ban đã tồn tại.")


@router.get("/users", response_model=AdminUserPage)
def users(
    q: str = Query("", max_length=150),
    departmentId: UUID | None = None,
    state: Literal["all", "active", "inactive"] = "all",
    page: int = Query(1, ge=1, le=100000),
    pageSize: int = Query(20, ge=1, le=100),
    user=Depends(current_user),
    conn=DB,
):
    require_role(user, "TECH_ADMIN")
    return call(conn, "SELECT jkc_admin_users(%s,%s,%s,%s,%s) AS result", (q.strip(), departmentId, state, page, pageSize))


@router.get("/catalog", response_model=Catalog)
def catalog(user=Depends(current_user), conn=DB):
    require_role(user, "TECH_ADMIN")
    return call(conn, "SELECT jkc_admin_catalog() AS result")


@router.post("/users", response_model=Message, status_code=201)
def new_user(data: AdminCreateUser, request: Request, user=Depends(current_user), conn=DB):
    return create_user(data, request, user, conn)


@router.put("/users/{id}", response_model=UserSaved)
def update_user(id: UUID, data: UpdateUser, request: Request, user=Depends(current_user), conn=DB):
    require_role(user, "TECH_ADMIN")
    return call(
        conn, "SELECT jkc_admin_user_update(%s,%s,%s) AS result", (id, Jsonb(data.model_dump(mode="json")), request.state.request_id)
    )


@router.post("/departments", response_model=DepartmentSaved, status_code=201)
def new_department(data: SaveDepartment, request: Request, user=Depends(current_user), conn=DB):
    require_role(user, "TECH_ADMIN")
    return call(
        conn, "SELECT jkc_admin_department_save(NULL,%s,%s) AS result", (Jsonb(data.model_dump(mode="json")), request.state.request_id)
    )


@router.put("/departments/{id}", response_model=DepartmentSaved)
def save_department(id: UUID, data: SaveDepartment, request: Request, user=Depends(current_user), conn=DB):
    require_role(user, "TECH_ADMIN")
    if data.revision is None:
        fail(422, "VALIDATION_ERROR", "Cần phiên bản phòng ban trước khi lưu.")
    return call(
        conn, "SELECT jkc_admin_department_save(%s,%s,%s) AS result", (id, Jsonb(data.model_dump(mode="json")), request.state.request_id)
    )
