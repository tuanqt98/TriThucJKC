"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, hasRole, type User } from "./api";
import type { Taxonomy } from "./taxonomy";
import { AppFrame } from "./app-frame";
import { Icon } from "./icon";
import ui from "./authoring.module.css";
import styles from "./taxonomy-manager.module.css";

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
type Kind = "tag" | "equipment";

export function TaxonomyManager() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<Taxonomy>({ tags: [], equipment: [] });
  const [processes, setProcesses] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [mode, setMode] = useState<Kind>("tag");
  const [tagQuery, setTagQuery] = useState("");
  const [equipmentQuery, setEquipmentQuery] = useState("");
  const [processFilter, setProcessFilter] = useState("");
  const [tagPage, setTagPage] = useState(1);
  const [equipmentPage, setEquipmentPage] = useState(1);
  const [recentTag, setRecentTag] = useState("");
  const [recentEquipment, setRecentEquipment] = useState("");
  const admin = hasRole(user, "TECH_ADMIN");
  const locked = loading || busy || !admin || !!loadError;

  useEffect(() => {
    const abort = new AbortController();
    Promise.resolve()
      .then(() => {
        if (abort.signal.aborted) return null;
        setLoading(true);
        setLoadError("");
        setError("");
        return Promise.all([
          api<User>("/auth/me", { signal: abort.signal }),
          api<Taxonomy>("/taxonomy", { signal: abort.signal }),
          api<{ id: string; name: string }[]>("/processes", {
            signal: abort.signal,
          }),
        ]);
      })
      .then((result) => {
        if (!result || abort.signal.aborted) return;
        setUser(result[0]);
        setData(result[1]);
        setProcesses(result[2]);
      })
      .catch((e) => {
        if (abort.signal.aborted) return;
        setLoadError(e.message);
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [router, refresh]);

  async function create(event: FormEvent<HTMLFormElement>, kind: Kind) {
    event.preventDefault();
    if (!user || locked) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ id: string }>(
        `/taxonomy/${kind}`,
        {
          method: "POST",
          body: JSON.stringify(
            kind === "tag"
              ? { label: fields.get("label") }
              : {
                  code: fields.get("code"),
                  name: fields.get("name"),
                  process_id: fields.get("process") || null,
                },
          ),
        },
        user.csrf_token,
      );
      form.reset();
      if (kind === "tag") {
        setRecentTag(result.id);
        setTagQuery("");
        setTagPage(1);
      } else {
        setRecentEquipment(result.id);
        setEquipmentQuery("");
        setProcessFilter("");
        setEquipmentPage(1);
      }
      setNotice("Đã thêm danh mục và ghi nhật ký.");
      try {
        setData(await api<Taxonomy>("/taxonomy"));
      } catch {
        setLoadError(
          "Đã lưu danh mục nhưng chưa tải lại được danh sách. Tải lại danh mục để kiểm tra kết quả.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
    } finally {
      setBusy(false);
    }
  }

  const shared = data.equipment.filter((e) => !e.process_id).length;
  const tags = data.tags
    .filter((t) => fold(t.label).includes(fold(tagQuery)))
    .sort(
      (a, b) =>
        Number(b.id === recentTag) - Number(a.id === recentTag) ||
        a.label.localeCompare(b.label, "vi") ||
        a.id.localeCompare(b.id),
    );
  const equipment = data.equipment
    .filter(
      (e) =>
        fold(`${e.code} ${e.name}`).includes(fold(equipmentQuery)) &&
        (!processFilter ||
          (processFilter === "shared"
            ? !e.process_id
            : processFilter === "assigned"
              ? !!e.process_id
              : e.process_id === processFilter)),
    )
    .sort(
      (a, b) =>
        Number(b.id === recentEquipment) - Number(a.id === recentEquipment) ||
        a.name.localeCompare(b.name, "vi") ||
        a.id.localeCompare(b.id),
    );
  const tagPages = Math.max(1, Math.ceil(tags.length / 6));
  const equipmentPages = Math.max(1, Math.ceil(equipment.length / 8));
  const currentTagPage = Math.min(tagPage, tagPages);
  const currentEquipmentPage = Math.min(equipmentPage, equipmentPages);
  function focusForm() {
    const input = document.getElementById(
      mode === "tag" ? "taxonomy-tag-name" : "taxonomy-equipment-code",
    );
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center", behavior: "auto" });
  }

  return (
    <AppFrame
      user={user}
      path="/admin/taxonomy"
      title="Thẻ & thiết bị"
      onSearch={(e) => {
        e.preventDefault();
        router.push(
          `/knowledge?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q") || ""))}`,
        );
      }}
    >
      <main id="main" className={`${ui.page} ${styles.page}`}>
        <div className={ui.breadcrumb}>
          <Link href="/">Trang chủ</Link>
          <span>/</span>
          <span>Thẻ & thiết bị</span>
        </div>
        <header className={ui.hero}>
          <div className={ui.heroContent}>
            <span className={ui.eyebrow}>
              <span />
              PHÂN LOẠI NHẤT QUÁN · TRA CỨU DỄ DÀNG
            </span>
            <h1>Danh mục thẻ & thiết bị</h1>
            <p>Kết nối nội dung với đúng chủ đề, máy và công đoạn tại xưởng.</p>
            <div className={ui.heroActions}>
              {admin && (
                <button
                  className={ui.primary}
                  disabled={locked}
                  onClick={focusForm}
                >
                  <Icon name="plus" />
                  {mode === "tag" ? "Thêm thẻ mới" : "Thêm thiết bị mới"}
                </button>
              )}
              <Link className={ui.secondary} href="/knowledge">
                <Icon name="knowledge" />
                Đến kho tri thức
                <Icon name="arrow" />
              </Link>
            </div>
          </div>
          <div className={ui.heroArt} aria-hidden="true">
            <div className={ui.artBack} />
            <div className={ui.artPaper}>
              <span>
                <Icon name="tag" />
                DANH MỤC JKC
              </span>
              <i />
              <i />
              <i />
              <div>
                <b>
                  <Icon name="check" />
                </b>
                Phân loại để kết nối
              </div>
            </div>
            <div className={ui.artSeal}>
              <Icon name="equipment" />
            </div>
          </div>
        </header>
        {loading && (
          <p role="status" className={`${ui.message} ${styles.loading}`}>
            Đang tải danh mục…
          </p>
        )}
        {(loadError || error) && (
          <div role="alert" className={`${ui.error} ${styles.feedback}`}>
            {loadError || error}
            {loadError && (
              <button
                disabled={loading || busy}
                className={styles.retry}
                onClick={() => setRefresh((x) => x + 1)}
              >
                Tải lại danh mục
              </button>
            )}
          </div>
        )}
        {notice && (
          <p role="status" className={`${ui.success} ${styles.feedback}`}>
            <Icon name="check" />
            {notice}
          </p>
        )}
        {user && !admin && !loading && !loadError && (
          <section className={styles.denied}>
            <Icon name="lock" />
            <h2>Bạn không có quyền quản trị danh mục.</h2>
            <p>Liên hệ quản trị viên nếu cần bổ sung thẻ hoặc thiết bị.</p>
            <Link href="/knowledge">
              Về kho tri thức
              <Icon name="arrow" />
            </Link>
          </section>
        )}
        {admin && (
          <div hidden={loading || !!loadError}>
            <section
              className={ui.stats}
              aria-label="Tổng quan thẻ và thiết bị"
            >
              {(
                [
                  [
                    "tag",
                    "Thẻ nội dung",
                    data.tags.length,
                    "tag",
                    "DRAFT",
                    "Nhóm chủ đề và kinh nghiệm",
                  ],
                  [
                    "equipment",
                    "Thiết bị / máy",
                    data.equipment.length,
                    "equipment",
                    "APPROVED",
                    "Danh mục máy và thiết bị",
                  ],
                  [
                    "assigned",
                    "Đã gắn công đoạn",
                    data.equipment.length - shared,
                    "building",
                    "PENDING",
                    "Thiết bị theo công đoạn",
                  ],
                  [
                    "shared",
                    "Thiết bị dùng chung",
                    shared,
                    "team",
                    "CHANGES_REQUESTED",
                    "Áp dụng ở nhiều công đoạn",
                  ],
                ] as const
              ).map(([key, label, count, icon, tone, hint]) => (
                <button
                  key={key}
                  className={`${ui.stat} ${ui[tone]}`}
                  disabled={locked}
                  onClick={() => {
                    setMode(key === "tag" ? "tag" : "equipment");
                    if (key !== "tag") {
                      setProcessFilter(key === "equipment" ? "" : key);
                      setEquipmentPage(1);
                    }
                  }}
                >
                  <span className={ui.statIcon}>
                    <Icon name={icon} />
                  </span>
                  <span>
                    <span className={ui.statName}>{label}</span>
                    <strong>{count}</strong>
                    <small>{hint}</small>
                  </span>
                  <Icon name="arrow" />
                </button>
              ))}
            </section>
            <div
              className={ui.tabs}
              role="tablist"
              aria-label="Quản lý danh mục"
            >
              <button
                id="taxonomy-tags-tab"
                role="tab"
                aria-controls="taxonomy-tags-panel"
                aria-selected={mode === "tag"}
                disabled={locked}
                onClick={() => setMode("tag")}
              >
                <Icon name="tag" />
                Thẻ nội dung<span>{data.tags.length}</span>
              </button>
              <button
                id="taxonomy-equipment-tab"
                role="tab"
                aria-controls="taxonomy-equipment-panel"
                aria-selected={mode === "equipment"}
                disabled={locked}
                onClick={() => setMode("equipment")}
              >
                <Icon name="equipment" />
                Thiết bị / máy<span>{data.equipment.length}</span>
              </button>
              <span className={ui.tabsHint}>
                <Icon name="shield" />
                Danh mục dùng trong biên soạn và tra cứu
              </span>
            </div>
            <div
              id="taxonomy-tags-panel"
              role="tabpanel"
              aria-labelledby="taxonomy-tags-tab"
              hidden={mode !== "tag"}
            >
              <div className={styles.layout}>
                <section
                  className={styles.formCard}
                  aria-label="Thêm thẻ nội dung"
                >
                  <div className={styles.formHeading}>
                    <span>
                      <Icon name="tag" />
                    </span>
                    <div>
                      <span className={ui.kicker}>PHÂN NHÓM TRI THỨC</span>
                      <h2>Thêm thẻ nội dung</h2>
                    </div>
                  </div>
                  <p className={styles.description}>
                    Tên ngắn, dễ hiểu giúp đội ngũ gắn thẻ và tìm đúng nội dung.
                  </p>
                  <form onSubmit={(e) => void create(e, "tag")}>
                    <fieldset disabled={locked}>
                      <label>
                        Tên thẻ
                        <input
                          id="taxonomy-tag-name"
                          name="label"
                          required
                          maxLength={60}
                          placeholder="Ví dụ: Kiểm soát chất lượng"
                        />
                      </label>
                      <small>
                        Tối đa 60 ký tự. Dùng tên thống nhất khi phân loại nội
                        dung.
                      </small>
                    </fieldset>
                    <button className={ui.primary} disabled={locked}>
                      <Icon name="plus" />
                      Thêm thẻ
                    </button>
                  </form>
                  <div className={styles.formNote}>
                    <Icon name="knowledge" />
                    <p>
                      Chọn thẻ trong màn biên soạn để gắn chủ đề cho tài liệu và
                      bài tri thức.
                    </p>
                  </div>
                </section>
                <section
                  className={styles.listCard}
                  aria-label="Danh sách thẻ nội dung"
                >
                  <div className={styles.listHeading}>
                    <div>
                      <h2>Danh sách thẻ</h2>
                      <p>Danh mục chủ đề để phân loại nội dung</p>
                    </div>
                    <span className={ui.total}>{data.tags.length}</span>
                  </div>
                  <div className={styles.filters}>
                    <label className={ui.search}>
                      <Icon name="search" />
                      <input
                        aria-label="Tìm thẻ nội dung"
                        placeholder="Tìm tên thẻ, có hoặc không dấu…"
                        value={tagQuery}
                        onChange={(e) => {
                          setTagQuery(e.target.value);
                          setTagPage(1);
                        }}
                      />
                    </label>
                  </div>
                  <ul className={styles.tagGrid}>
                    {tags
                      .slice((currentTagPage - 1) * 6, currentTagPage * 6)
                      .map((t) => (
                        <li
                          key={t.id}
                          className={`${styles.tagCard} ${t.id === recentTag ? styles.recent : ""}`}
                        >
                          <span>
                            <Icon name="tag" />
                          </span>
                          <strong>{t.label}</strong>
                        </li>
                      ))}
                  </ul>
                  {!tags.length && (
                    <div className={ui.empty}>
                      <Icon name="search" />
                      <b>
                        {data.tags.length
                          ? "Không tìm thấy thẻ"
                          : "Chưa có thẻ nội dung"}
                      </b>
                      <p>
                        {data.tags.length
                          ? "Thử tên thẻ hoặc từ khóa khác."
                          : "Thêm thẻ đầu tiên để bắt đầu phân loại tri thức."}
                      </p>
                      {tagQuery && (
                        <button
                          onClick={() => {
                            setTagQuery("");
                            setTagPage(1);
                          }}
                        >
                          Xóa tìm kiếm thẻ
                        </button>
                      )}
                    </div>
                  )}
                  <footer className={ui.pagination}>
                    <span>
                      {tags.length} thẻ · {currentTagPage}/{tagPages}
                    </span>
                    <div>
                      <button
                        aria-label="Trang thẻ trước"
                        disabled={currentTagPage <= 1 || locked}
                        onClick={() => setTagPage(currentTagPage - 1)}
                      >
                        ‹
                      </button>
                      <button
                        aria-label="Trang thẻ sau"
                        disabled={currentTagPage >= tagPages || locked}
                        onClick={() => setTagPage(currentTagPage + 1)}
                      >
                        ›
                      </button>
                    </div>
                  </footer>
                </section>
              </div>
            </div>
            <div
              id="taxonomy-equipment-panel"
              role="tabpanel"
              aria-labelledby="taxonomy-equipment-tab"
              hidden={mode !== "equipment"}
            >
              <div className={styles.layout}>
                <section className={styles.formCard} aria-label="Thêm thiết bị">
                  <div className={styles.formHeading}>
                    <span>
                      <Icon name="equipment" />
                    </span>
                    <div>
                      <span className={ui.kicker}>NHẬN DIỆN ĐÚNG THIẾT BỊ</span>
                      <h2>Thêm thiết bị / máy</h2>
                    </div>
                  </div>
                  <p className={styles.description}>
                    Gắn mã định danh và công đoạn để tra cứu đúng hướng dẫn theo
                    máy.
                  </p>
                  <form onSubmit={(e) => void create(e, "equipment")}>
                    <fieldset
                      disabled={locked}
                      className={styles.equipmentFields}
                    >
                      <label>
                        Mã thiết bị
                        <input
                          id="taxonomy-equipment-code"
                          name="code"
                          required
                          maxLength={50}
                          placeholder="Ví dụ: OFF-01"
                        />
                      </label>
                      <label>
                        Tên thiết bị
                        <input
                          name="name"
                          required
                          maxLength={150}
                          placeholder="Ví dụ: Máy in offset số 1"
                        />
                      </label>
                      <label>
                        Công đoạn thiết bị
                        <select name="process">
                          <option value="">Dùng chung</option>
                          {processes.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </fieldset>
                    <button className={ui.primary} disabled={locked}>
                      <Icon name="plus" />
                      Thêm thiết bị
                    </button>
                  </form>
                  <div className={styles.formNote}>
                    <Icon name="building" />
                    <p>
                      Chọn công đoạn áp dụng hoặc để Dùng chung cho thiết bị
                      dùng ở nhiều công đoạn.
                    </p>
                  </div>
                </section>
                <section
                  className={styles.listCard}
                  aria-label="Danh sách thiết bị"
                >
                  <div className={styles.listHeading}>
                    <div>
                      <h2>Danh sách thiết bị / máy</h2>
                      <p>Mã định danh, tên thiết bị và công đoạn áp dụng</p>
                    </div>
                    <span className={ui.total}>{data.equipment.length}</span>
                  </div>
                  <div className={`${styles.filters} ${styles.deviceFilters}`}>
                    <label className={ui.search}>
                      <Icon name="search" />
                      <input
                        aria-label="Tìm thiết bị quản lý"
                        placeholder="Tìm mã hoặc tên thiết bị…"
                        value={equipmentQuery}
                        onChange={(e) => {
                          setEquipmentQuery(e.target.value);
                          setEquipmentPage(1);
                        }}
                      />
                    </label>
                    <select
                      aria-label="Lọc công đoạn thiết bị"
                      value={processFilter}
                      onChange={(e) => {
                        setProcessFilter(e.target.value);
                        setEquipmentPage(1);
                      }}
                    >
                      <option value="">Tất cả công đoạn</option>
                      <option value="shared">Dùng chung</option>
                      <option value="assigned">Đã gắn công đoạn</option>
                      {processes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {equipment.length > 0 && (
                    <div className={styles.columns} aria-hidden="true">
                      <span>Thiết bị / mã định danh</span>
                      <span>Công đoạn áp dụng</span>
                    </div>
                  )}
                  <ul className={styles.deviceList}>
                    {equipment
                      .slice(
                        (currentEquipmentPage - 1) * 8,
                        currentEquipmentPage * 8,
                      )
                      .map((e) => (
                        <li
                          key={e.id}
                          className={`${styles.deviceRow} ${e.id === recentEquipment ? styles.recent : ""}`}
                        >
                          <span className={styles.deviceIcon}>
                            <Icon name="equipment" />
                          </span>
                          <div>
                            <strong>{e.name}</strong>
                            <code>{e.code}</code>
                          </div>
                          <span
                            className={`${styles.processBadge} ${!e.process_id ? styles.shared : ""}`}
                          >
                            <Icon name={e.process_id ? "building" : "team"} />
                            {e.process_id
                              ? processes.find((p) => p.id === e.process_id)
                                  ?.name || "Công đoạn"
                              : "Dùng chung"}
                          </span>
                        </li>
                      ))}
                  </ul>
                  {!equipment.length && (
                    <div className={ui.empty}>
                      <Icon name="search" />
                      <b>
                        {data.equipment.length
                          ? "Không tìm thấy thiết bị"
                          : "Chưa có thiết bị trong danh mục"}
                      </b>
                      <p>
                        {data.equipment.length
                          ? "Thử mã, tên hoặc công đoạn khác."
                          : "Thêm thiết bị đầu tiên để gắn hướng dẫn theo máy."}
                      </p>
                      {(equipmentQuery || processFilter) && (
                        <button
                          onClick={() => {
                            setEquipmentQuery("");
                            setProcessFilter("");
                            setEquipmentPage(1);
                          }}
                        >
                          Xóa bộ lọc thiết bị
                        </button>
                      )}
                    </div>
                  )}
                  <footer className={ui.pagination}>
                    <span>
                      {equipment.length} thiết bị · {currentEquipmentPage}/
                      {equipmentPages}
                    </span>
                    <div>
                      <button
                        aria-label="Trang thiết bị trước"
                        disabled={currentEquipmentPage <= 1 || locked}
                        onClick={() =>
                          setEquipmentPage(currentEquipmentPage - 1)
                        }
                      >
                        ‹
                      </button>
                      <button
                        aria-label="Trang thiết bị sau"
                        disabled={
                          currentEquipmentPage >= equipmentPages || locked
                        }
                        onClick={() =>
                          setEquipmentPage(currentEquipmentPage + 1)
                        }
                      >
                        ›
                      </button>
                    </div>
                  </footer>
                </section>
              </div>
            </div>
          </div>
        )}
        <footer className={ui.pageFooter}>
          <span>Tri Thức JKC · Phân loại để kết nối tri thức</span>
          <Link href="/workspace">
            Đến không gian biên soạn
            <Icon name="arrow" />
          </Link>
        </footer>
      </main>
    </AppFrame>
  );
}
