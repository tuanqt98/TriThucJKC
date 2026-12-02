"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, type User } from "./api";
import { Icon } from "./icon";
import styles from "./notification-center.module.css";

type Notice = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  href: string;
  created_at: string;
  read_at: string | null;
};
type Feed = { items: Notice[]; total: number; unread_count: number };
const empty: Feed = { items: [], total: 0, unread_count: 0 };

export function useNotifications(user: User | null, open: boolean) {
  const [result, setResult] = useState<{ userId?: string; feed: Feed }>({
    feed: empty,
  });
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((v) => v + 1), []);
  const userId = user?.must_change_password ? undefined : user?.id;
  // Avoid showing a previous account's inbox while the new request is pending.
  const currentFeed = result.userId === userId ? result.feed : empty;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let controller: AbortController | undefined;
    async function load() {
      controller?.abort();
      const requestController = new AbortController();
      controller = requestController;
      if (active) setLoading(true);
      try {
        const data = await api<Feed>(
          `/notifications?page=${page}&pageSize=10&unreadOnly=${unreadOnly}`,
          { signal: requestController.signal },
        );
        if (active && !requestController.signal.aborted) {
          setResult({ userId, feed: data });
          setError("");
          if (page > Math.max(1, Math.ceil(data.total / 10))) setPage(1);
        }
      } catch (err) {
        if (
          active &&
          err instanceof ApiError &&
          [401, 403].includes(err.status)
        )
          setResult({ userId, feed: empty });
        if (active && !(err instanceof Error && err.name === "AbortError"))
          setError("Không tải được thông báo. Vui lòng thử lại.");
      } finally {
        if (active && !requestController.signal.aborted) setLoading(false);
      }
    }
    void load();
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const interval = window.setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [userId, page, unreadOnly, open, refreshKey]);

  return {
    feed: currentFeed,
    page,
    setPage,
    unreadOnly,
    setUnreadOnly: (value: boolean) => {
      setUnreadOnly(value);
      setPage(1);
    },
    loading,
    error,
    refresh,
  };
}

export function NotificationBadge({ count }: { count: number }) {
  return count > 0 ? (
    <span className={styles.badge} aria-label={`${count} thông báo chưa đọc`}>
      {count > 99 ? "99+" : count}
    </span>
  ) : null;
}

