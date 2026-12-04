"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, hasRole, type User } from "./api";
import { AttachmentsPanel } from "./sprint01";
import { ReadingManager } from "./reading-manager";
import { ClassificationFields } from "./taxonomy";
import { DocumentEditor } from "./document-editor";
import { IncidentGuideSource } from "./incident-guide-links";

import { AppFrame } from "./app-frame";
import { Icon } from "./icon";
import styles from "./authoring.module.css";

const kindLabels: Record<string, string> = {
  DOCUMENT: "Nội quy",
  ARTICLE: "Bài tri thức",
  INCIDENT_GUIDE: "Hướng dẫn sự cố",
};
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

type Version = {
  id: string;
  created_at: string;
  title: string;
  kind: string;
  version_id: string;
  version_number: number;
  revision: number;
  status: string;
  body: Record<string, unknown>;
  process_id: string | null;
  can_edit: boolean;
  can_review: boolean;
  remark: string | null;
  equipment_id?: string | null;
  tag_ids?: string[];
  category_id?: string | null;
  effective_at?: string | null;
  section_order?: string[];
  change_note?: string;
};
const states: Record<string, string> = {
  DRAFT: "Bản nháp",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã ban hành",
  CHANGES_REQUESTED: "Yêu cầu chỉnh sửa",
  REJECTED: "Từ chối",
};

