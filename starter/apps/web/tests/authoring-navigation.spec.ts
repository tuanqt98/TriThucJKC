import { test, expect } from "@playwright/test";
import { api } from "../components/api";
import { navigationSession } from "../components/navigation-session";

const user = {
  id: "navigation-test",
  username: "navigation-test",
  full_name: "Trưởng bộ phận thử nghiệm",
  department_id: "department-test",
  must_change_password: false,
  csrf_token: "navigation-test",
  roles: [{ code: "DEPARTMENT_HEAD", scope_department_id: "department-test" }],
};

test("Xóa menu phiên cũ khi đăng xuất; phản hồi cũ không khôi phục quyền", async () => {
  const originalFetch = globalThis.fetch;
  let release!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const employee = {
    ...user,
    roles: [{ code: "EMPLOYEE", scope_department_id: null }],
  };
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/auth/me")) return pending;
    return Response.json(
      String(input).endsWith("/auth/login") ? employee : { message: "OK" },
    );
  };
  try {
    navigationSession.update(user);
    const oldRequest = api("/auth/me");
    await api("/auth/logout", { method: "POST" });
    expect(navigationSession.getSnapshot()).toBeNull();
    release(Response.json(user));
    await oldRequest;
    expect(navigationSession.getSnapshot()).toBeNull();
    await api("/auth/login", { method: "POST" });
    expect(navigationSession.getSnapshot()?.roles).toEqual(employee.roles);
  } finally {
    release(Response.json(user));
    navigationSession.clear();
    globalThis.fetch = originalFetch;
  }
});

test("Giữ menu khi chuyển sang Biên soạn và API tài khoản/nội dung còn chờ", async ({
  page,
}) => {
  let holdSession = false;
  let releaseSession!: () => void;
  let releaseContents!: () => void;
  const sessionGate = new Promise<void>((resolve) => {
    releaseSession = resolve;
  });
  const contentsGate = new Promise<void>((resolve) => {
    releaseContents = resolve;
  });
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      if (holdSession) await sessionGate;
      return route.fulfill({ json: user });
    }
    if (path.endsWith("/workspace/contents")) {
      await contentsGate;
      return route.fulfill({ json: [] });
    }
    if (path.endsWith("/notifications"))
      return route.fulfill({ json: { items: [], total: 0, unread_count: 0 } });
    return route.fulfill({ json: [] });
  });
  try {
    await page.goto("/help");
    await expect(
      page.getByRole("heading", { name: "Hướng dẫn sử dụng", exact: true }),
    ).toBeVisible();
    holdSession = true;
    const mobile = (page.viewportSize()?.width || 1440) < 768;
    if (mobile)
      await page.getByRole("button", { name: "Mở menu điều hướng" }).click();
    const nav = page.getByRole("navigation", {
      name: mobile ? "Menu di động" : "Điều hướng chính",
      exact: true,
    });
    const contentsRequest = page.waitForRequest("**/api/v1/workspace/contents");
    await nav
      .getByRole("link", { name: "Biên soạn / phiên bản", exact: true })
      .click();
    await contentsRequest;
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Đang tải không gian làm việc" }),
    ).toBeVisible();
    if (mobile)
      await page.getByRole("button", { name: "Mở menu điều hướng" }).click();
    await expect(
      nav.getByRole("link", { name: "Biên soạn / phiên bản", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      nav.getByRole("link", { name: "Báo cáo quản lý" }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Quản trị nhân sự" }),
    ).toHaveCount(0);
    releaseSession();
    // Content is still pending after the session refresh.
    await expect(
      nav.getByRole("link", { name: "Nội quy", exact: true }),
    ).toBeVisible();
    releaseContents();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Đang tải không gian làm việc" }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    releaseSession();
    releaseContents();
  }
});

test("Mở trực tiếp Biên soạn: menu xuất hiện trước khi tải xong nội dung", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) return route.fulfill({ json: user });
    if (path.endsWith("/workspace/contents")) await gate;
    if (path.endsWith("/notifications"))
      return route.fulfill({ json: { items: [], total: 0, unread_count: 0 } });
    return route.fulfill({ json: [] });
  });
  try {
    await page.goto("/workspace");
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Đang tải không gian làm việc" }),
    ).toBeVisible();
    const mobile = (page.viewportSize()?.width || 1440) < 768;
    if (mobile)
      await page.getByRole("button", { name: "Mở menu điều hướng" }).click();
    const nav = page.getByRole("navigation", {
      name: mobile ? "Menu di động" : "Điều hướng chính",
      exact: true,
    });
    await expect(
      nav.getByRole("link", { name: "Biên soạn / phiên bản", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Báo cáo quản lý" }),
    ).toBeVisible();
  } finally {
    release();
  }
});
