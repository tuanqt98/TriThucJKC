"use client";

import { useRouter } from "next/navigation";
import { AppFrame } from "./app-frame";
import styles from "./authoring.module.css";

export function AuthoringLoading() {
  const router = useRouter();
  return (
    <AppFrame
      user={null}
      path="/workspace"
      title="Biên soạn & phê duyệt"
      onSearch={(event) => {
        event.preventDefault();
        const query = String(new FormData(event.currentTarget).get("q") || "");
        router.push(`/knowledge?q=${encodeURIComponent(query)}`);
      }}
    >
      <main id="main" className={styles.page}>
        <p role="status" aria-busy="true">
          Đang tải không gian làm việc…
        </p>
      </main>
    </AppFrame>
  );
}
