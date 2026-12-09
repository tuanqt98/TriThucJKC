"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppFrame } from "./app-frame";
import { api, ApiError, type User } from "./api";
import { guideSections } from "./user-guide-content";
import styles from "./user-guide.module.css";

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();

export function UserGuide() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setError("");
      try {
        const me = await api<User>("/auth/me", { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (me.must_change_password) {
          router.replace("/account");
          return;
        }
        setUser(me);
      } catch (e) {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError((e as Error).message);
      }
    }
    void load();
    return () => controller.abort();
  }, [router, retry]);

  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const sections = guideSections.filter((section) => {
    const text = normalize(
      [
        section.title,
        section.audience,
        section.intro,
        ...section.steps,
        ...section.notes,
      ].join(" "),
    );
    return words.every((word) => text.includes(word));
  });

  return (
    <AppFrame
      user={user}
      path="/help"
      title="Hướng dẫn sử dụng"
      onSearch={(event) => {
        event.preventDefault();
        const q = String(new FormData(event.currentTarget).get("q") || "");
        router.push(`/knowledge?q=${encodeURIComponent(q)}`);
      }}
      hideMobileSearch
    >
      <main id="main" className={styles.main}>
        {error ? (
          <div role="alert" className="error">
            <p>{error}</p>
            <button onClick={() => setRetry((value) => value + 1)}>
              Thử lại
            </button>
          </div>
        ) : !user ? (
          <p role="status">Đang tải hướng dẫn sử dụng…</p>
        ) : (
          <>
            <header className={styles.hero}>
              <p className={styles.eyebrow}>TRI THỨC JKC · TÀI LIỆU SỬ DỤNG</p>
              <h1>Hướng dẫn sử dụng</h1>
              <p>
                Tra cứu cách dùng từng phân hệ, từ đọc nội quy đến chia sẻ kinh
                nghiệm và đào tạo. Chọn mục cần xem hoặc tìm theo thao tác.
              </p>
              <p className={styles.version}>
                Đối chiếu chức năng v0.5.0-rc.1 · Cập nhật 04/12/2026
              </p>
            </header>
            <div className={styles.notice}>
              <strong>Lưu ý khi sử dụng</strong>
              <p>
                Hướng dẫn này mô tả thao tác trên phần mềm. Dữ liệu DEMO không
                phải nội quy hoặc hướng dẫn vận hành chính thức. Các chức năng
                quản lý chỉ thực hiện được khi tài khoản có đúng quyền và phạm
                vi.
              </p>
            </div>
            <div className={styles.tools}>
              <label>
                Tìm trong hướng dẫn
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Ví dụ: giao đọc, phiên bản, thi, mật khẩu…"
                />
              </label>
              {query && (
                <button type="button" onClick={() => setQuery("")}>
                  Xóa tìm kiếm
                </button>
              )}
            </div>
            <p role="status" className={styles.count}>
              {sections.length} / {guideSections.length} mục hướng dẫn
            </p>
            <div className={styles.layout}>
              <nav className={styles.toc} aria-label="Mục lục hướng dẫn">
                <h2>Mục lục</h2>
                {sections.map((section) => (
                  <a key={section.id} href={`#${section.id}`}>
                    {section.title}
                  </a>
                ))}
              </nav>
              <div className={styles.articles}>
                {sections.length === 0 && (
                  <div className={styles.section}>
                    <h2>Không tìm thấy mục phù hợp</h2>
                    <p>
                      Thử từ khóa ngắn hơn hoặc xóa tìm kiếm để xem toàn bộ
                      hướng dẫn.
                    </p>
                  </div>
                )}
                {sections.map((section) => (
                  <article
                    id={section.id}
                    key={section.id}
                    className={styles.section}
                  >
                    <p className={styles.audience}>{section.audience}</p>
                    <h2>{section.title}</h2>
                    <p>{section.intro}</p>
                    <ol>
                      {section.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                    <aside
                      className={styles.notes}
                      aria-label={`Lưu ý: ${section.title}`}
                    >
                      <strong>Cần nhớ</strong>
                      {section.notes.map((note) => (
                        <p key={note}>{note}</p>
                      ))}
                    </aside>
                    {section.href && (
                      <Link className={styles.open} href={section.href}>
                        Mở phân hệ liên quan →
                      </Link>
                    )}
                    <a className={styles.back} href="#main">
                      Về đầu hướng dẫn ↑
                    </a>
                  </article>
                ))}
              </div>
            </div>
          </>
        )}
      </main>
    </AppFrame>
  );
}