export function Authoring() {
  const router = useRouter();
  const params = useSearchParams();
  const target = params.get("id");
  const [user, setUser] = useState<User | null>(null);
  const [rows, setRows] = useState<Version[]>([]);
  const [selected, setSelected] = useState<Version | null>(null);
  const selectionRef = useRef<Version | null>(null);
  const [processes, setProcesses] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [equipment, setEquipment] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [process, setProcess] = useState("");
  const [remark, setRemark] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [page, setPage] = useState(1);
  const [createKind, setCreateKind] = useState("DOCUMENT");
  const [createVisibility, setCreateVisibility] = useState("DEPARTMENT");
  const load = useCallback(async () => {
    const [me, items, stages] = await Promise.all([
      api<User>("/auth/me").then((me) => {
        setUser(me);
        return me;
      }),
      api<Version[]>("/workspace/contents"),
      api<{ id: string; name: string }[]>("/processes"),
    ]);
    setUser(me);
    setRows(items);
    setProcesses(stages);
    return items;
  }, []);
  const choose = useCallback((v: Version) => {
    selectionRef.current = v;
    setSelected(v);
    setEquipment(v.equipment_id || "");
    setTags(v.tag_ids || []);
    setTitle(v.title);
    setText(
      typeof v.body.text === "string"
        ? v.body.text
        : JSON.stringify(v.body, null, 2),
    );
    setProcess(v.process_id || "");
    setRemark("");
    setError("");
    setNotice("");
  }, []);
  useEffect(() => {
    let active = true;
    const initialSelection = selectionRef.current;
    Promise.resolve()
      .then(load)
      .then((items) => {
        // Refresh the list without resetting an editor already opened by create,
        // save, or a manual selection while this request was in flight.
        if (
          active &&
          target &&
          selectionRef.current === initialSelection &&
          selectionRef.current?.id !== target
        ) {
          const chosen = items.find((v) => v.id === target);
          if (chosen) choose(chosen);
        }
      })
      .catch((e) => {
        if (!active) return;
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load, target, router, choose]);
  async function act(action: string) {
    if (!selected || !user) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        content_id: selected.id,
        version_id: selected.version_id,
        revision: selected.revision,
      };
      const result = await api<{ version_id: string }>(
        action === "save"
          ? "/workspace/contents"
          : `/workspace/contents/${action}`,
        {
          method: action === "save" ? "PUT" : "POST",
          body: JSON.stringify(
            action === "save"
              ? {
                  ...payload,
                  title,
                  body: { ...selected.body, text },
                  process_id: process || null,
                  equipment_id: equipment || null,
                  tag_ids: tags,
                }
              : { ...payload, remark },
          ),
        },
        user.csrf_token,
      );
      await load();
      const items = await api<Version[]>("/workspace/contents");
      const updated = items.find((v) => v.version_id === result.version_id);
      if (updated) choose(updated);
      else {
        selectionRef.current = null;
        setSelected(null);
      }
      setNotice(
        "Đã lưu thay đổi và nhật ký. Lịch sử phiên bản cũ được giữ nguyên.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const mode = params.get("view") === "reading" ? "reading" : "compose";
  function openMode(next: "reading" | "compose") {
    const query = new URLSearchParams(params.toString());
    if (next === "reading") query.set("view", "reading");
    else query.delete("view");
    router.replace(`/workspace${query.size ? `?${query}` : ""}`, {
      scroll: false,
    });
  }
  function newDraft() {
    selectionRef.current = null;
    setSelected(null);
    setError("");
    setNotice("");
    router.replace("/workspace", { scroll: false });
  }
  const counts = Object.fromEntries(
    Object.keys(states).map((s) => [
      s,
      rows.filter((v) => v.status === s).length,
    ]),
  );
  const filtered = rows
    .filter(
      (v) =>
        (!filter || v.status === filter) &&
        (!kindFilter || v.kind === kindFilter) &&
        fold(v.title).includes(fold(search)),
    )
    .sort(
      (a, b) =>
        Date.parse(b.created_at) - Date.parse(a.created_at) ||
        b.version_number - a.version_number ||
        a.version_id.localeCompare(b.version_id),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 6));
  const currentPage = Math.min(page, pages);
  const shown = filtered.slice((currentPage - 1) * 6, currentPage * 6);
  return (
    <AppFrame
      user={user}
      path="/workspace"
      title="Biên soạn & phê duyệt"
      onSearch={(e) => {
        e.preventDefault();
        router.push(
          `/knowledge?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q") || ""))}`,
        );
      }}
    >
      <main id="main" className={styles.page}>
        <div className={styles.breadcrumb}>
          <Link href="/">Trang chủ</Link>
          <span>/</span>
          <span>Không gian làm việc</span>
        </div>
        <header className={styles.hero}>
          <div className={styles.heroContent}>
            <span className={styles.eyebrow}>
              <span />
              CÙNG XÂY DỰNG TRI THỨC JKC
            </span>
            <h1>Biên soạn và phê duyệt</h1>
            <p>Từ kinh nghiệm hôm nay đến hướng dẫn hữu ích cho cả đội ngũ.</p>
            <div className={styles.heroActions}>
              <button
                className={styles.primary}
                disabled={busy || !user}
                onClick={newDraft}
              >
                <Icon name="plus" />
                Tạo nội dung mới
              </button>
              {user?.roles.some(
                (role) =>
                  (role.code === "SUPER_ADMIN" &&
                    role.scope_department_id === null) ||
                  (role.code === "DEPARTMENT_HEAD" && role.scope_department_id),
              ) && (
                <Link href="/approvals" className={styles.secondary}>
                  <Icon name="approval" />
                  Đến trang phê duyệt
                  <Icon name="arrow" />
                </Link>
              )}
            </div>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <div className={styles.artBack} />
            <div className={styles.artPaper}>
              <span>
                <Icon name="document" />
                TRI THỨC JKC
              </span>
              <i />
              <i />
              <i />
              <div>
                <b>
                  <Icon name="check" />
                </b>{" "}
                Sẵn sàng chia sẻ
              </div>
            </div>
            <div className={styles.artSeal}>
              <Icon name="shield" />
            </div>
          </div>
        </header>
        <section className={styles.stats} aria-label="Tổng quan phiên bản">
          {[
            ["DRAFT", "Bản nháp", "document", "Tiếp tục hoàn thiện nội dung"],
            [
              "PENDING",
              "Chờ phê duyệt",
              "clock",
              "Theo dõi phản hồi người duyệt",
            ],
            [
              "APPROVED",
              "Phiên bản đã ban hành",
              "check",
              "Lưu giữ lịch sử và tri thức",
            ],
            [
              "CHANGES_REQUESTED",
              "Cần chỉnh sửa",
              "knowledge",
              "Cập nhật theo góp ý",
            ],
          ].map(([status, label, icon, hint]) => (
            <button
              key={status}
              className={`${styles.stat} ${styles[status]}`}
              disabled={busy}
              onClick={() => {
                setFilter(status);
                setPage(1);
                openMode("compose");
              }}
              aria-label={`${label}: ${counts[status] || 0}`}
            >
              <span className={styles.statIcon}>
                <Icon name={icon} />
              </span>
              <span>
                <span className={styles.statName}>{label}</span>
                <strong>{loading ? "—" : counts[status] || 0}</strong>
                <small>{hint}</small>
              </span>
              <Icon name="arrow" />
            </button>
          ))}
        </section>
        <div
          className={styles.tabs}
          role="tablist"
          aria-label="Công việc biên soạn"
        >
          <button
            id="compose-tab"
            role="tab"
            aria-selected={mode === "compose"}
            aria-controls="compose-panel"
            onClick={() => openMode("compose")}
            disabled={busy}
          >
            <Icon name="document" />
            Biên soạn & phiên bản<span>{rows.length}</span>
          </button>
          <button
            id="reading-tab"
            role="tab"
            aria-selected={mode === "reading"}
            aria-controls="reading-panel"
            onClick={() => openMode("reading")}
            disabled={busy}
          >
            <Icon name="team" />
            Giao đọc nội quy
          </button>
          <span className={styles.tabsHint}>
            <Icon name="shield" />
            Phê duyệt đúng vai trò
          </span>
        </div>
        {loading && (
          <p className={styles.message} role="status" aria-busy="true">
            Đang tải không gian làm việc…
          </p>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className={styles.success}>
            <Icon name="check" />
            {notice}
          </p>
        )}
        <div
          id="compose-panel"
          role="tabpanel"
          aria-labelledby="compose-tab"
          hidden={mode !== "compose"}
        >
          <div className={styles.layout}>
            <section
              className={styles.catalog}
              aria-label="Bản nháp, chờ duyệt và lịch sử"
            >
              <div className={styles.sectionTitle}>
                <div>
                  <h2>Nội dung & phiên bản</h2>
                  <p>Tất cả nội dung trong phạm vi của bạn</p>
                </div>
                <span className={styles.total}>{rows.length}</span>
              </div>
              <div className={styles.catalogFilters}>
                <label className={styles.search}>
                  <Icon name="search" />
                  <input
                    aria-label="Tìm phiên bản nội dung"
                    placeholder="Tìm theo tiêu đề…"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <div className={styles.filterPair}>
                  <select
                    aria-label="Lọc loại nội dung biên soạn"
                    value={kindFilter}
                    onChange={(e) => {
                      setKindFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Mọi loại nội dung</option>
                    <option value="DOCUMENT">Nội quy</option>
                    <option value="ARTICLE">Bài tri thức</option>
                    <option value="INCIDENT_GUIDE">Hướng dẫn sự cố</option>
                  </select>
                  <select
                    aria-label="Lọc trạng thái phiên bản"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Mọi trạng thái</option>
                    {Object.entries(states).map(([code, label]) => (
                      <option value={code} key={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className={styles.versionList}>
                {shown.map((v) => (
                  <button
                    className={styles.version}
                    key={v.version_id}
                    disabled={busy}
                    onClick={() => {
                      choose(v);
                      if (window.matchMedia("(max-width: 900px)").matches)
                        document
                          .getElementById("workspace-editor")
                          ?.scrollIntoView({
                            behavior: "auto",
                            block: "start",
                          });
                    }}
                    aria-pressed={selected?.version_id === v.version_id}
                  >
                    <span className={`${styles.fileIcon} ${styles[v.kind]}`}>
                      <Icon
                        name={
                          v.kind === "ARTICLE"
                            ? "knowledge"
                            : v.kind === "INCIDENT_GUIDE"
                              ? "incident"
                              : "document"
                        }
                      />
                    </span>
                    <span className={styles.versionText}>
                      <strong>{v.title}</strong>
                      <small>
                        {kindLabels[v.kind] || v.kind} <span>·</span> v
                        {v.version_number}
                      </small>
                      <span className={`${styles.badge} ${styles[v.status]}`}>
                        {states[v.status] || v.status}
                      </span>
                    </span>
                    <span className={styles.chevron}>›</span>
                  </button>
                ))}
                {!loading && !shown.length && (
                  <div className={styles.empty}>
                    <Icon name="search" />
                    <b>
                      {rows.length
                        ? "Không tìm thấy nội dung"
                        : "Chưa có nội dung nào"}
                    </b>
                    <p>
                      {rows.length
                        ? "Thử từ khóa hoặc bộ lọc khác."
                        : "Tạo bản nháp đầu tiên để bắt đầu chia sẻ tri thức."}
                    </p>
                    {rows.length > 0 && (
                      <button
                        onClick={() => {
                          setFilter("");
                          setKindFilter("");
                          setSearch("");
                          setPage(1);
                        }}
                      >
                        Xóa bộ lọc
                      </button>
                    )}
                  </div>
                )}
              </div>
              <footer className={styles.pagination}>
                <span>
                  {filtered.length} phiên bản · {currentPage}/{pages}
                </span>
                <div>
                  <button
                    aria-label="Trang phiên bản trước"
                    disabled={currentPage <= 1 || busy}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    ‹
                  </button>
                  <button
                    aria-label="Trang phiên bản sau"
                    disabled={currentPage >= pages || busy}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    ›
                  </button>
                </div>
              </footer>
              <div className={styles.catalogNote}>
                <Icon name="lock" />
                <p>
                  Nội dung đã ban hành được lưu theo phiên bản. Tạo bản mới khi
                  cần cập nhật.
                </p>
              </div>
            </section>
            <div className={styles.editorColumn} id="workspace-editor">
              {user && (
                <section className={styles.createCard} hidden={!!selected}>
                  <div className={styles.editorHeading}>
                    <span className={styles.newIcon}>
                      <Icon name="plus" />
                    </span>
                    <div>
                      <span className={styles.kicker}>
                        BẮT ĐẦU MỘT Ý TƯỞNG MỚI
                      </span>
                      <h2>Tạo tài liệu / bài viết</h2>
                      <p>
                        Lưu bản nháp trước, hoàn thiện và gửi duyệt khi sẵn
                        sàng.
                      </p>
                    </div>
                  </div>
                  <form
                    className={styles.createForm}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const f = new FormData(form);
                      setBusy(true);
                      setError("");
                      setNotice("");
                      try {
                        const result = await api<{ version_id: string }>(
                          "/workspace/contents",
                          {
                            method: "POST",
                            body: JSON.stringify({
                              kind: createKind,
                              title: f.get("title"),
                              body: { text: f.get("text") },
                              visibility: createVisibility,
                            }),
                          },
                          user.csrf_token,
                        );
                        const items = await load();
                        const created = items?.find(
                          (v) => v.version_id === result.version_id,
                        );
                        form.reset();
                        if (created) {
                          choose(created);
                          router.replace(`/workspace?id=${created.id}`, {
                            scroll: false,
                          });
                        }
                        setNotice(
                          "Đã tạo bản nháp. Bạn có thể tiếp tục biên soạn và gửi duyệt.",
                        );
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <fieldset disabled={busy}>
                      <div className={styles.formRow}>
                        <label>
                          Loại nội dung
                          <select
                            name="kind"
                            value={createKind}
                            onChange={(e) => {
                              setCreateKind(e.target.value);
                              if (e.target.value === "ARTICLE")
                                setCreateVisibility("DEPARTMENT");
                            }}
                          >
                            <option value="DOCUMENT">Nội quy</option>
                            <option value="ARTICLE">Bài tri thức</option>
                          </select>
                        </label>
                        <label>
                          Phạm vi
                          <select
                            name="visibility"
                            value={createVisibility}
                            onChange={(e) =>
                              setCreateVisibility(e.target.value)
                            }
                          >
                            <option value="DEPARTMENT">Bộ phận của tôi</option>
                            <option
                              value="COMPANY"
                              disabled={
                                createKind !== "DOCUMENT" ||
                                !hasRole(user, "HR")
                              }
                            >
                              Toàn công ty (quyền ban hành)
                            </option>
                          </select>
                        </label>
                      </div>
                      <label>
                        Tiêu đề
                        <span className={styles.required} aria-hidden="true">
                          *
                        </span>
                        <input
                          name="title"
                          aria-label="Tiêu đề"
                          required
                          maxLength={200}
                          placeholder="Ví dụ: Quy trình kiểm tra chất lượng đầu ca"
                        />
                      </label>
                      <label>
                        Nội dung
                        <span className={styles.required} aria-hidden="true">
                          *
                        </span>
                        <textarea
                          name="text"
                          aria-label="Nội dung"
                          required
                          rows={6}
                          placeholder="Viết nội dung hoặc phác thảo những ý chính của bạn…"
                        />
                      </label>
                    </fieldset>
                    <div className={styles.formFooter}>
                      <span>
                        <Icon name="lock" />
                        Nội dung xuất hiện trong thư viện sau khi được duyệt.
                      </span>
                      <button className={styles.primary} disabled={busy}>
                        <Icon name="plus" />
                        {busy ? "Đang lưu…" : "Tạo bản nháp"}
                      </button>
                    </div>
                  </form>
                  <div className={styles.steps}>
                    <div>
                      <span>1</span>
                      <b>Soạn nội dung</b>
                    </div>
                    <i />
                    <div>
                      <span>2</span>
                      <b>Gửi phê duyệt</b>
                    </div>
                    <i />
                    <div>
                      <span>3</span>
                      <b>Ban hành & chia sẻ</b>
                    </div>
                  </div>
                </section>
              )}
              {selected && user && (
                <section className={styles.editorCard}>
                  <div className={styles.selectedHeading}>
                    <span
                      className={`${styles.badge} ${styles[selected.status]}`}
                    >
                      {states[selected.status]}
                    </span>
                    <h2>
                      {selected.title} · v{selected.version_number}
                    </h2>
                    <p>
                      {states[selected.status]} · Lần sửa {selected.revision}
                    </p>
                  </div>
                  {selected.remark && (
                    <p className="notice">Phản hồi: {selected.remark}</p>
                  )}
                  {selected.kind === "INCIDENT_GUIDE" && (
                    <IncidentGuideSource
                      key={selected.id}
                      contentId={selected.id}
                    />
                  )}
                  {selected.kind === "DOCUMENT" ||
                  selected.kind === "INCIDENT_GUIDE" ? (
                    <DocumentEditor
                      key={`${selected.version_id}-${selected.revision}`}
                      doc={selected}
                      user={user}
                      disabled={busy}
                      onBusy={setBusy}
                      onSubmit={() => void act("submit")}
                      onUpdated={async (versionId) => {
                        await load();
                        const items = await api<Version[]>(
                          "/workspace/contents",
                        );
                        const updated = items.find(
                          (v) => v.version_id === versionId,
                        );
                        if (updated) choose(updated);
                        setNotice(
                          "Đã lưu thay đổi và nhật ký. Lịch sử phiên bản cũ được giữ nguyên.",
                        );
                      }}
                    />
                  ) : (
                    <>
                      <label>
                        Tiêu đề phiên bản
                        <input
                          value={title}
                          maxLength={200}
                          disabled={
                            !selected.can_edit ||
                            selected.status !== "DRAFT" ||
                            busy
                          }
                          onChange={(e) => setTitle(e.target.value)}
                        />
                      </label>
                      <label>
                        Nội dung phiên bản
                        <textarea
                          rows={10}
                          value={text}
                          disabled={
                            !selected.can_edit ||
                            selected.status !== "DRAFT" ||
                            busy
                          }
                          onChange={(e) => setText(e.target.value)}
                        />
                      </label>
                      <label>
                        Công đoạn
                        <select
                          value={process}
                          disabled={
                            !selected.can_edit ||
                            selected.status !== "DRAFT" ||
                            busy
                          }
                          onChange={(e) => {
                            setProcess(e.target.value);
                            setEquipment("");
                          }}
                        >
                          <option value="">Chọn công đoạn</option>
                          {processes.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <fieldset
                        disabled={
                          busy ||
                          !selected.can_edit ||
                          selected.status !== "DRAFT"
                        }
                        style={{ border: 0, padding: 0 }}
                      >
                        <ClassificationFields
                          equipment={equipment}
                          tags={tags}
                          processId={process}
                          onChange={(e, t) => {
                            setEquipment(e);
                            setTags(t);
                          }}
                        />
                      </fieldset>
                      <AttachmentsPanel
                        versionId={selected.version_id}
                        user={user}
                        canUpload={
                          selected.can_edit && selected.status === "DRAFT"
                        }
                      />
                      {selected.can_edit && selected.status === "DRAFT" && (
                        <div className="action-row">
                          <button
                            className="button"
                            disabled={busy}
                            onClick={() => act("save")}
                          >
                            Lưu chỉnh sửa
                          </button>
                          <button
                            className="button"
                            disabled={busy}
                            onClick={() => act("submit")}
                          >
                            Gửi duyệt bản đã lưu
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {selected.can_edit &&
                    ["APPROVED", "CHANGES_REQUESTED", "REJECTED"].includes(
                      selected.status,
                    ) && (
                      <>
                        <p>
                          Bản đã gửi/ban hành giữ nguyên. Phiên bản mới sao chép
                          nội dung; tệp đính kèm cần tải lên riêng cho bản mới.
                        </p>
                        <button
                          className="button"
                          disabled={busy}
                          onClick={() => act("fork")}
                        >
                          Tạo phiên bản mới để chỉnh sửa
                        </button>
                      </>
                    )}
                  {selected.can_review && selected.status === "PENDING" && (
                    <>
                      <label>
                        Lý do / phản hồi
                        <textarea
                          value={remark}
                          onChange={(e) => setRemark(e.target.value)}
                          maxLength={4000}
                        />
                      </label>
                      <div className="action-row">
                        <button
                          className="button"
                          disabled={busy}
                          onClick={() => act("approve")}
                        >
                          Phê duyệt và ban hành
                        </button>
                        <button
                          disabled={busy || !remark.trim()}
                          onClick={() => act("request-changes")}
                        >
                          Yêu cầu chỉnh sửa
                        </button>
                        <button
                          disabled={busy || !remark.trim()}
                          onClick={() => act("reject")}
                        >
                          Từ chối
                        </button>
                      </div>
                    </>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
        <div
          id="reading-panel"
          role="tabpanel"
          aria-labelledby="reading-tab"
          hidden={mode !== "reading"}
          className={styles.readingPanel}
        >
          {user && <ReadingManager user={user} />}
        </div>
        <footer className={styles.pageFooter}>
          <span>Tri Thức JKC · Không gian cộng tác nội bộ</span>
          <Link href="/knowledge">
            Khám phá kho tri thức
            <Icon name="arrow" />
          </Link>
        </footer>
      </main>
    </AppFrame>
  );
}
