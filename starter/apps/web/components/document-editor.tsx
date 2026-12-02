"use client";
import { useEffect, useRef, useState } from "react";
import { api, type User } from "./api";
import { Icon } from "./icon";
import type { AttachmentFile } from "./document-detail-model";
import { ClassificationFields } from "./taxonomy";
import styles from "./document-editor.module.css";

export type DocumentDraft = {
  id: string;
  version_id: string;
  revision: number;
  title: string;
  body: Record<string, unknown>;
  status: string;
  can_edit: boolean;
  kind?: string;
  process_id?: string | null;
  equipment_id?: string | null;
  tag_ids?: string[];
  category_id?: string | null;
  effective_at?: string | null;
  section_order?: string[];
  change_note?: string;
};
type Section = { id: string; title: string; text: string };
export type DocumentCategory = { id: string; name: string; slug: string };

function initialSections(doc: DocumentDraft): Section[] {
  const keys = Object.keys(doc.body);
  const order = doc.section_order?.length
    ? doc.section_order
    : [...keys].sort(
        (a, b) =>
          (Number(a.match(/^\d+/)?.[0]) || 10000) -
          (Number(b.match(/^\d+/)?.[0]) || 10000),
      );
  return [...order, ...keys.filter((k) => !order.includes(k))].map((k) => ({
    id: k,
    title: k === "text" ? "Nội dung" : k,
    text:
      typeof doc.body[k] === "string"
        ? (doc.body[k] as string)
        : JSON.stringify(doc.body[k], null, 2),
  }));
}
function dateValue(value?: string | null) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  return ["year", "month", "day"]
    .map((type) => parts.find((p) => p.type === type)?.value)
    .join("-");
}

