"use client";

import { useEffect, useState } from "react";
import { api, type Content } from "./api";
import type { ReadingTask } from "./documents-model";
export type LibraryContent = Content & {
  reading_state?: string;
  reading_task?: Record<string, unknown> | null;
};
export type LibraryPage = {
  items: LibraryContent[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  facets: {
    departments: { id: string; name: string }[];
    versions: number[];
    categories: Record<string, number>;
  };
  summary: Record<string, number>;
  required: LibraryContent[];
};
export type Taxonomy = {
  tags: { id: string; label: string }[];
  equipment: {
    id: string;
    code: string;
    name: string;
    process_id: string | null;
  }[];
};
export function taskFor(d: LibraryContent): ReadingTask | null {
  const t = d.reading_task;
  return t?.id
    ? ({
        ...t,
        content_id: d.id,
        title: d.title,
        version_id: d.version_id,
        version_number: d.version_number,
        is_current: true,
      } as ReadingTask)
    : null;
}
function useTaxonomy() {
  const [data, setData] = useState<Taxonomy>({ tags: [], equipment: [] }),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<Taxonomy>("/taxonomy", { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  return { data, error };
}
export function SearchClassFilters({
  equipment,
  tag,
  onChange,
}: {
  equipment: string;
  tag: string;
  onChange: (key: "equipment" | "tag", value: string) => void;
}) {
  const { data, error } = useTaxonomy();
  return (
    <div className="classification-controls" aria-label="Lọc thẻ và thiết bị">
      <label>
        Thiết bị
        <select
          aria-label="Lọc thiết bị"
          value={equipment}
          onChange={(e) => onChange("equipment", e.target.value)}
        >
          <option value="">Tất cả thiết bị</option>
          {data.equipment.map((e) => (
            <option key={e.id} value={e.id}>
              {e.code} · {e.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Thẻ
        <select
          aria-label="Lọc thẻ"
          value={tag}
          onChange={(e) => onChange("tag", e.target.value)}
        >
          <option value="">Tất cả thẻ</option>
          {data.tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
export function ClassificationFields({
  equipment,
  tags,
  processId,
  onChange,
}: {
  equipment: string;
  tags: string[];
  processId?: string | null;
  onChange: (equipment: string, tags: string[]) => void;
}) {
  const { data, error } = useTaxonomy();
  return (
    <section
      aria-label="Phân loại theo thẻ và thiết bị"
      className="classification-controls"
    >
      <label>
        Thiết bị áp dụng
        <select
          aria-label="Thiết bị áp dụng"
          value={equipment}
          onChange={(e) => onChange(e.target.value, tags)}
        >
          <option value="">Chưa gắn thiết bị</option>
          {data.equipment
            .filter(
              (e) => !processId || !e.process_id || e.process_id === processId,
            )
            .map((e) => (
              <option key={e.id} value={e.id}>
                {e.code} · {e.name}
              </option>
            ))}
        </select>
      </label>
      <fieldset style={{ border: 0, padding: 0, minWidth: 0 }}>
        <legend>Thẻ nội dung (tối đa 20)</legend>
        {data.tags.map((t) => (
          <label
            key={t.id}
            style={{ display: "inline-flex", gap: 6, marginRight: 12 }}
          >
            <input
              type="checkbox"
              checked={tags.includes(t.id)}
              onChange={(e) =>
                onChange(
                  equipment,
                  e.target.checked
                    ? [...tags, t.id]
                    : tags.filter((id) => id !== t.id),
                )
              }
            />
            {t.label}
          </label>
        ))}
        {!data.tags.length && (
          <small>
            Danh mục chưa có thẻ. Quản trị kỹ thuật có thể thêm trong Danh mục
            thẻ & thiết bị.
          </small>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
