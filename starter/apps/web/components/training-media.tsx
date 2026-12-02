"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type User } from "./api";
type Asset = {
  id: string;
  lesson_id: string;
  filename: string;
  mime_type: string;
  byte_size: number;
};
export function LessonMedia({
  versionId,
  lessonId,
  identity,
  user,
  disabled = false,
  onUpdated,
  onBusy,
}: {
  versionId: string;
  lessonId: string;
  identity?: { course_id: string; version_id: string; revision: number };
  user?: User;
  disabled?: boolean;
  onUpdated?: () => Promise<void>;
  onBusy?: (busy: boolean) => void;
}) {
  const [assets, setAssets] = useState<Asset[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    api<Asset[]>(`/training/versions/${versionId}/assets`, { signal: c.signal })
      .then((a) => setAssets(a.filter((x) => x.lesson_id === lessonId)))
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [versionId, lessonId]);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      await action();
      await onUpdated?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <section className="lesson-media" aria-label="Tài liệu bài học">
      {error && <p role="alert">{error}</p>}
      {assets.map((a) => (
        <article key={a.id}>
          <b>{a.filename}</b>
          {a.mime_type.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element -- authenticated private asset
            <img
              src={`/api/v1/training/assets/${a.id}/download`}
              alt={a.filename}
              style={{
                maxWidth: "100%",
                maxHeight: 380,
                objectFit: "contain",
                display: "block",
              }}
            />
          ) : a.mime_type.startsWith("video/") ? (
            <video
              controls
              preload="metadata"
              src={`/api/v1/training/assets/${a.id}/download`}
              style={{ width: "100%", maxHeight: 420 }}
            />
          ) : null}
          <a href={`/api/v1/training/assets/${a.id}/download`}>
            Tải {a.filename}
          </a>
          {identity && user && (
            <button
              type="button"
              disabled={disabled || busy}
              aria-label={`Xóa học liệu ${a.filename}`}
              onClick={() =>
                void run(async () => {
                  await api(
                    `/training/assets/${a.id}`,
                    { method: "DELETE", body: JSON.stringify(identity) },
                    user.csrf_token,
                  );
                })
              }
            >
              Xóa khỏi bản nháp
            </button>
          )}
        </article>
      ))}
      {identity && user && (
        <label>
          Ảnh, PDF hoặc video bài học
          <input
            aria-label={`Tải học liệu ${lessonId}`}
            type="file"
            accept="image/png,image/jpeg,application/pdf,video/mp4,video/webm"
            disabled={disabled || busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void run(async () => {
                const form = new FormData();
                form.set("file", file);
                const qs = new URLSearchParams({
                  course_id: identity.course_id,
                  version_id: identity.version_id,
                  revision: String(identity.revision),
                });
                await api(
                  `/training/lessons/${lessonId}/assets?${qs}`,
                  { method: "POST", body: form },
                  user.csrf_token,
                );
              });
            }}
          />
          <small>
            Lưu khóa học trước khi tải/xóa. Ảnh/PDF tối đa 10 MB; MP4/WebM tối
            đa 50 MB, được quét mã độc.
          </small>
        </label>
      )}
      {busy && <p role="status">Đang xử lý và quét tệp…</p>}
    </section>
  );
}
export function CourseCertificate({
  assignmentId,
  user,
}: {
  assignmentId: string;
  user: User;
}) {
  const router = useRouter();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      <button
        className="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const c = await api<{ id: string }>(
              `/my/learning/${assignmentId}/certificate`,
              { method: "POST" },
              user.csrf_token,
            );
            router.push(`/learning/certificates/${c.id}`);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Nhận chứng nhận hoàn thành
      </button>
    </div>
  );
}