export function DocumentEditor({
  doc,
  user,
  disabled,
  onUpdated,
  onSubmit,
  onBusy,
}: {
  doc: DocumentDraft;
  user: User;
  disabled: boolean;
  onUpdated: (versionId: string) => Promise<void>;
  onSubmit: () => void;
  onBusy: (value: boolean) => void;
}) {
  const [equipment, setEquipment] = useState(doc.equipment_id || "");
  const [tags, setTags] = useState<string[]>(doc.tag_ids || []);
  const [sections, setSections] = useState(() => initialSections(doc));
  const [title, setTitle] = useState(doc.title),
    [category, setCategory] = useState(doc.category_id || "");
  const [effective, setEffective] = useState(dateValue(doc.effective_at)),
    [note, setNote] = useState(doc.change_note || "");
  const [categories, setCategories] = useState<DocumentCategory[]>([]),
    [files, setFiles] = useState<AttachmentFile[]>([]);
  const [positions, setPositions] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false),
    [working, setWorking] = useState(false),
    [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const lock = useRef(false);
  const editable = doc.can_edit && doc.status === "DRAFT";
  const blocked = disabled || working || loading;
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<DocumentCategory[]>("/document-categories", {
        signal: controller.signal,
      }),
      api<AttachmentFile[]>(`/content-versions/${doc.version_id}/attachments`, {
        signal: controller.signal,
      }),
    ])
      .then(([lookup, attached]) => {
        if (controller.signal.aborted) return;
        setCategories(lookup);
        setFiles(attached);
        setPositions(
          Object.fromEntries(attached.map((f) => [f.id, f.section_key || ""])),
        );
      })
      .catch((err) => {
        if (!controller.signal.aborted) setProblem((err as Error).message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [doc.version_id]);

  function changeSection(id: string, field: "title" | "text", value: string) {
    setDirty(true);
    setSections((rows) =>
      rows.map((s) => (s.id === id ? { ...s, [field]: value } : s)),
    );
  }
  function move(index: number, delta: number) {
    setDirty(true);
    setSections((rows) => {
      const copy = [...rows];
      [copy[index], copy[index + delta]] = [copy[index + delta], copy[index]];
      return copy;
    });
  }
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setWorking(true);
    onBusy(true);
    setProblem("");
    try {
      await action();
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      lock.current = false;
      setWorking(false);
      onBusy(false);
    }
  }
  const save = () =>
    run(async () => {
      const names = sections.map((s) => s.title.trim());
      if (
        !title.trim() ||
        !names.length ||
        names.some((name) => !name) ||
        new Set(names).size !== names.length
      )
        throw new Error(
          "Nhập tiêu đề và các mục có tên riêng, không trùng nhau.",
        );
      const body = Object.fromEntries(
        sections.map((s, i) => [names[i], s.text]),
      );
      const layout = Object.fromEntries(
        files
          .filter((f) => f.mime_type.startsWith("image/"))
          .map((f) => [
            f.id,
            sections.find((s) => s.id === positions[f.id])?.title.trim() ||
              null,
          ]),
      );
      const result = await api<{ version_id: string }>(
        "/workspace/contents",
        {
          method: "PUT",
          body: JSON.stringify({
            content_id: doc.id,
            version_id: doc.version_id,
            revision: doc.revision,
            title: title.trim(),
            process_id: doc.process_id || null,
            body,
            category_id: category || null,
            equipment_id: equipment || null,
            tag_ids: tags,
            effective_at: effective ? `${effective}T00:00:00+07:00` : null,
            section_order: names,
            change_note: note,
            attachment_sections: layout,
          }),
        },
        user.csrf_token,
      );
      await onUpdated(result.version_id);
    });

  return (
    <section className={styles.editor} aria-label="Biên soạn tài liệu">
      {problem && (
        <p role="alert" className={styles.error}>
          {problem}
        </p>
      )}
      <fieldset className={styles.fields} disabled={blocked || !editable}>
        <label>
          Tiêu đề tài liệu
          <input
            aria-label="Tiêu đề tài liệu"
            maxLength={200}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
          />
        </label>
        {doc.kind !== "INCIDENT_GUIDE" && (
          <>
            <div className={styles.metadata}>
              <label>
                Loại tài liệu
                <select
                  aria-label="Loại tài liệu"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setDirty(true);
                  }}
                >
                  <option value="">Chưa phân loại</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ngày hiệu lực (giờ Việt Nam)
                <input
                  aria-label="Ngày hiệu lực"
                  type="date"
                  value={effective}
                  onChange={(e) => {
                    setEffective(e.target.value);
                    setDirty(true);
                  }}
                />
              </label>
            </div>
            <p className={styles.hint}>
              Để trống ngày hiệu lực để dùng thời điểm ban hành. Tài liệu sắp
              hiệu lực chưa được xác nhận đã đọc.
            </p>
          </>
        )}
        <label>
          Tóm tắt thay đổi
          <textarea
            aria-label="Tóm tắt thay đổi"
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setDirty(true);
            }}
          />
        </label>
        <ClassificationFields
          equipment={equipment}
          tags={tags}
          processId={doc.process_id}
          onChange={(e, t) => {
            setEquipment(e);
            setTags(t);
            setDirty(true);
          }}
        />
        <div className={styles.sectionHeading}>
          <h3>Các mục nội dung</h3>
          <span>{sections.length} / 50 mục</span>
        </div>
        {sections.map((section, index) => (
          <article className={styles.section} key={section.id}>
            <div className={styles.sectionControls}>
              <b>Mục {index + 1}</b>
              <div>
                <button
                  type="button"
                  disabled={blocked || !editable || index === 0}
                  aria-label={`Đưa mục ${index + 1} lên`}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={
                    blocked || !editable || index === sections.length - 1
                  }
                  aria-label={`Đưa mục ${index + 1} xuống`}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  disabled={blocked || !editable || sections.length <= 1}
                  aria-label={`Xóa mục ${index + 1}`}
                  onClick={() => {
                    setSections((rows) =>
                      rows.filter((s) => s.id !== section.id),
                    );
                    setDirty(true);
                  }}
                >
                  ×
                </button>
              </div>
            </div>
            <label>
              Tiêu đề mục {index + 1}
              <input
                aria-label={`Tiêu đề mục ${index + 1}`}
                maxLength={200}
                value={section.title}
                onChange={(e) =>
                  changeSection(section.id, "title", e.target.value)
                }
              />
            </label>
            <label>
              Nội dung mục {index + 1}
              <textarea
                aria-label={`Nội dung mục ${index + 1}`}
                rows={5}
                maxLength={60000}
                value={section.text}
                onChange={(e) =>
                  changeSection(section.id, "text", e.target.value)
                }
              />
            </label>
          </article>
        ))}
        <button
          type="button"
          className={styles.add}
          disabled={blocked || !editable || sections.length >= 50}
          onClick={() => {
            setSections((rows) => [
              ...rows,
              {
                id: crypto.randomUUID(),
                title: `Mục mới ${rows.length + 1}`,
                text: "",
              },
            ]);
            setDirty(true);
          }}
        >
          <Icon name="plus" />
          Thêm mục nội dung
        </button>
      </fieldset>
      <section className={styles.attachments} aria-label="Tệp và ảnh theo mục">
        <h3>Tệp & ảnh theo mục</h3>
        {loading && <p role="status">Đang tải tệp…</p>}
        {!loading && !files.length && (
          <p className={styles.hint}>Chưa có tệp đính kèm.</p>
        )}
        {files.map((file) => (
          <article key={file.id} className={styles.file}>
            <div>
              {file.mime_type.startsWith("image/") ? (
                <PrivateImage file={file} />
              ) : (
                <Icon name="document" />
              )}
              <b>{file.filename}</b>
            </div>
            {file.mime_type.startsWith("image/") && (
              <label>
                Hiển thị ở mục
                <select
                  aria-label={`Mục hiển thị của ${file.filename}`}
                  disabled={blocked || !editable}
                  value={positions[file.id] || ""}
                  onChange={(e) => {
                    setPositions((p) => ({ ...p, [file.id]: e.target.value }));
                    setDirty(true);
                  }}
                >
                  <option value="">Chỉ trong tệp đính kèm</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title || "Chưa đặt tên"}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className={styles.fileActions}>
              <a href={`/api/v1/attachments/${file.id}/download`}>Tải tệp</a>
              {editable && (
                <button
                  type="button"
                  disabled={blocked || dirty}
                  aria-label={`Xóa tệp ${file.filename}`}
                  onClick={() =>
                    void run(async () => {
                      const result = await api<{ version_id: string }>(
                        `/attachments/${file.id}?revision=${doc.revision}`,
                        { method: "DELETE" },
                        user.csrf_token,
                      );
                      await onUpdated(result.version_id);
                    })
                  }
                >
                  Xóa khỏi bản nháp
                </button>
              )}
            </div>
          </article>
        ))}
        {editable && (
          <label className={styles.upload}>
            Tải ảnh / PDF
            <input
              aria-label="Tải tệp tài liệu"
              type="file"
              accept="image/png,image/jpeg,application/pdf"
              disabled={blocked || dirty}
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                void run(async () => {
                  const form = new FormData();
                  form.set("file", file);
                  await api(
                    `/content-versions/${doc.version_id}/attachments`,
                    { method: "POST", body: form },
                    user.csrf_token,
                  );
                  const list = await api<AttachmentFile[]>(
                    `/content-versions/${doc.version_id}/attachments`,
                  );
                  setFiles(list);
                  input.value = "";
                });
              }}
            />
          </label>
        )}
        {editable && (
          <p className={styles.hint}>
            Ảnh PNG/JPEG, PDF tối đa 10 MB; được quét an toàn. Lưu thay đổi nội
            dung trước khi tải hoặc xóa tệp.
          </p>
        )}
      </section>
      {editable && (
        <div className={styles.actions}>
          <button
            type="button"
            className="button"
            disabled={blocked}
            onClick={() => void save()}
          >
            Lưu chỉnh sửa
          </button>
          <button
            type="button"
            className="button"
            disabled={blocked || dirty}
            onClick={onSubmit}
          >
            Gửi duyệt bản đã lưu
          </button>
          {dirty && <small>Có thay đổi chưa lưu</small>}
        </div>
      )}
      <section className={styles.preview} aria-label="Xem trước tài liệu">
        <h3>Xem trước</h3>
        <h2>{title}</h2>
        {sections.map((s, index) => (
          <section key={s.id}>
            <h3>
              {index + 1}. {s.title}
            </h3>
            <p>{s.text}</p>
            {files
              .filter((f) => positions[f.id] === s.id)
              .map((f) => (
                <PrivateImage key={f.id} file={f} />
              ))}
          </section>
        ))}
      </section>
    </section>
  );
}

export function PrivateImage({ file }: { file: AttachmentFile }) {
  const [failed, setFailed] = useState(false);
  if (file.malware_scan_status !== "CLEAN" || failed)
    return <span>Ảnh chưa sẵn sàng.</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- same-origin cookie/RLS-protected image
    <img
      className={styles.image}
      src={`/api/v1/attachments/${file.id}/download`}
      alt={file.filename}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
