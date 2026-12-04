"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, hasRole, type User } from "./api";
import { AppFrame } from "./app-frame";
import { Icon } from "./icon";
import styles from "./administration.module.css";
import { UserImport } from "./user-import";

type Role = {
  code: string;
  name: string;
  scope_department_id?: string | null;
  scope_name?: string | null;
  operator_only?: boolean;
};
type Account = {
  id: string;
  username: string | null;
  employee_code: string;
  full_name: string;
  department_id: string | null;
  department_name: string | null;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
  revision: number;
  can_manage: boolean;
  roles: Role[];
};
type Department = {
  id: string;
  code: string;
  name: string;
  parent_id: string | null;
  parent_name: string | null;
  active: boolean;
  revision: number;
  member_count: number;
  active_member_count: number;
};
type Catalog = { departments: Department[]; roles: Role[] };
type UserPage = {
  items: Account[];
  total: number;
  page: number;
  pageSize: number;
  summary: { total: number; active: number; inactive: number };
};
type Editor =
  { kind: "user"; row?: Account } | { kind: "department"; row?: Department };
type Save = (
  endpoint: string,
  payload: unknown,
  method: "POST" | "PUT",
) => Promise<boolean>;

export function Administration() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [catalog, setCatalog] = useState<Catalog>({
    departments: [],
    roles: [],
  });
  const [data, setData] = useState<UserPage | null>(null);
  const [tab, setTab] = useState<"users" | "departments" | "roles">("users");
  const [query, setQuery] = useState("");
  const [draftQuery, setDraftQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [state, setState] = useState("all");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [importing, setImporting] = useState(false);
  const saving = useRef(false);
  const admin = hasRole(user, "TECH_ADMIN");

  useEffect(() => {
    let active = true;
    api<User>("/auth/me")
      .then((me) => {
        if (!active) return;
        if (me.must_change_password) {
          router.replace("/account");
          return;
        }
        setUser(me);
        if (!hasRole(me, "TECH_ADMIN")) setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401)
          router.replace("/login");
        else {
          setError((err as Error).message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          q: query,
          state,
          page: String(page),
          pageSize: "20",
        });
        if (department) params.set("departmentId", department);
        const [users, lookup] = await Promise.all([
          api<UserPage>(`/admin/users?${params}`, {
            signal: controller.signal,
          }),
          api<Catalog>("/admin/catalog", { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        setData(users);
        setCatalog(lookup);
        setError("");
        if (page > Math.max(1, Math.ceil(users.total / 20))) setPage(1);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401)
          router.replace("/login");
        else if (err instanceof ApiError && err.status === 403) {
          setData(null);
          setCatalog({ departments: [], roles: [] });
          setEditor(null);
          setError("Quyền quản trị đã thay đổi. Vui lòng đăng nhập lại.");
        } else setError((err as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [admin, query, state, department, page, refresh, router]);

  async function save(
    endpoint: string,
    payload: unknown,
    method: "POST" | "PUT",
  ) {
    if (!user || saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ message: string; sessions_revoked?: boolean }>(
        endpoint,
        { method, body: JSON.stringify(payload) },
        user.csrf_token,
      );
      setNotice(
        result.message +
          (result.sessions_revoked
            ? " Các phiên đăng nhập cũ đã được thu hồi."
            : ""),
      );
      setEditor(null);
      setRefresh((v) => v + 1);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function openEditor(next: Editor) {
    setEditor(next);
    setNotice("");
    setError("");
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(draftQuery.trim());
    setPage(1);
  }

  return (
    <AppFrame
      user={user}
      path="/admin/users"
      title="Quản trị nhân sự"
      onSearch={(event) => {
        event.preventDefault();
        const q = String(new FormData(event.currentTarget).get("q") || "");
        router.push(`/knowledge?q=${encodeURIComponent(q)}`);
      }}
    >
      <main id="main" className={styles.main}>
        <div className={styles.breadcrumb}>
          <Link href="/">Trang chủ</Link>
          <span>/</span>Quản trị nhân sự
        </div>
        <header className={styles.hero}>
          <div>
            <span className={styles.eyebrow}>QUẢN TRỊ NỘI BỘ</span>
            <h1>Con người & tổ chức</h1>
            <p>
              Quản lý tài khoản, phòng ban và phạm vi trách nhiệm trong JKC.
            </p>
          </div>
          <span className={styles.heroIcon}>
            <Icon name="team" />
          </span>
        </header>
        {error && (
          <div className={styles.error} role="alert">
            <strong>{error}</strong>
            <button
              onClick={() => {
                setEditor(null);
                setRefresh((v) => v + 1);
              }}
            >
              Đóng biểu mẫu và tải lại
            </button>
          </div>
        )}
        {notice && (
          <div className={styles.success} role="status">
            <Icon name="check" />
            {notice}
          </div>
        )}
        {user && !admin ? (
          <section className={styles.card}>
            <h2>Bạn không có quyền quản trị nhân sự</h2>
            <p>Liên hệ quản trị kỹ thuật để cập nhật tài khoản và phòng ban.</p>
            <Link href="/">Về trang chủ →</Link>
          </section>
        ) : (
          <>
            <section className={styles.stats} aria-label="Thống kê tài khoản">
              <Stat
                icon="team"
                label="Tổng tài khoản"
                value={data?.summary.total}
              />
              <Stat
                icon="check"
                label="Đang hoạt động"
                value={data?.summary.active}
              />
              <Stat
                icon="lock"
                label="Đã khóa"
                value={data?.summary.inactive}
              />
              <Stat
                icon="building"
                label="Phòng ban hoạt động"
                value={
                  catalog.departments.length
                    ? catalog.departments.filter((d) => d.active).length
                    : undefined
                }
              />
            </section>
            <nav className={styles.tabs} aria-label="Mục quản trị">
              {(
                [
                  ["users", "Tài khoản", "user"],
                  ["departments", "Phòng ban", "building"],
                  ["roles", "Vai trò & quyền", "shield"],
                ] as const
              ).map(([key, label, icon]) => (
                <button
                  key={key}
                  aria-current={tab === key ? "page" : undefined}
                  onClick={() => setTab(key)}
                >
                  <Icon name={icon} />
                  {label}
                </button>
              ))}
            </nav>
            <div
              className={`${styles.layout} ${editor ? styles.withEditor : ""}`}
            >
              {importing && admin && user && (
                <div style={{ gridColumn: "1 / -1", minWidth: 0 }}>
                  <UserImport
                    user={user}
                    onClose={() => setImporting(false)}
                    onImported={() => setRefresh((value) => value + 1)}
                  />
                </div>
              )}
              <section className={styles.card} aria-busy={loading}>
                {tab === "users" && (
                  <>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Danh sách tài khoản</h2>
                        <p>
                          {data
                            ? `${data.total} tài khoản trong kết quả`
                            : "Đang tải dữ liệu…"}
                        </p>
                      </div>
                      <div className={styles.accountActions}>
                        <button
                          className={styles.secondary}
                          disabled={!admin || busy || loading}
                          onClick={() => {
                            setEditor(null);
                            setImporting(true);
                          }}
                        >
                          Nhập từ Excel
                        </button>
                        <button
                          className={styles.primary}
                          disabled={!admin || busy || loading}
                          onClick={() => openEditor({ kind: "user" })}
                        >
                          <Icon name="plus" />
                          Tạo tài khoản
                        </button>
                      </div>
                    </div>
                    <form className={styles.filters} onSubmit={search}>
                      <label className={styles.search}>
                        <span>Tìm nhân sự</span>
                        <input
                          value={draftQuery}
                          maxLength={150}
                          placeholder="Tên, tài khoản hoặc mã nhân viên…"
                          onChange={(event) =>
                            setDraftQuery(event.target.value)
                          }
                        />
                      </label>
                      <label>
                        <span>Phòng ban</span>
                        <select
                          value={department}
                          onChange={(event) => {
                            setDepartment(event.target.value);
                            setPage(1);
                          }}
                        >
                          <option value="">Tất cả phòng ban</option>
                          {catalog.departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                              {!d.active ? " (ngừng hoạt động)" : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Trạng thái</span>
                        <select
                          value={state}
                          onChange={(event) => {
                            setState(event.target.value);
                            setPage(1);
                          }}
                        >
                          <option value="all">Tất cả</option>
                          <option value="active">Hoạt động</option>
                          <option value="inactive">Đã khóa</option>
                        </select>
                      </label>
                      <button className={styles.secondary} disabled={loading}>
                        <Icon name="search" />
                        Tìm kiếm
                      </button>
                    </form>
                    {loading && (
                      <p role="status" className={styles.muted}>
                        Đang tải tài khoản…
                      </p>
                    )}
                    <div className={styles.tableScroll}>
                      <table className={styles.table} role="table">
                        <thead>
                          <tr>
                            <th>Nhân sự</th>
                            <th>Phòng ban / Quyền</th>
                            <th>Trạng thái</th>
                            <th>
                              <span className={styles.srOnly}>Thao tác</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {data?.items.map((account) => (
                            <tr key={account.id}>
                              <td>
                                <div className={styles.person}>
                                  <span className={styles.avatar}>
                                    {account.full_name.charAt(0)}
                                  </span>
                                  <div>
                                    <strong>{account.full_name}</strong>
                                    <small>
                                      {account.username ||
                                        "Chưa có tên đăng nhập"}{" "}
                                      · {account.employee_code}
                                    </small>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <span>
                                  {account.department_name ||
                                    "Chưa phân phòng ban"}
                                </span>
                                <div className={styles.roleTags}>
                                  {account.roles.map((role) => (
                                    <span
                                      key={`${role.code}-${role.scope_department_id}`}
                                      title={role.scope_name || undefined}
                                    >
                                      {role.name}
                                      {role.scope_name
                                        ? ` · ${role.scope_name}`
                                        : ""}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td>
                                <span
                                  className={`${styles.pill} ${account.is_active ? styles.active : styles.inactive}`}
                                >
                                  {account.is_active ? "Hoạt động" : "Đã khóa"}
                                </span>
                                {account.must_change_password && (
                                  <small className={styles.passwordNote}>
                                    Cần đổi mật khẩu
                                  </small>
                                )}
                              </td>
                              <td>
                                {account.can_manage ? (
                                  <button
                                    className={styles.edit}
                                    disabled={busy || loading}
                                    onClick={() =>
                                      openEditor({ kind: "user", row: account })
                                    }
                                  >
                                    Chỉnh sửa
                                  </button>
                                ) : (
                                  <span className={styles.protected}>
                                    <Icon name="shield" />
                                    Được bảo vệ
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {!loading && data?.total === 0 && (
                      <div className={styles.empty}>
                        <Icon name="search" />
                        <h3>Không tìm thấy tài khoản</h3>
                        <p>Thử từ khóa khác hoặc thay đổi bộ lọc.</p>
                      </div>
                    )}
                    <div className={styles.pagination}>
                      <span>
                        Trang {page} /{" "}
                        {Math.max(1, Math.ceil((data?.total || 0) / 20))}
                      </span>
                      <div>
                        <button
                          disabled={page === 1 || loading}
                          onClick={() => setPage(page - 1)}
                        >
                          ← Trước
                        </button>
                        <button
                          disabled={!data || page * 20 >= data.total || loading}
                          onClick={() => setPage(page + 1)}
                        >
                          Sau →
                        </button>
                      </div>
                    </div>
                  </>
                )}
                {tab === "departments" && (
                  <>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Cơ cấu phòng ban</h2>
                        <p>
                          Giữ lịch sử nhân sự khi phòng ban ngừng hoạt động.
                        </p>
                      </div>
                      <button
                        className={styles.primary}
                        disabled={!admin || busy || loading}
                        onClick={() => openEditor({ kind: "department" })}
                      >
                        <Icon name="plus" />
                        Thêm phòng ban
                      </button>
                    </div>
                    <div className={styles.departmentGrid}>
                      {catalog.departments.map((d) => (
                        <article key={d.id} className={styles.department}>
                          <div className={styles.departmentTop}>
                            <span className={styles.departmentIcon}>
                              <Icon name="building" />
                            </span>
                            <span
                              className={`${styles.pill} ${d.active ? styles.active : styles.inactive}`}
                            >
                              {d.active ? "Hoạt động" : "Ngừng hoạt động"}
                            </span>
                          </div>
                          <h3>{d.name}</h3>
                          <p>{d.code}</p>
                          <small>
                            {d.parent_name
                              ? `Trực thuộc: ${d.parent_name}`
                              : "Phòng ban cấp gốc"}
                          </small>
                          <div className={styles.departmentBottom}>
                            <span>
                              {d.active_member_count} / {d.member_count} nhân sự
                              hoạt động
                            </span>
                            <button
                              className={styles.edit}
                              disabled={busy || loading}
                              onClick={() =>
                                openEditor({ kind: "department", row: d })
                              }
                            >
                              Chỉnh sửa
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                    {!loading && !catalog.departments.length && (
                      <p className={styles.muted}>
                        Chưa có phòng ban. Thêm phòng ban đầu tiên để tạo tài
                        khoản.
                      </p>
                    )}
                  </>
                )}
                {tab === "roles" && (
                  <>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Vai trò & phạm vi quyền</h2>
                        <p>
                          Quyền nội dung được kiểm tra riêng theo bộ phận và
                          phạm vi được cấp.
                        </p>
                      </div>
                    </div>
                    <div className={styles.roleGrid}>
                      {catalog.roles.map((role) => (
                        <article className={styles.roleCard} key={role.code}>
                          <Icon name="shield" />
                          <h3>{role.name}</h3>
                          <p>{roleDescription[role.code]}</p>
                          <span className={styles.pill}>
                            {role.operator_only
                              ? "Cấp theo quy trình riêng"
                              : role.code === "EMPLOYEE"
                                ? "Mặc định khi tạo tài khoản"
                                : "Chọn phạm vi trong hồ sơ nhân sự"}
                          </span>
                        </article>
                      ))}
                    </div>
                    <div className={styles.info}>
                      <Icon name="shield" />
                      <p>
                        Quyền HR và quản trị kỹ thuật do người phụ trách cấp
                        quyền quản lý. Các tài khoản có quyền này được bảo vệ
                        trong trang quản trị nhân sự.
                      </p>
                    </div>
                  </>
                )}
              </section>
              {editor && (
                <aside
                  className={styles.editor}
                  aria-label={
                    editor.kind === "user"
                      ? "Biểu mẫu tài khoản"
                      : "Biểu mẫu phòng ban"
                  }
                >
                  <div className={styles.editorTitle}>
                    <h2>
                      {editor.kind === "user"
                        ? editor.row
                          ? "Cập nhật tài khoản"
                          : "Tạo tài khoản"
                        : editor.row
                          ? "Cập nhật phòng ban"
                          : "Thêm phòng ban"}
                    </h2>
                    <button
                      disabled={busy}
                      aria-label="Đóng biểu mẫu"
                      onClick={() => setEditor(null)}
                    >
                      ×
                    </button>
                  </div>
                  {editor.kind === "user" ? (
                    <UserEditor
                      key={editor.row?.id || "new-user"}
                      row={editor.row}
                      catalog={catalog}
                      busy={busy}
                      save={save}
                    />
                  ) : (
                    <DepartmentEditor
                      key={editor.row?.id || "new-department"}
                      row={editor.row}
                      catalog={catalog}
                      busy={busy}
                      save={save}
                    />
                  )}
                </aside>
              )}
            </div>
          </>
        )}
      </main>
    </AppFrame>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value?: number;
}) {
  return (
    <article className={styles.stat}>
      <span>
        <Icon name={icon} />
      </span>
      <div>
        <strong>{value ?? "—"}</strong>
        <p>{label}</p>
      </div>
    </article>
  );
}

function UserEditor({
  row,
  catalog,
  busy,
  save,
}: {
  row?: Account;
  catalog: Catalog;
  busy: boolean;
  save: Save;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const common = {
      full_name: values.get("full_name"),
      employee_code: values.get("employee_code"),
      department_id: values.get("department_id"),
    };
    if (row)
      await save(
        `/admin/users/${row.id}`,
        {
          ...common,
          revision: row.revision,
          is_active: values.get("is_active") === "true",
          head_departments: values.getAll("head_departments"),
          reason: values.get("reason"),
        },
        "PUT",
      );
    else
      await save(
        "/admin/users",
        {
          ...common,
          username: values.get("username"),
          password: values.get("password"),
        },
        "POST",
      );
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className={styles.formFields}>
        <label>
          Họ và tên
          <input
            name="full_name"
            required
            minLength={2}
            maxLength={150}
            defaultValue={row?.full_name}
            autoComplete="off"
          />
        </label>
        <label>
          Mã nhân viên
          <input
            name="employee_code"
            required
            maxLength={50}
            defaultValue={row?.employee_code}
            autoComplete="off"
          />
        </label>
        <label>
          Tên đăng nhập
          <input
            name="username"
            aria-label="Tên đăng nhập"
            required={!row}
            readOnly={!!row}
            pattern="[a-zA-Z0-9._-]{3,50}"
            defaultValue={row?.username || ""}
            autoComplete="off"
          />
          <small>
            {row
              ? "Tên đăng nhập được giữ cố định."
              : "3–50 ký tự: chữ, số, dấu chấm, gạch dưới hoặc gạch ngang."}
          </small>
        </label>
        <label>
          Phòng ban
          <select
            name="department_id"
            aria-label="Phòng ban"
            required
            defaultValue={row?.department_id || ""}
          >
            <option value="">Chọn phòng ban</option>
            {catalog.departments
              .filter((d) => d.active || d.id === row?.department_id)
              .map((d) => (
                <option key={d.id} value={d.id} disabled={!d.active}>
                  {d.name}
                  {!d.active ? " (ngừng hoạt động)" : ""}
                </option>
              ))}
          </select>
        </label>
        {row ? (
          <>
            <label>
              Trạng thái
              <select
                name="is_active"
                aria-label="Trạng thái"
                defaultValue={String(row.is_active)}
              >
                <option value="true">Hoạt động</option>
                <option value="false">Khóa tài khoản</option>
              </select>
            </label>
            <fieldset className={styles.scopeFields}>
              <legend>Phạm vi trưởng bộ phận</legend>
              <p>
                Chọn các phòng ban người này được duyệt nội dung và quản lý
                nhiệm vụ.
              </p>
              {catalog.departments
                .filter((d) => d.active)
                .map((d) => (
                  <label key={d.id} className={styles.checkbox}>
                    <input
                      type="checkbox"
                      name="head_departments"
                      value={d.id}
                      defaultChecked={row.roles.some(
                        (r) =>
                          r.code === "DEPARTMENT_HEAD" &&
                          r.scope_department_id === d.id,
                      )}
                    />
                    {d.name}
                  </label>
                ))}
              <small>Bỏ hết lựa chọn để chỉ giữ quyền nhân viên.</small>
            </fieldset>
            <label>
              Lý do thay đổi
              <textarea
                name="reason"
                required
                minLength={8}
                maxLength={500}
                rows={3}
                placeholder="Ví dụ: điều chuyển sang bộ phận kỹ thuật"
              />
            </label>
            <p className={styles.formNote}>
              Đổi bộ phận, phạm vi quyền hoặc trạng thái sẽ thu hồi các phiên
              đăng nhập cũ. Lịch sử đọc, học và nội dung được giữ lại.
            </p>
          </>
        ) : (
          <>
            <label>
              Mật khẩu ban đầu
              <input
                type="password"
                name="password"
                aria-label="Mật khẩu ban đầu"
                required
                minLength={12}
                maxLength={256}
                autoComplete="new-password"
              />
              <small>
                Tối thiểu 12 ký tự. Người dùng phải đổi mật khẩu ở lần đăng nhập
                đầu tiên.
              </small>
            </label>
            <p className={styles.formNote}>
              Tài khoản mới có quyền nhân viên. Sau khi tạo, mở Chỉnh sửa để
              phân công phạm vi trưởng bộ phận nếu cần.
            </p>
          </>
        )}
        <button className={styles.primary} type="submit">
          {busy ? "Đang lưu…" : row ? "Lưu thay đổi" : "Tạo tài khoản"}
        </button>
      </fieldset>
    </form>
  );
}

function DepartmentEditor({
  row,
  catalog,
  busy,
  save,
}: {
  row?: Department;
  catalog: Catalog;
  busy: boolean;
  save: Save;
}) {
  const possibleParents = catalog.departments.filter((d) => {
    if (!d.active || d.id === row?.id) return false;
    const visited = new Set<string>();
    let current: Department | undefined = d;
    while (current) {
      if (current.id === row?.id || visited.has(current.id)) return false;
      visited.add(current.id);
      current = catalog.departments.find(
        (item) => item.id === current?.parent_id,
      );
    }
    return true;
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    await save(
      row ? `/admin/departments/${row.id}` : "/admin/departments",
      {
        revision: row?.revision ?? null,
        code: String(values.get("code") || "")
          .trim()
          .toUpperCase(),
        name: values.get("name"),
        parent_id: values.get("parent_id") || null,
        active: values.get("active") === "true",
        reason: values.get("reason"),
      },
      row ? "PUT" : "POST",
    );
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className={styles.formFields}>
        <label>
          Tên phòng ban
          <input
            name="name"
            required
            minLength={2}
            maxLength={150}
            defaultValue={row?.name}
          />
        </label>
        <label>
          Mã phòng ban
          <input
            name="code"
            aria-label="Mã phòng ban"
            required
            minLength={2}
            maxLength={30}
            pattern="[A-Za-z0-9][A-Za-z0-9_-]{1,29}"
            defaultValue={row?.code}
          />
          <small>
            2–30 ký tự chữ, số, gạch dưới hoặc gạch ngang; được lưu bằng chữ in
            hoa.
          </small>
        </label>
        <label>
          Trực thuộc
          <select
            name="parent_id"
            aria-label="Trực thuộc"
            defaultValue={row?.parent_id || ""}
          >
            <option value="">Không có — phòng ban cấp gốc</option>
            {possibleParents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Trạng thái
          <select
            name="active"
            aria-label="Trạng thái phòng ban"
            defaultValue={String(row?.active ?? true)}
          >
            <option value="true">Hoạt động</option>
            <option value="false">Ngừng hoạt động</option>
          </select>
        </label>
        <label>
          Lý do thay đổi
          <textarea
            name="reason"
            required
            minLength={8}
            maxLength={500}
            rows={3}
            placeholder="Ví dụ: bổ sung phòng ban theo cơ cấu tổ chức"
          />
        </label>
        <p className={styles.formNote}>
          Phòng ban còn nhân sự hoạt động, phạm vi quyền hoặc phòng ban trực
          thuộc cần được điều chuyển trước khi ngừng hoạt động.
        </p>
        <button className={styles.primary} type="submit">
          {busy ? "Đang lưu…" : row ? "Lưu phòng ban" : "Thêm phòng ban"}
        </button>
      </fieldset>
    </form>
  );
}

const roleDescription: Record<string, string> = {
  SUPER_ADMIN:
    "Quản trị tối cao: xem và quản lý các module trên toàn hệ thống. Vai trò được cấp riêng bởi người vận hành và ghi nhật ký.",
  EMPLOYEE:
    "Tra cứu nội dung theo quyền, chia sẻ kiến thức và thực hiện nhiệm vụ đọc, học được giao.",
  DEPARTMENT_HEAD:
    "Duyệt tri thức, xác minh sự cố, giao đọc và giao học trong các phòng ban được phân công.",
  HR: "Biên soạn, duyệt và ban hành nội quy theo phạm vi được cấp, với quy tắc tách người soạn và người duyệt.",
  TECH_ADMIN:
    "Quản lý tài khoản, cơ cấu phòng ban và phân công trưởng bộ phận. Quyền đọc nội dung tuân theo phạm vi tài khoản.",
};
