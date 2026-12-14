"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LessonMedia } from "./training-media";
import { YouTubeLesson, youtubeVideoId } from "./youtube-lesson";
import { api, type User } from "./api";
import { useManagement } from "./use-management";
import { AppFrame } from "./app-frame";
import { Icon } from "./icon";
import ui from "./authoring.module.css";
import styles from "./training-manager.module.css";

const courseLabels: Record<string, string> = {
  DRAFT: "Bản nháp",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã ban hành",
  CHANGES_REQUESTED: "Cần chỉnh sửa",
  REJECTED: "Từ chối",
};
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
type Lesson = {
  id?: string;
  duration_minutes?: number;
  title: string;
  body: Record<string, unknown>;
};
type Question = {
  question: string;
  options: { answer_text: string; is_correct: boolean }[];
};
type Course = {
  id: string;
  title: string;
  version_id: string;
  version_number: number;
  revision: number;
  status: string;
  pass_score: number | null;
  max_attempts: number;
  lessons: Lesson[];
  questions: Question[];
  can_edit: boolean;
  can_review: boolean;
};
type Person = {
  id: string;
  full_name: string;
  department_id: string;
  department_name: string;
};
type Progress = {
  id: string;
  title: string;
  full_name: string;
  version_number: number;
  status: string;
  due_at: string | null;
};
export const trainingLabels: Record<string, string> = {
  SCHEDULED: "Chưa đến lịch",
  NOT_STARTED: "Chưa học",
  IN_PROGRESS: "Đang học",
  COMPLETED: "Hoàn thành",
  FAILED: "Không đạt",
  OVERDUE: "Quá hạn",
};
const blankQuestion = (): Question => ({
  question: "",
  options: [
    { answer_text: "", is_correct: true },
    { answer_text: "", is_correct: false },
  ],
});
type Mutate = (
  path: string,
  body: unknown,
  method?: string,
) => Promise<Record<string, unknown> | null>;
function CourseEditor({
  v,
  people,
  busy: parentBusy,
  mutate,
  select,
  user,
  reload,
  assignmentLoading,
  assignmentError,
}: {
  assignmentLoading: boolean;
  assignmentError: string;
  user: User;
  reload: () => Promise<void>;
  v: Course;
  people: Person[];
  busy: boolean;
  mutate: Mutate;
  select: (id: string) => void;
}) {
  const [editorView, setEditorView] = useState<"content" | "assign">("content");
  const [mediaBusy, setMediaBusy] = useState(false);
  const busy = parentBusy || mediaBusy;
  const [dirty, setDirty] = useState(false);
  const [lessons, setLessonState] = useState<Lesson[]>(
    v.lessons.length ? v.lessons : [{ title: "", body: { text: "" } }],
  );
  const [questions, setQuestionState] = useState<Question[]>(
    v.questions.length ? v.questions : [blankQuestion()],
  );
  const identity = {
    course_id: v.id,
    version_id: v.version_id,
    revision: v.revision,
  };
  const setLessons = (next: React.SetStateAction<Lesson[]>) => {
    setDirty(true);
    setLessonState(next);
  };
  const setQuestions = (next: React.SetStateAction<Question[]>) => {
    setDirty(true);
    setQuestionState(next);
  };
  const editable = v.can_edit && v.status === "DRAFT";
  const departments = [
    ...new Map(
      people.map((p) => [p.department_id, p.department_name]),
    ).entries(),
  ];
  async function act(action: string) {
    const r = await mutate(`/workspace/courses/${action}`, identity);
    if (r?.version_id) select(String(r.version_id));
  }
  return (
    <section className={styles.courseCard} aria-label="Biên soạn khóa học">
      <div className={ui.selectedHeading}>
        <span className={ui.kicker}>
          KHÓA HỌC · PHIÊN BẢN {v.version_number}
        </span>
        <h2>
          {v.title} · v{v.version_number}
        </h2>
        <div className={styles.courseMeta}>
          <span className={ui.badge + " " + ui[v.status]}>
            {courseLabels[v.status] || v.status}
          </span>
          <span>{v.lessons.length} bài học đã lưu</span>
          <span>Lần sửa {v.revision}</span>
        </div>
      </div>
      <div
        className={ui.tabs + " " + styles.editorTabs}
        role="tablist"
        aria-label="Công việc của khóa học"
      >
        <button
          id="course-content-tab"
          role="tab"
          aria-controls="course-content-panel"
          aria-selected={editorView === "content"}
          disabled={busy}
          onClick={() => setEditorView("content")}
        >
          <Icon name="document" />
          Nội dung & học liệu
        </button>
        <button
          id="course-assign-tab"
          role="tab"
          aria-controls="course-assign-panel"
          aria-selected={editorView === "assign"}
          disabled={busy || v.status !== "APPROVED"}
          onClick={() => setEditorView("assign")}
        >
          <Icon name="team" />
          Giao khóa học
        </button>
      </div>
      <div
        id="course-content-panel"
        role="tabpanel"
        aria-labelledby="course-content-tab"
        hidden={editorView !== "content"}
        className={styles.courseContent}
      >
        <form
          onChange={() => setDirty(true)}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await mutate(
              "/workspace/courses",
              {
                ...identity,
                pass_score: Number(f.get("pass_score")),
                max_attempts: Number(f.get("max_attempts")),
                lessons: lessons.map((l) => ({
                  id: l.id,
                  title: l.title,
                  body: l.body,
                  duration_minutes: l.duration_minutes || 0,
                })),
                questions,
              },
              "PUT",
            );
          }}
        >
          <fieldset
            className={styles.courseFields}
            disabled={!editable || busy}
          >
            <legend>Nội dung khóa học và bài kiểm tra</legend>
            <div className={styles.settings}>
              <label>
                Điểm đạt (%)
                <input
                  name="pass_score"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={v.pass_score ?? ""}
                  required
                />
              </label>
              <label>
                Số lượt làm tối đa
                <input
                  name="max_attempts"
                  type="number"
                  min={1}
                  max={10}
                  defaultValue={v.max_attempts}
                  required
                />
              </label>
            </div>
            <h3 className={styles.blockHeading}>
              <Icon name="learning" />
              Nội dung bài học
            </h3>
            {lessons.map((l, k) => (
              <div className={styles.lessonCard} key={k}>
                <div className={styles.cardCaption}>
                  <span>BÀI HỌC {k + 1}</span>
                  <Icon name="learning" />
                </div>
                <label>
                  Tên bài học {k + 1}
                  <input
                    required
                    maxLength={200}
                    value={l.title}
                    onChange={(e) =>
                      setLessons(
                        lessons.map((x, n) =>
                          n === k ? { ...x, title: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Nội dung bài {k + 1}
                  <textarea
                    required={!youtubeVideoId(l.body.youtube_url)}
                    rows={4}
                    value={String(l.body.text || "")}
                    onChange={(e) =>
                      setLessons(
                        lessons.map((x, n) =>
                          n === k
                            ? {
                                ...x,
                                body: { ...x.body, text: e.target.value },
                              }
                            : x,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Link YouTube bài {k + 1}
                  <input
                    type="url"
                    aria-describedby={`youtube-help-${k}`}
                    maxLength={2048}
                    placeholder="https://www.youtube.com/watch?v=…"
                    value={
                      typeof l.body.youtube_url === "string"
                        ? l.body.youtube_url
                        : ""
                    }
                    onChange={(e) => {
                      const url = e.currentTarget.value;
                      e.currentTarget.setCustomValidity(
                        url && !youtubeVideoId(url)
                          ? "Nhập đường dẫn HTTPS của một video YouTube."
                          : "",
                      );
                      setLessons((rows) =>
                        rows.map((lesson, index) =>
                          index === k
                            ? {
                                ...lesson,
                                body: { ...lesson.body, youtube_url: url },
                              }
                            : lesson,
                        ),
                      );
                    }}
                  />
                </label>
                <small id={`youtube-help-${k}`}>
                  Video cần bật tính năng cho phép nhúng trên YouTube.
                </small>
                <label>
                  Thời lượng bài {k + 1} (phút)
                  <input
                    aria-label={`Thời lượng bài ${k + 1}`}
                    type="number"
                    min={0}
                    max={1440}
                    value={l.duration_minutes || 0}
                    onChange={(e) =>
                      setLessons((rows) =>
                        rows.map((x, n) =>
                          n === k
                            ? { ...x, duration_minutes: Number(e.target.value) }
                            : x,
                        ),
                      )
                    }
                  />
                </label>
                {lessons.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setLessons(lessons.filter((_, n) => n !== k))
                    }
                  >
                    Xóa bài {k + 1}
                  </button>
                )}
              </div>
            ))}
            {editable && (
              <button
                type="button"
                onClick={() =>
                  setLessons([...lessons, { title: "", body: { text: "" } }])
                }
              >
                Thêm bài học
              </button>
            )}
            {(editable || v.status === "PENDING") && (
              <h3 className={styles.blockHeading}>
                <Icon name="approval" />
                Kiểm tra kiến thức
              </h3>
            )}
            {(editable || v.status === "PENDING") &&
              questions.map((q, k) => (
                <div className={styles.questionCard} key={k}>
                  <div className={styles.cardCaption}>
                    <span>CÂU HỎI {k + 1}</span>
                    <Icon name="approval" />
                  </div>
                  <label>
                    Câu hỏi {k + 1}
                    <textarea
                      required
                      value={q.question}
                      onChange={(e) =>
                        setQuestions(
                          questions.map((x, n) =>
                            n === k ? { ...x, question: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </label>
                  {q.options.map((o, j) => (
                    <label key={j}>
                      Đáp án {k + 1}.{j + 1}
                      <input
                        required
                        maxLength={2000}
                        value={o.answer_text}
                        onChange={(e) =>
                          setQuestions(
                            questions.map((x, n) =>
                              n === k
                                ? {
                                    ...x,
                                    options: x.options.map((a, b) =>
                                      b === j
                                        ? { ...a, answer_text: e.target.value }
                                        : a,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                  <label>
                    Đáp án đúng của câu {k + 1}
                    <select
                      value={q.options.findIndex((o) => o.is_correct)}
                      onChange={(e) =>
                        setQuestions(
                          questions.map((x, n) =>
                            n === k
                              ? {
                                  ...x,
                                  options: x.options.map((o, j) => ({
                                    ...o,
                                    is_correct: j === Number(e.target.value),
                                  })),
                                }
                              : x,
                          ),
                        )
                      }
                    >
                      {q.options.map((_, j) => (
                        <option value={j} key={j}>
                          Đáp án {j + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  {questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuestions(questions.filter((_, n) => n !== k))
                      }
                    >
                      Xóa câu {k + 1}
                    </button>
                  )}
                </div>
              ))}
            {editable && (
              <>
                <button
                  type="button"
                  onClick={() => setQuestions([...questions, blankQuestion()])}
                >
                  Thêm câu hỏi
                </button>
                <button className="button" disabled={busy}>
                  Lưu khóa học
                </button>
              </>
            )}
          </fieldset>
        </form>
        <section className={styles.mediaCard} aria-label="Học liệu đã lưu">
          <h3>Ảnh, PDF và video theo bài học</h3>
          {!v.lessons.length && (
            <p>Lưu bài học để thêm ảnh, PDF hoặc video minh họa.</p>
          )}
          {dirty && (
            <p>
              Lưu khóa học để áp dụng nội dung trước khi tải hoặc xóa học liệu.
            </p>
          )}
          {v.lessons.map((lesson, index) => {
            const video = youtubeVideoId(lesson.body.youtube_url);
            return (
              lesson.id && (
                <div key={lesson.id}>
                  <h4>
                    {index + 1}. {lesson.title} · {lesson.duration_minutes || 0}{" "}
                    phút
                  </h4>
                  {video && <YouTubeLesson id={video} title={lesson.title} />}
                  <LessonMedia
                    versionId={v.version_id}
                    lessonId={lesson.id}
                    identity={editable ? identity : undefined}
                    user={user}
                    disabled={busy || dirty}
                    onUpdated={reload}
                    onBusy={setMediaBusy}
                  />
                </div>
              )
            );
          })}
        </section>
        <div className={styles.workflowActions}>
          {v.can_edit && v.status === "DRAFT" && (
            <button
              className="button"
              disabled={busy}
              onClick={() => act("submit")}
            >
              Gửi duyệt khóa đã lưu
            </button>
          )}
          {v.can_edit && v.status === "APPROVED" && (
            <button
              className="button"
              disabled={busy}
              onClick={() => act("fork")}
            >
              Tạo phiên bản khóa mới
            </button>
          )}
          {v.can_review && v.status === "PENDING" && (
            <button
              className="button"
              disabled={busy}
              onClick={() => act("approve")}
            >
              Phê duyệt khóa học
            </button>
          )}
        </div>
      </div>
      <div
        id="course-assign-panel"
        role="tabpanel"
        aria-labelledby="course-assign-tab"
        hidden={editorView !== "assign"}
        className={styles.assignment}
      >
        <div className={styles.assignmentIntro}>
          <span>
            <Icon name="team" />
          </span>
          <div>
            <h3>Giao khóa học đã ban hành</h3>
            <p>
              Chọn người học hoặc bộ phận, đặt lịch mở học và hạn hoàn thành.
            </p>
          </div>
        </div>
        {assignmentLoading && <p role="status">Đang tải người học…</p>}
        {!assignmentLoading && assignmentError && (
          <p>
            Chưa tải được người học. Dùng nút tải lại tiến độ và người học để
            thử kết nối.
          </p>
        )}
        {!assignmentLoading && !assignmentError && !people.length && (
          <p>Chưa có người học hoặc bộ phận trong phạm vi được giao.</p>
        )}
        {v.status === "APPROVED" && !assignmentLoading && people.length > 0 && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const target = String(f.get("target"));
              await mutate("/workspace/courses/assign", {
                ...identity,
                ...(target.startsWith("dept:")
                  ? { department_id: target.slice(5) }
                  : { user_id: target }),
                starts_at: f.get("starts")
                  ? new Date(String(f.get("starts"))).toISOString()
                  : null,
                due_at: f.get("due")
                  ? new Date(String(f.get("due"))).toISOString()
                  : null,
              });
            }}
          >
            <h3>Giao khóa học</h3>
            <label>
              Người học hoặc bộ phận
              <select
                name="target"
                aria-label="Người học hoặc bộ phận"
                required
              >
                <option value="">Chọn người nhận</option>
                <optgroup label="Bộ phận">
                  {departments.map(([id, name]) => (
                    <option value={`dept:${id}`} key={id}>
                      {name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Nhân viên">
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} · {p.department_name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label>
              Mở học từ
              <input
                aria-label="Mở học từ"
                name="starts"
                type="datetime-local"
              />
            </label>
            <label>
              Hạn hoàn thành
              <input name="due" type="datetime-local" />
            </label>
            <button className="button" disabled={busy}>
              Giao khóa đã ban hành
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

export function TrainingManager() {
  const router = useRouter();
  const m = useManagement<Course>("/workspace/courses");
  const [selected, setSelected] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [error, setError] = useState("");
  const [auxLoading, setAuxLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [mode, setMode] = useState<"compose" | "progress">("compose");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [coursePage, setCoursePage] = useState(1);
  const [filter, setFilter] = useState("");
  const [progressQuery, setProgressQuery] = useState("");
  const [progressPage, setProgressPage] = useState(1);
  useEffect(() => {
    if (m.loading || !m.user) return;
    const abort = new AbortController();
    Promise.resolve()
      .then(() => {
        if (abort.signal.aborted) return null;
        setAuxLoading(true);
        setError("");
        return Promise.all([
          api<Person[]>("/workspace/people", { signal: abort.signal }),
          api<Progress[]>("/workspace/courses/progress", {
            signal: abort.signal,
          }),
        ]);
      })
      .then((result) => {
        if (abort.signal.aborted || !result) return;
        setPeople(result[0]);
        setProgress(result[1]);
      })
      .catch((e) => {
        if (abort.signal.aborted) return;
        setPeople([]);
        setProgress([]);
        setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setAuxLoading(false);
      });
    return () => abort.abort();
  }, [m.rows, m.loading, m.user, refresh]);
  const v = m.rows.find((c) => c.version_id === selected);
  const courses = m.rows.filter(
    (c) =>
      (!statusFilter || c.status === statusFilter) &&
      fold(c.title).includes(fold(query)),
  );
  const coursePages = Math.max(1, Math.ceil(courses.length / 6));
  const currentCoursePage = Math.min(coursePage, coursePages);
  const results = progress.filter(
    (p) =>
      (!filter || p.status === filter) &&
      fold(`${p.full_name} ${p.title}`).includes(fold(progressQuery)),
  );
  const progressPages = Math.max(1, Math.ceil(results.length / 10));
  const currentProgressPage = Math.min(progressPage, progressPages);
  function select(id: string) {
    setSelected(id);
    if (window.matchMedia("(max-width: 900px)").matches)
      document
        .getElementById("training-editor")
        ?.scrollIntoView({ block: "start", behavior: "auto" });
  }
  return (
    <AppFrame
      user={m.user}
      path="/learning/manage"
      title="Quản lý đào tạo"
      onSearch={(e) => {
        e.preventDefault();
        router.push(
          `/learning?q=${encodeURIComponent(String(new FormData(e.currentTarget).get("q") || ""))}`,
        );
      }}
    >
      <main id="main" className={`${ui.page} ${styles.page}`}>
        <div className={ui.breadcrumb}>
          <Link href="/">Trang chủ</Link>
          <span>/</span>
          <span>Quản lý đào tạo</span>
        </div>
        <header className={ui.hero}>
          <div className={ui.heroContent}>
            <span className={ui.eyebrow}>
              <span />
              HỌC ĐÚNG · LÀM TỐT · CÙNG PHÁT TRIỂN
            </span>
            <h1>Biên soạn và giao đào tạo</h1>
            <p>
              Từ bài học thực tế đến kỹ năng vững vàng cho đội ngũ tại xưởng.
            </p>
            <div className={ui.heroActions}>
              <button
                className={ui.primary}
                disabled={m.busy}
                onClick={() => {
                  setSelected("");
                  setMode("compose");
                }}
              >
                <Icon name="plus" />
                Tạo khóa học mới
              </button>
              <Link className={ui.secondary} href="/learning">
                <Icon name="learning" />
                Khóa học của tôi
                <Icon name="arrow" />
              </Link>
            </div>
          </div>
          <div className={ui.heroArt} aria-hidden="true">
            <div className={ui.artBack} />
            <div className={ui.artPaper}>
              <span>
                <Icon name="learning" />
                ĐÀO TẠO JKC
              </span>
              <i />
              <i />
              <i />
              <div>
                <b>
                  <Icon name="check" />
                </b>
                Học để cùng tiến bộ
              </div>
            </div>
            <div className={ui.artSeal}>
              <Icon name="learning" />
            </div>
          </div>
        </header>
        <section className={ui.stats} aria-label="Tổng quan quản lý đào tạo">
          {(
            [
              ["DRAFT", "Phiên bản nháp", "document", "DRAFT"],
              ["PENDING", "Chờ phê duyệt", "clock", "PENDING"],
              ["APPROVED", "Phiên bản đã ban hành", "shield", "APPROVED"],
              ["OVERDUE", "Lượt giao quá hạn", "incident", "CHANGES_REQUESTED"],
            ] as const
          ).map(([key, label, icon, tone]) => (
            <button
              key={key}
              className={`${ui.stat} ${ui[tone]}`}
              disabled={
                m.busy || (key === "OVERDUE" && (auxLoading || !!error))
              }
              onClick={() => {
                if (key === "OVERDUE") {
                  setMode("progress");
                  setFilter("OVERDUE");
                  setProgressPage(1);
                } else {
                  setMode("compose");
                  setStatusFilter(key);
                  setCoursePage(1);
                }
              }}
            >
              <span className={ui.statIcon}>
                <Icon name={icon} />
              </span>
              <span>
                <span className={ui.statName}>{label}</span>
                <strong>
                  {key === "OVERDUE"
                    ? auxLoading || error
                      ? "—"
                      : progress.filter((p) => p.status === "OVERDUE").length
                    : m.rows.filter((c) => c.status === key).length}
                </strong>
                <small>
                  {key === "OVERDUE"
                    ? "Theo tiến độ được quyền xem"
                    : "Trong phạm vi được quản lý"}
                </small>
              </span>
              <Icon name="arrow" />
            </button>
          ))}
        </section>
        <div
          className={ui.tabs}
          role="tablist"
          aria-label="Công việc quản lý đào tạo"
        >
          <button
            id="training-compose-tab"
            role="tab"
            aria-controls="training-compose-panel"
            aria-selected={mode === "compose"}
            onClick={() => setMode("compose")}
          >
            <Icon name="document" />
            Biên soạn & phiên bản<span>{m.rows.length}</span>
          </button>
          <button
            id="training-progress-tab"
            role="tab"
            aria-controls="training-progress-panel"
            aria-selected={mode === "progress"}
            onClick={() => setMode("progress")}
          >
            <Icon name="team" />
            Tiến độ đào tạo
            <span>{auxLoading || error ? "—" : progress.length}</span>
          </button>
          <span className={ui.tabsHint}>
            <Icon name="shield" />
            Phê duyệt đúng phạm vi
          </span>
        </div>
        {m.loading && (
          <p role="status" className={ui.message}>
            Đang tải khóa học…
          </p>
        )}
        {(m.error || error) && (
          <div role="alert" className={ui.error}>
            {m.error || error}
            {error && (
              <button
                className={styles.retry}
                onClick={() => setRefresh((x) => x + 1)}
              >
                Tải lại tiến độ và người học
              </button>
            )}
          </div>
        )}
        {m.notice && (
          <p role="status" className={ui.success}>
            <Icon name="check" />
            {m.notice}
          </p>
        )}
        <div
          id="training-compose-panel"
          role="tabpanel"
          aria-labelledby="training-compose-tab"
          hidden={mode !== "compose"}
        >
          <div className={ui.layout}>
            <section
              className={ui.catalog}
              aria-label="Khóa thuộc quyền biên soạn / quản lý"
            >
              <div className={ui.sectionTitle}>
                <div>
                  <h2>Khóa học & phiên bản</h2>
                  <p>Khóa thuộc quyền biên soạn / quản lý</p>
                </div>
                <span className={ui.total}>{m.rows.length}</span>
              </div>
              <div className={ui.catalogFilters}>
                <label className={ui.search}>
                  <Icon name="search" />
                  <input
                    aria-label="Tìm khóa quản lý"
                    placeholder="Tìm tên khóa học…"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setCoursePage(1);
                    }}
                  />
                </label>
                <select
                  aria-label="Lọc trạng thái khóa quản lý"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCoursePage(1);
                  }}
                >
                  <option value="">Mọi trạng thái</option>
                  {Object.entries(courseLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={ui.versionList}>
                {courses
                  .slice((currentCoursePage - 1) * 6, currentCoursePage * 6)
                  .map((c) => (
                    <button
                      key={c.version_id}
                      className={ui.version}
                      aria-pressed={selected === c.version_id}
                      disabled={m.busy}
                      onClick={() => select(c.version_id)}
                    >
                      <span className={ui.fileIcon}>
                        <Icon name="learning" />
                      </span>
                      <span className={ui.versionText}>
                        <strong>
                          {c.title} · v{c.version_number}
                        </strong>
                        <small>
                          {c.lessons.length} bài học ·{" "}
                          {c.lessons.reduce(
                            (sum, l) => sum + (l.duration_minutes || 0),
                            0,
                          )}{" "}
                          phút đã đặt
                        </small>
                        <span className={`${ui.badge} ${ui[c.status]}`}>
                          {courseLabels[c.status] || c.status}
                        </span>
                      </span>
                      <span className={ui.chevron}>›</span>
                    </button>
                  ))}
              </div>
              {!courses.length && !m.loading && (
                <div className={ui.empty}>
                  <Icon name="search" />
                  <b>
                    {m.rows.length
                      ? "Không tìm thấy khóa học"
                      : "Chưa có khóa được quyền quản lý."}
                  </b>
                  <p>
                    {m.rows.length
                      ? "Thử từ khóa hoặc trạng thái khác."
                      : "Tạo bản nháp đầu tiên để bắt đầu biên soạn."}
                  </p>
                  {m.rows.length > 0 && (
                    <button
                      onClick={() => {
                        setQuery("");
                        setStatusFilter("");
                        setCoursePage(1);
                      }}
                    >
                      Xóa bộ lọc khóa học
                    </button>
                  )}
                </div>
              )}
              <footer className={ui.pagination}>
                <span>
                  {courses.length} phiên bản · {currentCoursePage}/{coursePages}
                </span>
                <div>
                  <button
                    aria-label="Trang khóa quản lý trước"
                    disabled={currentCoursePage <= 1 || m.busy}
                    onClick={() => setCoursePage(currentCoursePage - 1)}
                  >
                    ‹
                  </button>
                  <button
                    aria-label="Trang khóa quản lý sau"
                    disabled={currentCoursePage >= coursePages || m.busy}
                    onClick={() => setCoursePage(currentCoursePage + 1)}
                  >
                    ›
                  </button>
                </div>
              </footer>
              <div className={ui.catalogNote}>
                <Icon name="lock" />
                <p>
                  Chỉ giao khóa đã ban hành. Bài học, kết quả thi và chứng nhận
                  được lưu theo phiên bản.
                </p>
              </div>
            </section>
            <div
              className={`${ui.editorColumn} ${styles.editor}`}
              id="training-editor"
            >
              <section
                className={`${ui.createCard} ${styles.card}`}
                hidden={!!v}
              >
                <div className={ui.editorHeading}>
                  <span className={ui.newIcon}>
                    <Icon name="learning" />
                  </span>
                  <div>
                    <span className={ui.kicker}>
                      XÂY DỰNG MỘT HÀNH TRÌNH HỌC TẬP
                    </span>
                    <h2>Tạo khóa học</h2>
                    <p>
                      Bắt đầu bằng tên khóa học, sau đó thêm bài học, học liệu
                      và câu hỏi kiểm tra.
                    </p>
                  </div>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const f = new FormData(form);
                    const r = await m.mutate("/workspace/courses", {
                      title: f.get("title"),
                    });
                    if (r?.version_id) {
                      form.reset();
                      select(String(r.version_id));
                    }
                  }}
                >
                  <label>
                    Tên khóa học
                    <input
                      name="title"
                      required
                      maxLength={200}
                      disabled={m.busy}
                      placeholder="Ví dụ: Kiểm tra chất lượng đầu ca"
                    />
                  </label>
                  <div className={ui.formFooter}>
                    <span>
                      <Icon name="shield" />
                      Lưu nháp và hoàn thiện trước khi gửi người có thẩm quyền
                      duyệt.
                    </span>
                    <button className={ui.primary} disabled={m.busy}>
                      <Icon name="plus" />
                      Tạo khóa nháp
                    </button>
                  </div>
                </form>
                <div className={styles.createGuide}>
                  <div>
                    <Icon name="document" />
                    <b>Nội dung bài học</b>
                    <p>Hướng dẫn, thao tác và thời lượng</p>
                  </div>
                  <div>
                    <Icon name="knowledge" />
                    <b>Học liệu minh họa</b>
                    <p>Ảnh, PDF và video theo từng bài</p>
                  </div>
                  <div>
                    <Icon name="approval" />
                    <b>Kiểm tra kiến thức</b>
                    <p>Câu hỏi, điểm đạt và lượt thi</p>
                  </div>
                </div>
                <div className={ui.steps}>
                  <div>
                    <span>1</span>
                    <b>Biên soạn</b>
                  </div>
                  <i />
                  <div>
                    <span>2</span>
                    <b>Phê duyệt</b>
                  </div>
                  <i />
                  <div>
                    <span>3</span>
                    <b>Giao & theo dõi</b>
                  </div>
                </div>
              </section>
              {v && (
                <CourseEditor
                  key={v.version_id + ":" + v.revision}
                  user={m.user!}
                  reload={m.reload}
                  v={v}
                  people={people}
                  assignmentLoading={auxLoading}
                  assignmentError={error}
                  busy={m.busy}
                  mutate={m.mutate}
                  select={select}
                />
              )}
            </div>
          </div>
        </div>
        <div
          id="training-progress-panel"
          role="tabpanel"
          aria-labelledby="training-progress-tab"
          hidden={mode !== "progress"}
        >
          <section
            className={styles.progressCard}
            aria-label="Tiến độ đào tạo trong phạm vi"
            aria-busy={auxLoading}
          >
            <div className={styles.progressHeading}>
              <div>
                <span className={ui.kicker}>THEO DÕI KẾT QUẢ THỰC TẾ</span>
                <h2>Tiến độ đào tạo trong phạm vi</h2>
                <p>
                  Theo dõi từng lượt giao, trạng thái học và hạn hoàn thành.
                </p>
              </div>
              <span className={styles.progressIcon}>
                <Icon name="team" />
              </span>
            </div>
            <div className={styles.progressFilters}>
              <label>
                Tìm tiến độ đào tạo
                <input
                  placeholder="Tên người học / khóa học…"
                  value={progressQuery}
                  onChange={(e) => {
                    setProgressQuery(e.target.value);
                    setProgressPage(1);
                  }}
                />
              </label>
              <label>
                Lọc trạng thái học
                <select
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setProgressPage(1);
                  }}
                >
                  <option value="">Tất cả</option>
                  {Object.entries(trainingLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {auxLoading ? (
              <p role="status" className={ui.message}>
                Đang tải tiến độ đào tạo…
              </p>
            ) : error ? (
              <p className={ui.message}>
                Chưa tải được tiến độ. Dùng nút tải lại để thử kết nối.
              </p>
            ) : (
              <>
                <div className={styles.progressSummary}>
                  <span>
                    <b>{progress.length}</b> lượt giao trong phạm vi
                  </span>
                  <span>
                    <b>
                      {progress.filter((p) => p.status === "COMPLETED").length}
                    </b>{" "}
                    hoàn thành
                  </span>
                  <span>
                    <b>
                      {progress.filter((p) => p.status === "OVERDUE").length}
                    </b>{" "}
                    quá hạn
                  </span>
                </div>
                <div
                  className={styles.progressRows}
                  role="list"
                  aria-label="Danh sách tiến độ đào tạo"
                >
                  {results
                    .slice(
                      (currentProgressPage - 1) * 10,
                      currentProgressPage * 10,
                    )
                    .map((p) => (
                      <article
                        role="listitem"
                        key={p.id}
                        className={styles.progressRow}
                      >
                        <span className={styles.avatar}>
                          {p.full_name.trim().charAt(0).toLocaleUpperCase("vi")}
                        </span>
                        <div>
                          <strong>{p.full_name}</strong>
                          <p>
                            {p.title} · v{p.version_number}
                          </p>
                        </div>
                        <span
                          className={`${styles.progressBadge} ${styles[p.status]}`}
                        >
                          {trainingLabels[p.status] || p.status}
                        </span>
                        <span className={styles.due}>
                          <Icon name="clock" />
                          {p.due_at
                            ? new Date(p.due_at).toLocaleString("vi-VN")
                            : "Không đặt hạn"}
                        </span>
                      </article>
                    ))}
                </div>
                {!results.length && (
                  <div className={ui.empty}>
                    <Icon name="search" />
                    <b>Chưa có kết quả trong bộ lọc này.</b>
                    <p>Thử tìm kiếm hoặc chọn trạng thái khác.</p>
                    {(filter || progressQuery) && (
                      <button
                        onClick={() => {
                          setFilter("");
                          setProgressQuery("");
                          setProgressPage(1);
                        }}
                      >
                        Xóa bộ lọc tiến độ
                      </button>
                    )}
                  </div>
                )}
                <footer className={ui.pagination}>
                  <span>
                    {results.length} lượt giao · {currentProgressPage}/
                    {progressPages}
                  </span>
                  <div>
                    <button
                      aria-label="Trang tiến độ trước"
                      disabled={currentProgressPage <= 1}
                      onClick={() => setProgressPage(currentProgressPage - 1)}
                    >
                      ‹
                    </button>
                    <button
                      aria-label="Trang tiến độ sau"
                      disabled={currentProgressPage >= progressPages}
                      onClick={() => setProgressPage(currentProgressPage + 1)}
                    >
                      ›
                    </button>
                  </div>
                </footer>
              </>
            )}
          </section>
        </div>
        <footer className={ui.pageFooter}>
          <span>Tri Thức JKC · Học tập để cùng phát triển</span>
          <Link href="/learning">
            Về khóa học của tôi
            <Icon name="arrow" />
          </Link>
        </footer>
      </main>
    </AppFrame>
  );
}
