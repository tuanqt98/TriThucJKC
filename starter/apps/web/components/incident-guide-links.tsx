"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, type User } from "./api";

type GuideLink = {
  content_id: string;
  solution_id: string;
  title: string;
  status: string;
  version_number: number;
};
type RecordSource = {
  id: string;
  revision: number;
  can_edit: boolean;
  can_verify: boolean;
  solutions: {
    id: string;
    status: string;
    revision: number;
    proposed_by: string;
  }[];
};
export function IncidentGuideLinks({
  incident,
  user,
}: {
  incident: RecordSource;
  user: User;
}) {
  const router = useRouter();
  const [links, setLinks] = useState<GuideLink[]>([]),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false),
    [refresh, setRefresh] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    const abort = new AbortController();
    api<GuideLink[]>(`/workspace/incidents/${incident.id}/guides`, {
      signal: abort.signal,
    })
      .then((result) => {
        if (!abort.signal.aborted) {
          setLinks(result);
          setError("");
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [incident.id, refresh]);
  return (
    <section aria-label="Hướng dẫn từ giải pháp" className="panel">
      <h3>Sự cố → giải pháp đã xác minh → hướng dẫn được duyệt</h3>
      <p>
        Tổng hợp thành bản nháp để rà soát và gửi trưởng bộ phận duyệt. Bản nháp
        chưa xuất hiện trong thư viện.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}{" "}
          <button onClick={() => setRefresh((n) => n + 1)}>
            Tải lại liên kết
          </button>
        </p>
      )}
      {links.map((link) => (
        <p key={link.content_id}>
          <Link
            href={
              link.status === "APPROVED"
                ? `/incidents/${link.content_id}`
                : `/workspace?id=${link.content_id}`
            }
          >
            {link.title} · v{link.version_number} ·{" "}
            {link.status === "APPROVED"
              ? "Đã duyệt"
              : link.status === "PENDING"
                ? "Chờ duyệt"
                : "Mở bản biên soạn"}
          </Link>
        </p>
      ))}
      {incident.solutions
        .filter(
          (s) =>
            s.status === "VERIFIED" &&
            (incident.can_edit ||
              incident.can_verify ||
              s.proposed_by === user.id) &&
            !links.some((l) => l.solution_id === s.id),
        )
        .map((solution, index) => (
          <button
            key={solution.id}
            className="button"
            disabled={busy}
            aria-label={`Tạo hướng dẫn từ giải pháp ${index + 1}`}
            onClick={async () => {
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              setError("");
              try {
                const result = await api<{ id: string }>(
                  "/workspace/incidents/guides",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      incident_id: incident.id,
                      incident_revision: incident.revision,
                      solution_id: solution.id,
                      solution_revision: solution.revision,
                    }),
                  },
                  user.csrf_token,
                );
                router.push(`/workspace?id=${result.id}`);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            Tạo bản nháp hướng dẫn từ giải pháp {index + 1}
          </button>
        ))}
      {!incident.solutions.some((s) => s.status === "VERIFIED") && (
        <p>Giải pháp cần được xác minh trước khi tạo hướng dẫn.</p>
      )}
    </section>
  );
}

type Source = {
  incident_id: string;
  incident_code: string;
  incident_title: string;
  verified_at: string;
  verified_by: string;
  recurrences: number;
};
export function IncidentGuideSource({ contentId }: { contentId: string }) {
  const [source, setSource] = useState<Source | null>(null),
    [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    api<Source>(`/incident-guides/${contentId}/source`, {
      signal: abort.signal,
    })
      .then((result) => {
        if (!abort.signal.aborted) {
          setSource(result);
          setError("");
        }
      })
      .catch((e) => {
        if (
          !abort.signal.aborted &&
          !(e instanceof ApiError && e.status === 404)
        )
          setError(e.message);
      });
    return () => abort.abort();
  }, [contentId, refresh]);
  return (
    <section aria-label="Nguồn hồ sơ sự cố">
      <h3>Nguồn hồ sơ & xác minh</h3>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button onClick={() => setRefresh((n) => n + 1)}>
            Tải lại nguồn
          </button>
        </p>
      ) : source ? (
        <>
          <p>
            <Link href={`/incidents/manage?id=${source.incident_id}`}>
              {source.incident_title}
            </Link>
          </p>
          <p>
            Giải pháp được {source.verified_by} xác minh lúc{" "}
            {new Date(source.verified_at).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}
            .
          </p>
          <p>
            {source.recurrences} lần tái diễn được ghi nhận trong hồ sơ nguồn.
          </p>
        </>
      ) : (
        <p>Chưa có hồ sơ nguồn được quyền xem.</p>
      )}
    </section>
  );
}
