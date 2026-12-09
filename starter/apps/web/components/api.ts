import { navigationSession } from "./navigation-session";

export type Role = { code: string; scope_department_id: string | null };
export type User = {
  id: string;
  username: string;
  full_name: string;
  department_id: string | null;
  must_change_password: boolean;
  roles: Role[];
  csrf_token: string;
};
export function hasRole(
  user: Pick<User, "roles"> | null | undefined,
  code: string,
) {
  return !!user?.roles.some((r) =>
    r.code === "SUPER_ADMIN" ? r.scope_department_id === null : r.code === code,
  );
}
export type Content = {
  equipment_id?: string | null;
  equipment_name?: string | null;
  tags?: { id: string; label: string }[];
  id: string;
  code: string;
  kind: string;
  title: string;
  department_name: string | null;
  version_number: number;
  version_id: string;
  body: Record<string, string>;
  status: string;
  created_at: string;
  owner_department_id?: string | null;
  /** UI-05 read-only display fields; optional for older API builds. */
  approved_at?: string | null;
  author_name?: string | null;
  /** UI-05B: approver of the published version (null for legacy rows). */
  approver_name?: string | null;
  process_id?: string | null;
  process_name?: string | null;
  category_id?: string | null;
  category_name?: string | null;
  effective_at?: string | null;
  section_order?: string[];
  change_note?: string;
  is_current?: boolean;
};
export type ContentPage = {
  items: Content[];
  total: number;
  page: number;
  pageSize: number;
};
export type Dashboard = {
  documents: number;
  articles: number;
  incidents: number;
  learning: number;
  pending_approvals: number;
  processes: { id: string; code: string; name: string }[];
  featured: Content[];
};
export type Learning = {
  status: string;
  id: string;
  title: string;
  version_number: number;
  due_at: string | null;
  completed_at: string | null;
  completed_lessons: number;
  total_lessons: number;
};
export type Approval = {
  id: string;
  title: string;
  author: string;
  version_number: number;
  status: string;
  requested_at: string;
  body: Record<string, string>;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
  csrf?: string,
): Promise<T> {
  const generation = navigationSession.getGeneration();
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (
      response.status === 401 &&
      generation === navigationSession.getGeneration()
    )
      navigationSession.clear();
    throw new ApiError(
      response.status,
      data.error?.message || "Không thể kết nối hệ thống. Vui lòng thử lại.",
    );
  }
  if (path === "/auth/login") {
    navigationSession.clear();
    navigationSession.update(data as User);
  } else if (["/auth/logout", "/auth/password", "/auth/reset"].includes(path)) {
    navigationSession.clear();
  } else if (
    path === "/auth/me" &&
    generation === navigationSession.getGeneration()
  ) {
    navigationSession.update(data as User);
  }
  return data as T;
}
