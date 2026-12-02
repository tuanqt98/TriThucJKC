"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, type User } from "./api";
import { AppFrame } from "./app-frame";
import styles from "./management-reports.module.css";

type Kind = "reading" | "training" | "approvals" | "incidents";
type Catalog = {
  departments: { id: string; name: string }[];
  statuses: Record<string, string>;
};
type Column = { key: string; label: string; type: string };
type Row = Record<string, string | number | null>;
type Report = {
  items: Row[];
  columns: Column[];
  total: number;
  summary: Record<string, number>;
  note: string;
  generated_at: string;
};
type Filters = {
  departmentId: string;
  since: string;
  until: string;
  status: string;
  q: string;
};
const labels: Record<Kind, string> = {
  reading: "Đọc tài liệu",
  training: "Học & thi",
  approvals: "Chờ phê duyệt",
  incidents: "Sự cố tái diễn",
};
const states: Record<Kind, string[]> = {
  reading: ["READ", "UNREAD", "OVERDUE", "SCHEDULED"],
  training: [
    "COMPLETED",
    "OVERDUE",
    "FAILED",
    "IN_PROGRESS",
    "NOT_STARTED",
    "SCHEDULED",
  ],
  approvals: ["PENDING", "APPROVED", "CHANGES_REQUESTED", "REJECTED"],
  incidents: ["VERIFIED", "UNVERIFIED"],
};
const dateVN = (value: number) =>
  new Date(value + 7 * 3600000).toISOString().slice(0, 10);
const defaults = (): Filters => ({
  departmentId: "",
  since: dateVN(Date.now() - 29 * 86400000),
  until: dateVN(Date.now()),
  status: "",
  q: "",
});
const params = (filters: Filters) =>
  new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
