import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const evidence = process.env.UI_EVIDENCE_DIR || "../../../docs/reports/sprint1";
test.use({ actionTimeout: 10000 });
async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.UI_DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Chào anh/chị, hôm nay bạn cần gì?",
      exact: true,
    }),
  ).toBeVisible();
}
async function post(page: Page, path: string, data: unknown) {
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const response = await page.request.post(`/api/v1${path}`, {
    data,
    headers: {
      "X-CSRF-Token": me.csrf_token,
      Origin: new URL(page.url()).origin,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}
async function screenshot(page: Page, filename: string) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `${evidence}/${filename}.png`,
    fullPage: true,
  });
}

test("Sự cố đã xác minh thành hướng dẫn được duyệt; báo cáo quản lý và Excel", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  test.skip(
    !process.env.UI_UAT_FIXTURES,
    "Cần tài khoản DEMO tổng hợp staging.",
  );
  const fixture = JSON.parse(
    readFileSync(process.env.UI_UAT_FIXTURES!, "utf8"),
  );
  const username = fixture[info.project.name].username;
  const title = `DEMO · Chuỗi tri thức ${info.project.name} ${Date.now()}`;
  await login(page, username);
  const processes = await (await page.request.get("/api/v1/processes")).json();
  const record = await post(page, "/workspace/incidents", {
    title,
    process_id: processes[0].id,
    severity: "LOW",
    symptoms: "Hiện tượng DEMO để kiểm thử chuỗi tri thức",
    conditions: { text: "Điều kiện DEMO" },
  });
  await post(page, "/workspace/incidents/solutions", {
    incident_id: record.id,
    cause: "Giả thuyết DEMO",
    steps: ["Ghi nhận bằng chứng", "Đối chiếu hướng dẫn chính thức"],
    outcome: "Kết quả DEMO",
  });
  await login(page, "head");
  await page.goto(`/incidents/manage?id=${record.id}`);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const catalog = page.getByRole("region", {
    name: "Hồ sơ trong phạm vi",
    exact: true,
  });
  await catalog
    .getByLabel("Tìm hồ sơ", { exact: true })
    .fill(title.replace("Chuỗi tri thức", "Chuoi tri thuc"));
  await expect(catalog.locator("strong", { hasText: title })).toHaveCount(1);
  await catalog.getByLabel("Lọc mức độ hồ sơ").selectOption("HIGH");
  await expect(
    catalog.getByText("Không tìm thấy hồ sơ", { exact: true }),
  ).toBeVisible();
  await catalog.getByLabel("Lọc mức độ hồ sơ").selectOption("LOW");
  await expect(catalog.locator("strong", { hasText: title })).toBeVisible();
  await page
    .getByLabel("Kết luận xác minh", { exact: true })
    .fill("Nguyên nhân DEMO đã được kiểm tra");
  await page
    .getByRole("button", { name: "Xác minh phương án", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu dữ liệu" }),
  ).toBeVisible();
  await login(page, username);
  await page.goto(`/incidents/manage?id=${record.id}`);
  await page
    .getByRole("button", { name: "Tạo hướng dẫn từ giải pháp 1", exact: true })
    .click();
  await expect(page).toHaveURL(/\/workspace\?id=/);
  const guideId = new URL(page.url()).searchParams.get("id")!;
  const editor = page.getByRole("region", {
    name: "Biên soạn tài liệu",
    exact: true,
  });
  await expect(
    editor.getByLabel("Tiêu đề tài liệu", { exact: true }),
  ).toHaveValue(title);
  await expect(
    editor.getByLabel("Nội dung mục 3", { exact: true }),
  ).toHaveValue("Nguyên nhân DEMO đã được kiểm tra");
  await editor
    .getByLabel("Nội dung mục 6", { exact: true })
    .fill("DEMO · Cần xác nhận quy định an toàn chính thức trước khi áp dụng.");
  await editor
    .getByRole("button", { name: "Lưu chỉnh sửa", exact: true })
    .click();
  await expect(
    editor.getByRole("button", { name: "Gửi duyệt bản đã lưu", exact: true }),
  ).toBeEnabled();
  await editor
    .getByRole("button", { name: "Gửi duyệt bản đã lưu", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu thay đổi" }),
  ).toBeVisible();
  await login(page, "head");
  await page.goto(`/workspace?id=${guideId}`);
  await page
    .getByRole("button", { name: "Phê duyệt và ban hành", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu thay đổi" }),
  ).toBeVisible();
  await login(page, username);
  await page.goto(`/incidents/${guideId}`);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const source = page.getByRole("region", {
    name: "Nguồn hồ sơ sự cố",
    exact: true,
  });
  await expect(
    source.getByRole("link", { name: title, exact: true }),
  ).toHaveAttribute("href", `/incidents/manage?id=${record.id}`);
  await expect(source).toContainText("xác minh lúc");
  await screenshot(page, `incident-guide-chain-${info.project.name}`);
  await source.getByRole("link", { name: title, exact: true }).click();
  await page.getByRole("tab", { name: /Tái diễn & kết quả/ }).click();
  await page
    .getByLabel("Ghi nhận tái diễn", { exact: true })
    .fill("DEMO · Tái diễn sau hướng dẫn");
  await page
    .getByRole("button", { name: "Ghi nhận tái diễn", exact: true })
    .click();
  await expect(
    page.getByText("DEMO · Tái diễn sau hướng dẫn", { exact: true }),
  ).toBeVisible();
  await login(page, "head");
  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "Đọc tài liệu", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Học & thi", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Học & thi", exact: true }),
  ).toBeVisible();
  await screenshot(page, `reports-training-${info.project.name}`);
  await page.getByRole("tab", { name: "Chờ phê duyệt", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Chờ phê duyệt", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Tìm trong báo cáo", { exact: true }).fill(title);
  await page
    .getByRole("button", { name: "Áp dụng bộ lọc", exact: true })
    .click();
  await expect(
    page.getByRole("cell", { name: title, exact: true }),
  ).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Xuất Excel (.xlsx)", exact: true })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^jkc-approvals-.*\.xlsx$/);
  await download.saveAs(
    `${evidence}/report-approvals-${info.project.name}.xlsx`,
  );
  expect(
    readFileSync((await download.path())!)
      .subarray(0, 2)
      .toString(),
  ).toBe("PK");
  await page.getByRole("tab", { name: "Sự cố tái diễn", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Sự cố tái diễn", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: title, exact: true }),
  ).toBeVisible();
  await screenshot(page, `reports-incidents-${info.project.name}`);
  await page.route(
    (url) => url.pathname === "/api/v1/reports/incidents",
    (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { message: "DEMO · Mất kết nối báo cáo" },
        }),
      }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Làm mới", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "DEMO · Mất kết nối báo cáo" }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: title, exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Xuất Excel (.xlsx)", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Tải lại báo cáo", exact: true })
    .click();
  await expect(
    page.getByRole("cell", { name: title, exact: true }),
  ).toBeVisible();
});

test("Nhân viên không xem hoặc xuất báo cáo quản lý", async ({ page }) => {
  await login(page, "employee");
  await page.goto("/reports");
  await expect(
    page.getByRole("heading", {
      name: "Bạn không có quyền xem báo cáo quản lý",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Báo cáo quản lý", exact: true }),
  ).toHaveCount(0);
  expect(
    (await page.request.get("/api/v1/reports/reading/export")).status(),
  ).toBe(403);
});
