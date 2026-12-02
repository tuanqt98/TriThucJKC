"use client";
import { useEffect, useState } from "react";
import { api, type ContentPage } from "./api";
import styles from "./document-history.module.css";

export function DocumentHistory({
  id,
  selected,
  onSelect,
}: {
  id: string;
  selected: string;
  onSelect: (versionId: string) => void;
}) {
  const [data, setData] = useState<ContentPage | null>(null),
    [page, setPage] = useState(1),
    [error, setError] = useState("");
  const [loading, setLoading] = useState(true),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const result = await api<ContentPage>(
          `/documents/${id}/versions?page=${page}&pageSize=10`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setData(result);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) setError((err as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [id, page, refresh]);
  return (
    <div
      className={styles.history}
      aria-label="Các phiên bản đã ban hành"
      aria-busy={loading}
    >
      {error && (
        <p role="alert">
          {error}
          <button onClick={() => setRefresh((v) => v + 1)}>
            Tải lại lịch sử
          </button>
        </p>
      )}
      {loading && <p role="status">Đang tải lịch sử phiên bản…</p>}
      {data?.items.map((v) => (
        <article className={styles.historyItem} key={v.version_id}>
          <div>
            <strong>
              v{v.version_number} · {v.title}
            </strong>
            <span>{v.is_current ? "Bản hiện hành" : "Bản lưu trữ"}</span>
          </div>
          <small>
            Ban hành:{" "}
            {v.approved_at
              ? new Date(v.approved_at).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                })
              : "Chưa xác định"}
          </small>
          <small>
            Hiệu lực:{" "}
            {v.effective_at
              ? new Date(v.effective_at).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                })
              : "Chưa xác định"}
          </small>
          <p>{v.change_note || "Không có ghi chú thay đổi."}</p>
          <button
            type="button"
            disabled={selected === v.version_id}
            onClick={() => onSelect(v.version_id)}
          >
            {selected === v.version_id
              ? `Đang xem v${v.version_number}`
              : `Xem v${v.version_number}`}
          </button>
        </article>
      ))}
      <div className={styles.historyNav}>
        <button
          disabled={loading || page <= 1}
          onClick={() => setPage(page - 1)}
        >
          Trang trước
        </button>
        <span>
          {page} / {Math.max(1, Math.ceil((data?.total || 0) / 10))}
        </span>
        <button
          disabled={loading || !data || page * 10 >= data.total}
          onClick={() => setPage(page + 1)}
        >
          Trang sau
        </button>
      </div>
    </div>
  );
}