export function NotificationPanel({
  user,
  inbox,
  onClose,
  anchor,
}: {
  user: User;
  inbox: ReturnType<typeof useNotifications>;
  onClose: () => void;
  anchor: HTMLButtonElement | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const close = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    close.current?.focus();
    const place = () => {
      if (!anchor || !panel.current) return;
      const rect = anchor.getBoundingClientRect();
      panel.current.style.setProperty(
        "--notice-anchor",
        `${rect.left + rect.width / 2}px`,
      );
      panel.current.style.setProperty(
        "--notice-top",
        `${Math.max(76, rect.bottom + 18)}px`,
      );
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);

  async function mark(id?: string, href?: string) {
    setBusy(true);
    setActionError("");
    try {
      await api(
        `/notifications/${id ? `${id}/read` : "read-all"}`,
        { method: "POST" },
        user.csrf_token,
      );
      inbox.refresh();
      if (
        href &&
        /^\/(documents\/|learning\/|knowledge\/mine$|workspace$|approvals$)/.test(
          href,
        ) &&
        !href.startsWith("//")
      ) {
        router.push(href);
        onClose();
      }
    } catch {
      setActionError("Chưa đánh dấu được thông báo. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      ref={panel}
      id="notification-panel"
      className={styles.panel}
      aria-label="Thông báo hệ thống"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className={styles.header}>
        <div className={styles.headerArt} aria-hidden="true" />
        <svg
          className={styles.ribbon}
          viewBox="0 0 240 55"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 55C115 53 196 35 240 0V55Z" fill="#ef293b" />
          <path d="M94 55C169 53 215 43 240 30V55Z" fill="#1765b4" />
        </svg>
        <svg
          className={styles.headerBell}
          viewBox="0 0 40 44"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M8 29c3-3 3-8 3-13a10 10 0 0 1 20 0c0 5 0 10 3 13H8Zm9 4a4 4 0 0 0 8 0M21 3V1"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="m31 5 3-4m1 10 4-1m-2 9 3 1"
            stroke="#f3263d"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
        <div className={styles.headerCopy}>
          <div className={styles.heading}>
            <h2>Thông báo</h2>
            <span className={styles.unreadCount}>
              {inbox.feed.unread_count} chưa đọc
            </span>
          </div>
          <p>Cập nhật về khóa học, tài liệu và công việc trên Tri Thức JKC.</p>
        </div>
        <button
          className={styles.close}
          ref={close}
          onClick={onClose}
          aria-label="Đóng thông báo"
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className={styles.tools}>
        <label>
          <input
            type="checkbox"
            checked={inbox.unreadOnly}
            onChange={(event) => inbox.setUnreadOnly(event.target.checked)}
          />
          Chỉ chưa đọc
        </label>
        <button
          disabled={busy || !inbox.feed.unread_count}
          onClick={() => void mark()}
        >
          <ReadAllIcon />
          Đọc tất cả
        </button>
      </div>
      {(inbox.error || actionError) && (
        <div role="alert" className={styles.error}>
          <p>{actionError || inbox.error}</p>
          <button onClick={inbox.refresh} disabled={inbox.loading}>
            Tải lại
          </button>
        </div>
      )}
      <div className={styles.list} aria-busy={inbox.loading}>
        {inbox.loading && !inbox.feed.items.length ? (
          <p role="status">Đang tải thông báo…</p>
        ) : !inbox.feed.items.length && !inbox.error ? (
          <p className={styles.empty}>
            {inbox.unreadOnly
              ? "Bạn đã đọc hết thông báo."
              : "Bạn chưa có thông báo."}
          </p>
        ) : null}
        {inbox.feed.items.map((notice) => (
          <article
            key={notice.id}
            className={`${styles.item} ${!notice.read_at ? styles.unread : ""}`}
          >
            <div className={styles.itemIcon} aria-hidden="true">
              <Icon
                name={
                  notice.type.startsWith("LEARNING_") ||
                  notice.type.startsWith("COURSE_")
                    ? "learning"
                    : notice.type.includes("REVIEW") ||
                        notice.type.includes("APPROVED") ||
                        notice.type.includes("CHANGES") ||
                        notice.type.includes("REJECTED")
                      ? "approval"
                      : "document"
                }
              />
            </div>
            <div className={styles.itemContent}>
              <h3>{notice.title}</h3>
              {notice.description && (
                <p className={styles.description}>{notice.description}</p>
              )}
              <time className={styles.timestamp} dateTime={notice.created_at}>
                <Icon name="clock" />
                {new Date(notice.created_at).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                })}
              </time>
              <div className={styles.actions}>
                <span
                  className={`${styles.status} ${notice.read_at ? styles.readStatus : styles.unreadStatus}`}
                >
                  {notice.read_at ? (
                    <Icon name="check" />
                  ) : (
                    <span className={styles.statusDot} />
                  )}
                  {notice.read_at ? "Đã đọc" : "Chưa đọc"}
                </span>
                <span className={styles.separator} aria-hidden="true">
                  |
                </span>
                <button
                  className={styles.open}
                  disabled={busy}
                  onClick={() => void mark(notice.id, notice.href)}
                >
                  <span>Mở công việc</span>
                  <Icon name="arrow" />
                </button>
                {!notice.read_at && (
                  <>
                    <span className={styles.separator} aria-hidden="true">
                      |
                    </span>
                    <button
                      className={styles.mark}
                      disabled={busy}
                      onClick={() => void mark(notice.id)}
                    >
                      <CircleCheck />
                      <span>Đánh dấu đã đọc</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            {!notice.read_at && (
              <span className={styles.unreadDot} aria-hidden="true" />
            )}
          </article>
        ))}
      </div>
      <div className={styles.footer}>
        <button
          disabled={inbox.page === 1 || inbox.loading}
          onClick={() => inbox.setPage(inbox.page - 1)}
        >
          <Chevron direction="left" />
          Trước
        </button>
        <span>
          Trang {inbox.page} / {Math.max(1, Math.ceil(inbox.feed.total / 10))}
        </span>
        <button
          disabled={inbox.page * 10 >= inbox.feed.total || inbox.loading}
          onClick={() => inbox.setPage(inbox.page + 1)}
        >
          Sau
          <Chevron direction="right" />
        </button>
      </div>
    </section>
  );
}

function ReadAllIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1ZM12 5v4m-5 3 3 3 6-6" />
    </svg>
  );
}

function CircleCheck() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={direction === "left" ? "m14 6-6 6 6 6" : "m10 6 6 6-6 6"} />
    </svg>
  );
}
