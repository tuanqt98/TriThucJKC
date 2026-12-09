"use client";

import { useEffect, useRef, useState } from "react";
import { api, type User } from "./api";
import styles from "./user-import.module.css";

type Preview = {
  fingerprint: string;
  total: number;
  valid: number;
  can_import: boolean;
  rows: {
    row: number;
    username: string;
    employee_code: string;
    full_name: string;
    department_code: string;
    department_name: string | null;
    errors: string[];
  }[];
};

function saveFile(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function UserImport({
  user,
  onClose,
  onImported,
}: {
  user: User;
  onClose: () => void;
  onImported: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ url: string; count: number } | null>(
    null,
  );
  const saving = useRef(false);
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );

  async function template() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/admin/users/import/template", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error?.message || "Không tải được file mẫu.");
      }
      const url = URL.createObjectURL(await response.blob());
      saveFile(url, "jkc-mau-nhap-tai-khoan.xlsx");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function check() {
    if (!file || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      const body = new FormData();
      body.set("file", file);
      setPreview(
        await api<Preview>(
          "/admin/users/import/preview",
          { method: "POST", body },
          user.csrf_token,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function confirm() {
    if (!file || !preview?.can_import || result || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("fingerprint", preview.fingerprint);
      const response = await fetch("/api/v1/admin/users/import", {
        method: "POST",
        body,
        credentials: "same-origin",
        cache: "no-store",
        headers: { "X-CSRF-Token": user.csrf_token },
      });
      if (!response.ok) {
        const data = await response.json();
        setPreview(null);
        throw new Error(
          data.error?.message ||
            "Chưa nhập được tài khoản. Kiểm tra lại danh sách.",
        );
      }
      const url = URL.createObjectURL(await response.blob());
      setResult({ url, count: preview.total });
      setFile(null);
      setPreview(null);
      onImported();
      saveFile(url, "jkc-tai-khoan-da-tao.xlsx");
    } catch (e) {
      setError(
        `${(e as Error).message} Nếu mất kết nối khi đang tạo, hãy kiểm tra danh sách tài khoản trước khi thử lại; liên hệ người phụ trách đặt lại mật khẩu nếu mất file kết quả.`,
      );
      setPreview(null);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      className={styles.panel}
      aria-labelledby="import-users-title"
      aria-busy={busy}
    >
      <div className={styles.heading}>
        <div>
          <h2 id="import-users-title">Nhập tài khoản từ Excel</h2>
          <p>Tải mẫu → Điền danh sách → Kiểm tra → Xác nhận tạo</p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Đóng nhập Excel"
        >
          Đóng
        </button>
      </div>
      <p>
        File .xlsx tối đa 1 MiB, 100 dòng. Gồm:{" "}
        <strong>Tên đăng nhập, Mã nhân viên, Họ và tên, Mã phòng ban</strong>.
        Chỉ tạo nhân viên mới; không sửa tài khoản có sẵn hoặc cấp quyền quản
        trị.
      </p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {result ? (
        <div className={styles.success} role="status">
          <strong>Đã tạo {result.count} tài khoản.</strong>
          <p>
            File kết quả chứa mật khẩu tạm riêng cho từng người. Chuyển từng mật
            khẩu qua kênh riêng; người dùng phải đổi khi đăng nhập lần đầu. File
            chỉ còn tải lại được tại đây trước khi đóng hoặc rời trang.
          </p>
          <button
            type="button"
            onClick={() => saveFile(result.url, "jkc-tai-khoan-da-tao.xlsx")}
          >
            Tải lại file kết quả
          </button>
        </div>
      ) : (
        <>
          <div className={styles.actions}>
            <button type="button" disabled={busy} onClick={template}>
              Tải file Excel mẫu
            </button>
            <label>
              Chọn file danh sách
              <input
                type="file"
                accept=".xlsx"
                disabled={busy}
                onChange={(event) => {
                  const chosen = event.target.files?.[0] || null;
                  setPreview(null);
                  setError("");
                  setFile(null);
                  if (
                    chosen &&
                    (!chosen.name.toLowerCase().endsWith(".xlsx") ||
                      chosen.size > 1024 * 1024)
                  ) {
                    setError("Chỉ chọn file .xlsx tối đa 1 MiB.");
                    event.target.value = "";
                    return;
                  }
                  setFile(chosen);
                }}
              />
            </label>
            <button type="button" disabled={busy || !file} onClick={check}>
              {busy ? "Đang xử lý…" : "Kiểm tra danh sách"}
            </button>
          </div>
          <p className={styles.note}>
            Lấy mã phòng ban từ sheet Phong ban trong file mẫu. Dùng kiểu Văn
            bản (Text) để giữ số 0 đầu mã; không thêm cột mật khẩu/vai trò, công
            thức hoặc liên kết ngoài. Nếu có dòng lỗi, chưa tạo tài khoản nào.
          </p>
          {preview && (
            <>
              <p role="status">
                <strong>
                  {preview.valid}/{preview.total} dòng hợp lệ.
                </strong>{" "}
                {preview.can_import
                  ? "Kiểm tra danh sách bên dưới trước khi xác nhận."
                  : "Sửa các dòng lỗi trong Excel, chọn lại file rồi kiểm tra lại."}
              </p>
              <div
                className={styles.tableWrap}
                tabIndex={0}
                role="region"
                aria-label="Xem trước tài khoản nhập từ Excel"
              >
                <table>
                  <thead>
                    <tr>
                      <th>Dòng Excel</th>
                      <th>Tên đăng nhập</th>
                      <th>Mã nhân viên</th>
                      <th>Họ và tên</th>
                      <th>Phòng ban</th>
                      <th>Kết quả kiểm tra</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <tr key={row.row}>
                        <td>{row.row}</td>
                        <td>{row.username}</td>
                        <td>{row.employee_code}</td>
                        <td>{row.full_name}</td>
                        <td>
                          {row.department_code}
                          {row.department_name && ` · ${row.department_name}`}
                        </td>
                        <td>
                          {row.errors.length ? (
                            <ul>
                              {row.errors.map((message) => (
                                <li key={message}>{message}</li>
                              ))}
                            </ul>
                          ) : (
                            "Hợp lệ"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Mỗi tài khoản có mật khẩu tạm ngẫu nhiên. File kết quả sẽ tự tải
                sau khi tạo thành công.
              </p>
              <button
                className={styles.confirm}
                type="button"
                disabled={busy || !preview.can_import}
                onClick={confirm}
              >
                {busy
                  ? "Đang tạo tài khoản…"
                  : `Xác nhận tạo ${preview.total} tài khoản`}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