export function ManagementReports() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null),
    [catalog, setCatalog] = useState<Catalog | null>(null);
  const [kind, setKind] = useState<Kind>("reading"),
    [filters, setFilters] = useState(defaults),
    [draft, setDraft] = useState(defaults);
  const [data, setData] = useState<Report | null>(null),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true),
    [exporting, setExporting] = useState(false),
    [error, setError] = useState("");
  const [denied, setDenied] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setLoading(true);
      setData(null);
      setError("");
      setNotice("");
      try {
        const me = await api<User>("/auth/me", { signal: abort.signal });
        if (abort.signal.aborted) return;
        setUser(me);
        if (me.must_change_password) {
          router.replace("/account");
          return;
        }
        const lookup = await api<Catalog>("/reports/catalog", {
          signal: abort.signal,
        });
        const result = await api<Report>(
          `/reports/${kind}?${params(filters)}&page=${page}&pageSize=25`,
          { signal: abort.signal },
        );
        if (!abort.signal.aborted) {
          setCatalog(lookup);
          setData(result);
          setDenied(false);
        }
      } catch (e) {
        if (!abort.signal.aborted) {
          if (e instanceof ApiError && e.status === 401)
            router.replace("/login");
          else if (e instanceof ApiError && e.status === 403) {
            setDenied(true);
            setData(null);
          } else setError((e as Error).message);
        }
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => abort.abort();
  }, [kind, filters, page, refresh, router]);
  async function download() {
    if (exporting || loading) return;
    setExporting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/v1/reports/${kind}/export?${params(filters)}`,
        { credentials: "same-origin", cache: "no-store" },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error?.message || "Không thể xuất báo cáo.");
      }
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `jkc-${kind}-${filters.until}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Đã xuất Excel toàn bộ kết quả theo bộ lọc hiện tại.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  function value(row: Row, col: Column) {
    const raw = row[col.key];
    if (raw === null || raw === undefined) return "—";
    if (col.type === "status" && kind === "training" && raw === "SCHEDULED")
      return "Chưa đến lịch";
    if (col.type === "status")
      return catalog?.statuses[String(raw)] || String(raw);
    if (col.type === "datetime")
      return new Date(String(raw)).toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      });
    const text: Record<string, string> = {
      ARTICLE: "Tri thức",
      DOCUMENT: "Tài liệu",
      INCIDENT_GUIDE: "Hướng dẫn sự cố",
      COURSE: "Khóa học",
      LOW: "Thấp",
      MEDIUM: "Trung bình",
      HIGH: "Cao",
      CRITICAL: "Nghiêm trọng",
    };
    return col.type === "number"
      ? Number(raw).toLocaleString("vi-VN", { maximumFractionDigits: 2 })
      : text[String(raw)] || String(raw);
  }
  return (
    <AppFrame
      user={user}
      path="/reports"
      title="Báo cáo quản lý"
      onSearch={(e) => {
        e.preventDefault();
        router.push(
          `/knowledge?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q") || ""))}`,
        );
      }}
    >
      <main className={styles.page}>
        <header className={styles.heading}>
          <div>
            <span>THEO DÕI KẾT QUẢ</span>
            <h1>Báo cáo quản lý</h1>
            <p>Tiến độ và điểm tồn đọng trong phạm vi được phân công.</p>
          </div>
          {!denied && (
            <button
              className="button"
              disabled={loading || exporting || !data}
              onClick={() => void download()}
            >
              {exporting ? "Đang xuất…" : "Xuất Excel (.xlsx)"}
            </button>
          )}
        </header>
        {denied ? (
          <section className={styles.card}>
            <h2>Bạn không có quyền xem báo cáo quản lý</h2>
            <p>Cần vai trò trưởng bộ phận hoặc HR theo phạm vi được cấp.</p>
          </section>
        ) : (
          <>
            <div
              role="tablist"
              aria-label="Nhóm báo cáo"
              className={styles.tabs}
            >
              {(Object.keys(labels) as Kind[]).map((key) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={kind === key}
                  disabled={loading || exporting}
                  onClick={() => {
                    setKind(key);
                    setPage(1);
                    setFilters((f) => ({ ...f, status: "" }));
                    setDraft((f) => ({ ...f, status: "" }));
                  }}
                >
                  {labels[key]}
                </button>
              ))}
            </div>
            <form
              className={styles.filters}
              onSubmit={(e) => {
                e.preventDefault();
                setFilters({ ...draft });
                setPage(1);
              }}
            >
              <label>
                Bộ phận
                <select
                  aria-label="Bộ phận báo cáo"
                  value={draft.departmentId}
                  onChange={(e) =>
                    setDraft((f) => ({ ...f, departmentId: e.target.value }))
                  }
                >
                  <option value="">Tất cả trong phạm vi</option>
                  {catalog?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Từ ngày
                <input
                  aria-label="Từ ngày"
                  type="date"
                  required
                  value={draft.since}
                  onChange={(e) =>
                    setDraft((f) => ({ ...f, since: e.target.value }))
                  }
                />
              </label>
              <label>
                Đến hết ngày
                <input
                  aria-label="Đến hết ngày"
                  type="date"
                  required
                  value={draft.until}
                  onChange={(e) =>
                    setDraft((f) => ({ ...f, until: e.target.value }))
                  }
                />
              </label>
              <label>
                Trạng thái
                <select
                  aria-label="Trạng thái báo cáo"
                  value={draft.status}
                  onChange={(e) =>
                    setDraft((f) => ({ ...f, status: e.target.value }))
                  }
                >
                  <option value="">Tất cả trạng thái</option>
                  {states[kind].map((s) => (
                    <option key={s} value={s}>
                      {kind === "training" && s === "SCHEDULED"
                        ? "Chưa đến lịch"
                        : catalog?.statuses[s] || s}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tìm kiếm
                <input
                  aria-label="Tìm trong báo cáo"
                  value={draft.q}
                  onChange={(e) =>
                    setDraft((f) => ({ ...f, q: e.target.value }))
                  }
                  placeholder="Tiêu đề, nhân viên, bộ phận"
                  maxLength={200}
                />
              </label>
              <button className="button" disabled={loading || exporting}>
                Áp dụng bộ lọc
              </button>
            </form>
            {error && (
              <p className={styles.error} role="alert">
                {error}{" "}
                <button onClick={() => setRefresh((n) => n + 1)}>
                  Tải lại báo cáo
                </button>
              </p>
            )}
            {notice && (
              <p role="status" className={styles.notice}>
                {notice}
              </p>
            )}
            {loading ? (
              <p role="status" aria-busy="true">
                Đang tải báo cáo…
              </p>
            ) : (
              data && (
                <>
                  <div className={styles.stats}>
                    <article>
                      <small>Tổng kết quả</small>
                      <strong>{data.total}</strong>
                    </article>
                    {Object.entries(data.summary).map(([status, count]) => (
                      <article key={status}>
                        <small>
                          {kind === "training" && status === "SCHEDULED"
                            ? "Chưa đến lịch"
                            : catalog?.statuses[status] || status}
                        </small>
                        <strong>{count}</strong>
                      </article>
                    ))}
                  </div>
                  <p className={styles.note}>
                    {data.note} Thời gian hiển thị theo giờ Việt Nam. Tối đa 366
                    ngày/lần tra cứu; Excel tối đa 10.000 dòng.
                  </p>
                  <section className={styles.card}>
                    <div className={styles.resultHeading}>
                      <h2>{labels[kind]}</h2>
                      <button
                        disabled={loading || exporting}
                        onClick={() => setRefresh((n) => n + 1)}
                      >
                        Làm mới
                      </button>
                    </div>
                    {!data.items.length ? (
                      <p>
                        Không có dữ liệu phù hợp với bộ lọc trong phạm vi của
                        bạn.
                      </p>
                    ) : (
                      <div
                        className={styles.tableWrap}
                        tabIndex={0}
                        role="region"
                        aria-label="Bảng kết quả báo cáo có thể cuộn ngang"
                      >
                        <table>
                          <thead>
                            <tr>
                              {data.columns.map((c) => (
                                <th key={c.key}>{c.label}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {data.items.map((row) => (
                              <tr key={String(row.id)}>
                                {data.columns.map((c) => (
                                  <td key={c.key}>{value(row, c)}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <footer className={styles.pagination}>
                      <button
                        disabled={page <= 1 || exporting}
                        onClick={() => setPage((p) => p - 1)}
                      >
                        Trước
                      </button>
                      <span>
                        Trang {page} / {Math.max(1, Math.ceil(data.total / 25))}{" "}
                        · {data.total} kết quả
                      </span>
                      <button
                        disabled={page * 25 >= data.total || exporting}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Sau
                      </button>
                    </footer>
                    <small className={styles.note}>
                      Tạo lúc{" "}
                      {new Date(data.generated_at).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                      . File Excel lấy dữ liệu mới tại thời điểm xuất và áp dụng
                      cùng bộ lọc.
                    </small>
                  </section>
                </>
              )
            )}
          </>
        )}
      </main>
    </AppFrame>
  );
}
