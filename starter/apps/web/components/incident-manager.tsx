"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "./api";
import { useManagement } from "./use-management";
import { IncidentGuideLinks } from "./incident-guide-links";
import { AppFrame } from "./app-frame";
import { Icon } from "./icon";
import ui from "./authoring.module.css";
import styles from "./incident-manager.module.css";

const severities: Record<string, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Nghiêm trọng",
};
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
type Solution = {
  proposed_by: string;
  id: string;
  cause_hypothesis: string;
  steps: string[];
  outcome: string;
  status: string;
  revision: number;
  verified_cause: string | null;
};
type Incident = {
  id: string;
  created_at: string;
  title: string;
  process_id: string;
  severity: string;
  symptoms: string;
  conditions: Record<string, unknown>;
  revision: number;
  can_edit: boolean;
  can_verify: boolean;
  solutions: Solution[];
  occurrences: {
    id: string;
    note: string;
    outcome: string;
    occurred_at: string;
  }[];
};
export function IncidentManager() {
  const router = useRouter();
  const m = useManagement<Incident>("/workspace/incidents");
  const [processes, setProcesses] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [processError, setProcessError] = useState("");
  const params = useSearchParams();
  const routeId = params.get("id");
  const [selection, setSelection] = useState<{
    routeId: string | null;
    id: string;
  } | null>(null);
  const selected = selection?.routeId === routeId ? selection.id : routeId;
  const [query, setQuery] = useState("");
  const [processFilter, setProcessFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [detailTab, setDetailTab] = useState<"solutions" | "recurrences">(
    "solutions",
  );
  const item = m.rows.find((r) => r.id === selected);
  useEffect(() => {
    api<{ id: string; name: string }[]>("/processes")
      .then(setProcesses)
      .catch((e) => setProcessError(e.message));
  }, []);
  async function save(e: React.FormEvent<HTMLFormElement>, edit?: Incident) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const result = await m.mutate(
      "/workspace/incidents",
      {
        ...(edit ? { incident_id: edit.id, revision: edit.revision } : {}),
        title: f.get("title"),
        process_id: f.get("process"),
        severity: f.get("severity"),
        symptoms: f.get("symptoms"),
        conditions: { text: f.get("conditions") },
      },
      edit ? "PUT" : "POST",
    );
    if (result && !edit && typeof result.id === "string") {
      form.reset();
      setSelection({ routeId, id: result.id });
      setDetailTab("solutions");
    }
  }
  function fields(edit?: Incident) {
    return (
      <>
        <label>
          Tiêu đề sự cố
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={edit?.title}
          />
        </label>
        <label>
          Công đoạn
          <select name="process" required defaultValue={edit?.process_id}>
            <option value="">Chọn công đoạn</option>
            {processes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Mức độ
          <select name="severity" defaultValue={edit?.severity || "LOW"}>
            <option value="LOW">Thấp</option>
            <option value="MEDIUM">Trung bình</option>
            <option value="HIGH">Cao</option>
            <option value="CRITICAL">Nghiêm trọng</option>
          </select>
        </label>
        <label>
          Hiện tượng
          <textarea
            name="symptoms"
            required
            rows={3}
            defaultValue={edit?.symptoms}
          />
        </label>
        <label>
          Điều kiện phát sinh
          <textarea
            name="conditions"
            required
            rows={3}
            defaultValue={
              edit
                ? String(
                    edit.conditions.text || JSON.stringify(edit.conditions),
                  )
                : ""
            }
          />
        </label>
      </>
    );
  }
  const verified = (record: Incident) =>
    record.solutions.some((s) => s.status === "VERIFIED");
  const counts = {
    unverified: m.rows.filter((r) => !verified(r)).length,
    verified: m.rows.filter(verified).length,
    recurring: m.rows.filter((r) => r.occurrences.length > 0).length,
    urgent: m.rows.filter((r) => ["HIGH", "CRITICAL"].includes(r.severity))
      .length,
  };
  const filtered = m.rows
    .filter(
      (r) =>
        fold(`${r.title} ${r.symptoms}`).includes(fold(query)) &&
        (!processFilter || r.process_id === processFilter) &&
        (!severityFilter || r.severity === severityFilter) &&
        (!statusFilter ||
          (statusFilter === "verified"
            ? verified(r)
            : statusFilter === "unverified"
              ? !verified(r)
              : statusFilter === "recurring"
                ? r.occurrences.length > 0
                : ["HIGH", "CRITICAL"].includes(r.severity))),
    )
    .sort(
      (a, b) =>
        Date.parse(b.created_at) - Date.parse(a.created_at) ||
        a.id.localeCompare(b.id),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 6));
  const currentPage = Math.min(page, pages);
  function focusEditor() {
    if (window.matchMedia("(max-width: 900px)").matches)
      document
        .getElementById("incident-editor")
        ?.scrollIntoView({ block: "start", behavior: "auto" });
  }
  function choose(record: Incident) {
    setSelection({ routeId, id: record.id });
    setDetailTab("solutions");
    focusEditor();
  }
  function clearFilters() {
    setQuery("");
    setProcessFilter("");
    setSeverityFilter("");
    setStatusFilter("");
    setPage(1);
  }
  return (
    <AppFrame
      user={m.user}
      path="/incidents/manage"
      title="Hồ sơ & tái diễn"
      onSearch={(e) => {
        e.preventDefault();
        router.push(
          `/incidents?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q") || ""))}`,
        );
      }}
    >
      <main id="main" className={`${ui.page} ${styles.page}`}>
        <div className={ui.breadcrumb}>
          <Link href="/">Trang chủ</Link>
          <span>/</span>
          <span>Hồ sơ & tái diễn</span>
        </div>
        <header className={ui.hero}>
          <div className={ui.heroContent}>
            <span className={ui.eyebrow}>
              <span />
              GHI NHẬN · XÁC MINH · CHIA SẺ
            </span>
            <h1>Hồ sơ sự cố và tái diễn</h1>
            <p>
              Theo dõi từng tình huống, kiểm chứng giải pháp, tích lũy kinh
              nghiệm cho đội ngũ.
            </p>
            <div className={ui.heroActions}>
              <button
                className={ui.primary}
                disabled={m.busy}
                onClick={() => {
                  setSelection({ routeId, id: "" });
                  focusEditor();
                }}
              >
                <Icon name="plus" />
                Ghi nhận sự cố mới
              </button>
              <Link className={ui.secondary} href="/incidents">
                <Icon name="knowledge" />
                Hướng dẫn đã duyệt
                <Icon name="arrow" />
              </Link>
            </div>
          </div>
          <div className={ui.heroArt} aria-hidden="true">
            <div className={ui.artBack} />
            <div className={ui.artPaper}>
              <span>
                <Icon name="incident" />
                HỒ SƠ SỰ CỐ
              </span>
              <i />
              <i />
              <i />
              <div>
                <b>
                  <Icon name="check" />
                </b>
                Kiểm chứng để cải tiến
              </div>
            </div>
            <div className={ui.artSeal}>
              <Icon name="shield" />
            </div>
          </div>
        </header>
        <section className={ui.stats} aria-label="Tổng quan hồ sơ sự cố">
          {(
            [
              ["unverified", "Chưa xác minh", "clock", "DRAFT"],
              ["verified", "Đã xác minh", "shield", "APPROVED"],
              [
                "recurring",
                "Hồ sơ có tái diễn",
                "incident",
                "CHANGES_REQUESTED",
              ],
              ["urgent", "Mức độ cao / nghiêm trọng", "incident", "PENDING"],
            ] as const
          ).map(([key, label, icon, tone]) => (
            <button
              key={key}
              className={`${ui.stat} ${ui[tone]}`}
              aria-pressed={statusFilter === key}
              disabled={m.busy}
              onClick={() => {
                setStatusFilter(statusFilter === key ? "" : key);
                setPage(1);
              }}
            >
              <span className={ui.statIcon}>
                <Icon name={icon} />
              </span>
              <span>
                <span className={ui.statName}>{label}</span>
                <strong>{counts[key]}</strong>
                <small>Trong phạm vi được quyền xem</small>
              </span>
              <Icon name="arrow" />
            </button>
          ))}
        </section>
        <div className={styles.sectionBar}>
          <span>
            <Icon name="incident" />
            <b>Không gian xử lý sự cố</b>
          </span>
          <span>{m.rows.length} hồ sơ trong phạm vi</span>
        </div>
        {m.loading && (
          <p role="status" className={ui.message}>
            Đang tải hồ sơ sự cố…
          </p>
        )}
        {(m.error || processError) && (
          <p role="alert" className={ui.error}>
            {m.error || processError}
          </p>
        )}
        {m.notice && (
          <p role="status" className={ui.success}>
            <Icon name="check" />
            {m.notice}
          </p>
        )}
        <div className={ui.layout}>
          <section className={ui.catalog} aria-label="Hồ sơ trong phạm vi">
            <div className={ui.sectionTitle}>
              <div>
                <h2>Hồ sơ trong phạm vi</h2>
                <p>Tìm tình huống và theo dõi xử lý</p>
              </div>
              <span className={ui.total}>{m.rows.length}</span>
            </div>
            <div className={ui.catalogFilters}>
              <label className={ui.search}>
                <Icon name="search" />
                <input
                  aria-label="Tìm hồ sơ"
                  placeholder="Tiêu đề / hiện tượng…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <select
                aria-label="Lọc công đoạn hồ sơ"
                value={processFilter}
                onChange={(e) => {
                  setProcessFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Mọi công đoạn</option>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <div className={ui.filterPair}>
                <select
                  aria-label="Lọc mức độ hồ sơ"
                  value={severityFilter}
                  onChange={(e) => {
                    setSeverityFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Mọi mức độ</option>
                  {Object.entries(severities).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Lọc trạng thái hồ sơ"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Mọi trạng thái</option>
                  <option value="unverified">Chưa xác minh</option>
                  <option value="verified">Đã xác minh</option>
                  <option value="recurring">Có tái diễn</option>
                  <option value="urgent">Cao / nghiêm trọng</option>
                </select>
              </div>
            </div>
            <div className={ui.versionList}>
              {filtered
                .slice((currentPage - 1) * 6, currentPage * 6)
                .map((record) => (
                  <button
                    key={record.id}
                    className={ui.version}
                    disabled={m.busy}
                    onClick={() => choose(record)}
                    aria-pressed={record.id === selected}
                  >
                    <span
                      className={`${ui.fileIcon} ${styles[record.severity]}`}
                    >
                      <Icon name="incident" />
                    </span>
                    <span className={ui.versionText}>
                      <strong>{record.title}</strong>
                      <small>
                        {processes.find((p) => p.id === record.process_id)
                          ?.name || "Công đoạn"}{" "}
                        · {record.occurrences.length} lần tái diễn
                      </small>
                      <span
                        className={`${ui.badge} ${verified(record) ? ui.APPROVED : ui.PENDING}`}
                      >
                        {verified(record)
                          ? "Có phương án đã xác minh"
                          : "Chưa xác minh"}
                      </span>
                      <span
                        className={`${styles.severity} ${styles[record.severity]}`}
                      >
                        {severities[record.severity] || record.severity}
                      </span>
                    </span>
                    <span className={ui.chevron}>›</span>
                  </button>
                ))}
              {!filtered.length && !m.loading && (
                <div className={ui.empty}>
                  <Icon name="search" />
                  <b>
                    {m.rows.length
                      ? "Không tìm thấy hồ sơ"
                      : "Chưa có hồ sơ được quyền xem."}
                  </b>
                  <p>
                    {m.rows.length
                      ? "Thử từ khóa hoặc bộ lọc khác."
                      : "Ghi nhận tình huống đầu tiên để bắt đầu theo dõi."}
                  </p>
                  {m.rows.length > 0 && (
                    <button onClick={clearFilters}>Xóa bộ lọc hồ sơ</button>
                  )}
                </div>
              )}
            </div>
            <footer className={ui.pagination}>
              <span>
                {filtered.length} hồ sơ · {currentPage}/{pages}
              </span>
              <div>
                <button
                  aria-label="Trang hồ sơ trước"
                  disabled={currentPage <= 1 || m.busy}
                  onClick={() => setPage(currentPage - 1)}
                >
                  ‹
                </button>
                <button
                  aria-label="Trang hồ sơ sau"
                  disabled={currentPage >= pages || m.busy}
                  onClick={() => setPage(currentPage + 1)}
                >
                  ›
                </button>
              </div>
            </footer>
            <div className={ui.catalogNote}>
              <Icon name="lock" />
              <p>
                Giải pháp cần được xác minh trước khi tổng hợp thành hướng dẫn
                để phê duyệt.
              </p>
            </div>
          </section>
          <div
            className={`${ui.editorColumn} ${styles.editor}`}
            id="incident-editor"
          >
            <section
              className={`${ui.createCard} ${styles.card}`}
              hidden={!!item}
            >
              <div className={ui.editorHeading}>
                <span className={ui.newIcon}>
                  <Icon name="plus" />
                </span>
                <div>
                  <span className={ui.kicker}>
                    BẮT ĐẦU TỪ TÌNH HUỐNG THỰC TẾ
                  </span>
                  <h2>Ghi nhận sự cố</h2>
                  <p>
                    Mô tả rõ hiện tượng và điều kiện để đội ngũ cùng đối chiếu.
                  </p>
                </div>
              </div>
              <form onSubmit={(e) => save(e)}>
                <fieldset disabled={m.busy} className={styles.fieldGrid}>
                  {fields()}
                </fieldset>
                <div className={ui.formFooter}>
                  <span>
                    <Icon name="shield" />
                    Hồ sơ giúp lưu lại bằng chứng, chưa thay thế hướng dẫn vận
                    hành đã duyệt.
                  </span>
                  <button className={ui.primary} disabled={m.busy}>
                    <Icon name="plus" />
                    Lưu hồ sơ sự cố
                  </button>
                </div>
              </form>
              <div className={ui.steps}>
                <div>
                  <span>1</span>
                  <b>Ghi nhận sự cố</b>
                </div>
                <i />
                <div>
                  <span>2</span>
                  <b>Xác minh giải pháp</b>
                </div>
                <i />
                <div>
                  <span>3</span>
                  <b>Chia sẻ hướng dẫn</b>
                </div>
              </div>
            </section>
            {routeId && !item && !m.loading && selected === routeId && (
              <p className={ui.message}>
                Hồ sơ không tồn tại hoặc bạn chưa có quyền xem. Bạn vẫn có thể
                ghi nhận sự cố mới.
              </p>
            )}
            {item && (
              <section
                className={`${ui.editorCard} ${styles.card}`}
                key={item.id + ":" + item.revision}
              >
                <div className={ui.selectedHeading}>
                  <div className={styles.meta}>
                    <span
                      className={`${ui.badge} ${verified(item) ? ui.APPROVED : ui.PENDING}`}
                    >
                      {verified(item)
                        ? "Có phương án đã xác minh"
                        : "Chưa xác minh"}
                    </span>
                    <span
                      className={`${styles.severity} ${styles[item.severity]}`}
                    >
                      {severities[item.severity]}
                    </span>
                    <span>
                      {processes.find((p) => p.id === item.process_id)?.name}
                    </span>
                  </div>
                  <h2>{item.title}</h2>
                  <p>
                    {item.solutions.length} phương án ·{" "}
                    {item.occurrences.length} lần tái diễn · Lần sửa{" "}
                    {item.revision}
                  </p>
                </div>
                <div className={styles.overview}>
                  <div>
                    <span>Hiện tượng</span>
                    <p>{item.symptoms}</p>
                  </div>
                  <div>
                    <span>Điều kiện phát sinh</span>
                    <p>
                      {String(
                        item.conditions.text || JSON.stringify(item.conditions),
                      )}
                    </p>
                  </div>
                </div>
                {item.can_edit &&
                  !item.solutions.some((s) => s.status === "VERIFIED") && (
                    <details>
                      <summary>Sửa hồ sơ</summary>
                      <form onSubmit={(e) => save(e, item)}>
                        {fields(item)}
                        <button disabled={m.busy} className="button">
                          Lưu chỉnh sửa hồ sơ
                        </button>
                      </form>
                    </details>
                  )}

                <div
                  className={`${ui.tabs} ${styles.detailTabs}`}
                  role="tablist"
                  aria-label="Chi tiết hồ sơ sự cố"
                >
                  <button
                    id="incident-solutions-tab"
                    role="tab"
                    aria-controls="incident-solutions-panel"
                    aria-selected={detailTab === "solutions"}
                    disabled={m.busy}
                    onClick={() => setDetailTab("solutions")}
                  >
                    <Icon name="shield" />
                    Phương án & xác minh<span>{item.solutions.length}</span>
                  </button>
                  <button
                    id="incident-recurrences-tab"
                    role="tab"
                    aria-controls="incident-recurrences-panel"
                    aria-selected={detailTab === "recurrences"}
                    disabled={m.busy}
                    onClick={() => setDetailTab("recurrences")}
                  >
                    <Icon name="clock" />
                    Tái diễn & kết quả<span>{item.occurrences.length}</span>
                  </button>
                </div>
                <div
                  id="incident-solutions-panel"
                  role="tabpanel"
                  aria-labelledby="incident-solutions-tab"
                  hidden={detailTab !== "solutions"}
                  className={styles.solutions}
                >
                  <h3>Nguyên nhân, phương án và kết quả</h3>
                  {m.user && (
                    <IncidentGuideLinks incident={item} user={m.user} />
                  )}
                  {!item.solutions.length && <p>Chưa có phương án.</p>}
                  {item.solutions.map((s) => (
                    <article className="version-choice" key={s.id}>
                      <strong>
                        {s.status === "VERIFIED"
                          ? "Đã xác minh"
                          : "Đề xuất — chưa xác minh"}
                      </strong>
                      <p>Nguyên nhân giả thuyết: {s.cause_hypothesis}</p>
                      <ol>
                        {s.steps.map((step, k) => (
                          <li key={k}>{step}</li>
                        ))}
                      </ol>
                      <p>Kết quả: {s.outcome}</p>
                      {s.verified_cause && (
                        <p>Nguyên nhân đã xác minh: {s.verified_cause}</p>
                      )}
                      {item.can_verify &&
                        s.proposed_by !== m.user?.id &&
                        s.status === "PROPOSED" && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const f = new FormData(e.currentTarget);
                              await m.mutate("/workspace/incidents/verify", {
                                incident_id: item.id,
                                solution_id: s.id,
                                incident_revision: item.revision,
                                revision: s.revision,
                                verified_cause: f.get("verified_cause"),
                              });
                            }}
                          >
                            <label>
                              Kết luận xác minh
                              <textarea name="verified_cause" required />
                            </label>
                            <button className="button" disabled={m.busy}>
                              Xác minh phương án
                            </button>
                          </form>
                        )}
                    </article>
                  ))}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      await m.mutate("/workspace/incidents/solutions", {
                        incident_id: item.id,
                        cause: f.get("cause"),
                        steps: String(f.get("steps"))
                          .split("\n")
                          .filter((s) => s.trim()),
                        outcome: f.get("outcome"),
                      });
                    }}
                  >
                    <h3>Đề xuất phương án</h3>
                    <label>
                      Nguyên nhân giả thuyết
                      <textarea name="cause" required />
                    </label>
                    <label>
                      Các bước đề xuất (mỗi dòng một bước)
                      <textarea name="steps" required />
                    </label>
                    <label>
                      Kết quả thực hiện
                      <textarea name="outcome" required />
                    </label>
                    <button disabled={m.busy} className="button">
                      Lưu phương án đề xuất
                    </button>
                  </form>
                </div>
                <div
                  id="incident-recurrences-panel"
                  role="tabpanel"
                  aria-labelledby="incident-recurrences-tab"
                  hidden={detailTab !== "recurrences"}
                  className={styles.recurrences}
                >
                  <div className={styles.recurrenceIntro}>
                    <Icon name="clock" />
                    <div>
                      <h3>Theo dõi tái diễn</h3>
                      <p>
                        Ghi nhận lần gặp lại, kết quả xử lý và đối chiếu hiệu
                        quả của phương án.
                      </p>
                    </div>
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      const form = e.currentTarget;
                      const key =
                        form.dataset.requestKey || crypto.randomUUID();
                      form.dataset.requestKey = key;
                      const result = await m.mutate(
                        "/workspace/incidents/occurrences",
                        {
                          incident_id: item.id,
                          request_key: key,
                          note: f.get("note"),
                          outcome: f.get("outcome"),
                        },
                      );
                      if (result) {
                        form.dataset.requestKey = "";
                        form.reset();
                      }
                    }}
                  >
                    <h3>Tôi cũng gặp lỗi này</h3>
                    <label>
                      Ghi nhận tái diễn
                      <textarea name="note" required />
                    </label>
                    <label>
                      Kết quả khi tái diễn
                      <textarea name="outcome" />
                    </label>
                    <button className="button" disabled={m.busy}>
                      Ghi nhận tái diễn
                    </button>
                  </form>
                  {item.occurrences.map((o) => (
                    <article key={o.id} className="version-choice">
                      <span>
                        {new Date(o.occurred_at).toLocaleString("vi-VN")}
                      </span>
                      <p>{o.note}</p>
                      <p>{o.outcome}</p>
                    </article>
                  ))}

                  {!item.occurrences.length && (
                    <p className={styles.emptyHistory}>
                      Chưa có ghi nhận tái diễn cho hồ sơ này.
                    </p>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
        <footer className={ui.pageFooter}>
          <span>Tri Thức JKC · Ghi nhận để cùng cải tiến</span>
          <Link href="/incidents">
            Tra cứu hướng dẫn đã duyệt
            <Icon name="arrow" />
          </Link>
        </footer>
      </main>
    </AppFrame>
  );
}
