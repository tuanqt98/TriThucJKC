import { test, expect, type Page } from "@playwright/test";
const password = process.env.UI_DEMO_PASSWORD;
const evidenceRoot =
  process.env.UI_EVIDENCE_DIR || "../../../docs/reports/sprint01/regression";
async function submitLogin(page: Page) {
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  expect((await response).status()).toBe(200);
}
test.beforeEach(async ({ page }) => {
  if (!password) throw new Error("Đặt UI_DEMO_PASSWORD khớp demo seed.");
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill("employee");
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await submitLogin(page);
  await expect(
    page.getByRole("heading", { name: "Chào anh/chị, hôm nay bạn cần gì?" }),
  ).toBeVisible();
});
test("8 màn hình, dữ liệu thật và responsive", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const route of [
    "/",
    "/documents",
    "/knowledge",
    "/incidents",
    "/knowledge/new",
    "/learning",
  ]) {
    await page.goto(route);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('.error[role="alert"]')).toHaveCount(0);
    await page.screenshot({
      path: `${evidenceRoot}/ui-${route === "/" ? "dashboard" : route.slice(1).replaceAll("/", "-")}-${testInfo.project.name}.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.goto("/documents");
  const baselineDocument = "DEMO · Tài liệu giới thiệu cổng tri thức";
  await page
    .getByRole("textbox", { name: "Lọc theo tiêu đề", exact: true })
    .fill(baselineDocument);
  await page
    .locator("form.filter-search")
    .getByRole("button", { name: "Tìm kiếm", exact: true })
    .click();
  if (testInfo.project.name === "mobile")
    await page
      .locator(".content-card:visible")
      .filter({ hasText: baselineDocument })
      .click();
  else
    await page
      .locator("tr")
      .filter({ hasText: baselineDocument })
      .getByRole("link", { name: "Xem tài liệu", exact: true })
      .click();
  await expect(
    page.getByRole("heading", {
      name: "DEMO · Tài liệu giới thiệu cổng tri thức",
      exact: true,
    }),
  ).toBeVisible();
  await page.goto("/incidents");
  const baselineIncident = "DEMO · Hồ sơ sự cố để thực hành tra cứu";
  await page
    .getByRole("textbox", { name: "Lọc theo tiêu đề", exact: true })
    .fill(baselineIncident);
  await page
    .locator("form.filter-search")
    .getByRole("button", { name: "Tìm kiếm", exact: true })
    .click();
  await page
    .locator(".content-card:visible")
    .filter({ hasText: baselineIncident })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "DEMO · Hồ sơ sự cố để thực hành tra cứu",
      exact: true,
    }),
  ).toBeVisible();
  await page.goto("/approvals");
  // UI-09: permission state for accounts without a reviewer role.
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Chỉ trưởng bộ phận",
  );
  await page.goto("/");
  const counts = await (await page.request.get("/api/v1/dashboard")).json();
  await expect(page.locator(".stat").first().locator("strong")).toHaveText(
    String(counts.documents),
  );
  await page.screenshot({
    path: `${evidenceRoot}/dashboard-${testInfo.project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("tìm kiếm, trạng thái rỗng, lưu nháp và gửi duyệt", async ({ page }) => {
  await page
    .getByRole("textbox", { name: "Tìm trong kho tri thức" })
    .fill("khôngcókếtquảnày");
  await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy kết quả phù hợp." }),
  ).toBeVisible();
  await page.goto("/knowledge/new");
  await page.getByLabel("Tiêu đề").fill("DEMO · Bài học kiểm thử giao diện");
  await page
    .getByLabel("Mô tả vấn đề")
    .fill("Dữ liệu minh họa cho kiểm thử, không dùng trong vận hành.");
  // UI-07: versioned authoring form; submitting an article requires a process (server rule).
  await page.getByLabel("Công đoạn").selectOption({ label: "In offset" });
  await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "Đã lưu bản nháp",
  );
  await page.getByRole("button", { name: "Gửi duyệt", exact: true }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "Đã gửi trưởng bộ phận duyệt",
  );
  await page.goto("/account");
  await page
    .getByRole("button", { name: "Đăng xuất khỏi thiết bị này" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Chào mừng trở lại" }),
  ).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});
test("trưởng bộ phận xem trước và duyệt", async ({ page }, testInfo) => {
  // Own fixture: this test must also pass when run alone or after a retry.
  const title = `DEMO · Duyệt độc lập ${testInfo.project.name} ${Date.now()}`;
  await page.goto("/knowledge/new");
  await page.getByLabel("Tiêu đề").fill(title);
  await page
    .getByLabel("Mô tả vấn đề")
    .fill("Dữ liệu minh họa cho kiểm thử phê duyệt độc lập.");
  // UI-07: versioned authoring form; submitting an article requires a process (server rule).
  await page.getByLabel("Công đoạn").selectOption({ label: "In offset" });
  await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "Đã lưu bản nháp",
  );
  await page.getByRole("button", { name: "Gửi duyệt", exact: true }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "Đã gửi trưởng bộ phận duyệt",
  );
  await page.goto("/account");
  await page
    .getByRole("button", { name: "Đăng xuất khỏi thiết bị này" })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill("head");
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password!);
  await submitLogin(page);
  await expect(page.locator("h1")).toContainText("Chào anh/chị");
  await page.goto("/approvals");
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  // UI-09: search the queue, open the item, read it in the detail pane / sheet.
  await page
    .getByRole("searchbox", { name: "Tìm trong hàng đợi duyệt" })
    .fill(title);
  const pending = page
    .getByRole("list", { name: "Hàng đợi chờ duyệt" })
    .getByRole("listitem")
    .filter({ hasText: title });
  await expect(pending).toContainText("Chờ duyệt");
  await pending.getByRole("button").click();
  await expect(page.getByTestId("approval-detail")).toContainText(
    "Dữ liệu minh họa",
  );
  await page.screenshot({
    path: `${evidenceRoot}/ui-approvals-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByTestId("approval-detail")
    .getByRole("button", { name: "Phê duyệt", exact: true })
    .click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "Đã phê duyệt",
  );
});
