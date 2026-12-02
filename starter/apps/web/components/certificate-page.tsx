"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "./api";
type Certificate = {
  id: string;
  learner_name: string;
  course_title: string;
  version_number: number;
  score: number;
  completed_at: string;
  issued_at: string;
};
export function CertificatePage() {
  const { id } = useParams<{ id: string }>(),
    [data, setData] = useState<Certificate | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<Certificate>(`/training/certificates/${id}`, { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [id]);
  return (
    <main className="certificate-page">
      {error ? (
        <p role="alert">{error}</p>
      ) : data ? (
        <>
          <nav>
            <Link href="/learning">← Khóa học của tôi</Link>
            <button className="button" onClick={() => window.print()}>
              In / Lưu PDF
            </button>
          </nav>
          <article>
            <p>TRI THỨC JKC · ĐÀO TẠO NỘI BỘ</p>
            <h1>Chứng nhận hoàn thành</h1>
            <p>Xác nhận học viên</p>
            <h2>{data.learner_name}</h2>
            <p>đã hoàn thành toàn bộ bài học và đạt bài kiểm tra</p>
            <h2>{data.course_title}</h2>
            <p>
              Phiên bản {data.version_number} · Điểm: {data.score}%
            </p>
            <p>
              Hoàn thành:{" "}
              {new Date(data.completed_at).toLocaleString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </p>
            <p>
              Cấp lúc:{" "}
              {new Date(data.issued_at).toLocaleString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </p>
            <small>Mã chứng nhận: {data.id}</small>
            <p>
              Chứng nhận hoàn thành nội bộ, gắn với phiên bản khóa học và kết
              quả được lưu trên hệ thống.
            </p>
          </article>
        </>
      ) : (
        <p role="status">Đang tải chứng nhận…</p>
      )}
    </main>
  );
}
