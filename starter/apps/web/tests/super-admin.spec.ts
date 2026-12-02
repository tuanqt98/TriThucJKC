import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

test.use({ actionTimeout: 10000 });
async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.UI_DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator("h1")).toContainText("Chào anh/chị");
}

test("Quản trị tối cao thấy toàn bộ module và bản nháp khác bộ phận", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  test.skip(!process.env.UI_UAT_FIXTURES, "Cần fixture SUPER_ADMIN riêng.");
  const fixture = JSON.parse(
    readFileSync(process.env.UI_UAT_FIXTURES!, "utf8"),
  );
  test.skip(!fixture.super, "Cần fixture SUPER_ADMIN riêng.");
  await login(page, fixture[info.project.name].username);
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const title = `DEMO · Super admin cross department ${info.project.name} ${Date.now()}`;
  const response = await page.request.post("/api/v1/workspace/contents", {
    data: { kind: "DOCUMENT", title, body: { text: "DEMO" } },
    headers: {
      "X-CSRF-Token": me.csrf_token,
      Origin: new URL(page.url()).origin,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const draft = await response.json();
  await login(page, fixture.super.username);
  const roleLabel = page.getByText("Quản trị tối cao", { exact: true });
  if (info.project.name === "desktop") await expect(roleLabel).toBeVisible();
  else await expect(roleLabel).toBeAttached();
  for (const [path, heading] of [
    ["/admin/users", "Con người & tổ chức"],
    ["/admin/taxonomy", "Danh mục thẻ & thiết bị"],
    ["/reports", "Báo cáo quản lý"],
    ["/approvals", "Phê duyệt nội dung"],
    ["/learning/manage", "Biên soạn và giao đào tạo"],
    ["/incidents/manage", "Hồ sơ sự cố và tái diễn"],
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
  }
  let releasePeople!: () => void;
  const peopleGate = new Promise<void>((resolve) => {
    releasePeople = resolve;
  });
  await page.route(
    "**/api/v1/workspace/people",
    async (route) => {
      await peopleGate;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "NOT_READY", message: "DEMO thử phục hồi giao đọc" },
        }),
      });
    },
    { times: 1 },
  );
  await page.goto(`/workspace?id=${draft.id}&view=reading`);
  const reading = page.getByRole("region", {
    name: "Giao và theo dõi đọc nội quy",
    exact: true,
  });
  try {
    await expect(reading.getByRole("status")).toHaveText("Đang tải giao đọc…");
    await expect(
      reading.getByText(
        "Chưa có phạm vi giao đọc được cấp cho tài khoản này.",
        { exact: true },
      ),
    ).toHaveCount(0);
  } finally {
    releasePeople();
  }
  await expect(reading.getByRole("alert")).toContainText(
    "DEMO thử phục hồi giao đọc",
  );
  await expect(
    reading.getByText("Chưa có phạm vi giao đọc được cấp cho tài khoản này.", {
      exact: true,
    }),
  ).toHaveCount(0);
  await reading
    .getByRole("button", { name: "Thử tải lại giao đọc", exact: true })
    .click();
  await expect(
    reading.getByRole("button", { name: "Giao đọc bắt buộc", exact: true }),
  ).toBeEnabled();
  await page.getByRole("tab", { name: /Biên soạn & phiên bản/ }).click();
  await expect(
    page.getByLabel("Tiêu đề tài liệu", { exact: true }),
  ).toHaveValue(title);
  await expect(
    page.getByRole("button", { name: "Lưu chỉnh sửa", exact: true }),
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const evidence =
    process.env.UI_EVIDENCE_DIR || "../../../docs/reports/sprint1";
  await page.screenshot({
    path: `${evidence}/super-admin-${info.project.name}.png`,
    fullPage: true,
  });
});
