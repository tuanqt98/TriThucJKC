import { test, expect, type Page } from "@playwright/test";

const password = process.env.UI_DEMO_PASSWORD;
const evidenceRoot =
  process.env.UI_EVIDENCE_DIR || "../../../docs/reports/sprint01/regression";

async function login(page: Page, username: string) {
  if (!password) throw new Error("Thiếu UI_DEMO_PASSWORD cho tài khoản DEMO.");
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Chào anh/chị, hôm nay bạn cần gì?" }),
  ).toBeVisible();
}

test("Quản trị nhân sự: tạo và khóa tài khoản DEMO, phòng ban và vai trò", async ({
  page,
}, info) => {
  await login(page, "admin");
  await page.goto("/admin/users");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "Con người & tổ chức" }),
  ).toBeVisible();
  const create = main.getByRole("button", {
    name: "Tạo tài khoản",
    exact: true,
  });
  await expect(create).toBeEnabled();
  await create.click();
  const form = page.getByRole("complementary", { name: "Biểu mẫu tài khoản" });
  const name = `uat_adminui_${info.project.name}_${Date.now()}`;
  await form
    .getByLabel("Họ và tên", { exact: true })
    .fill("DEMO · Nhân sự kiểm thử quản trị");
  await form.getByLabel("Mã nhân viên", { exact: true }).fill(`DEMO-${name}`);
  await form.getByLabel("Tên đăng nhập", { exact: true }).fill(name);
  const lookup = await page.request.get("/api/v1/admin/catalog");
  expect(lookup.status()).toBe(200);
  const departments = (await lookup.json()).departments as {
    id: string;
    active: boolean;
  }[];
  await form
    .getByLabel("Phòng ban", { exact: true })
    .selectOption(departments.find((d) => d.active)!.id);
  await form.getByLabel("Mật khẩu ban đầu", { exact: true }).fill(password!);
  await form
    .getByRole("button", { name: "Tạo tài khoản", exact: true })
    .click();
  await expect(
    main.getByRole("status").filter({ hasText: "Đã tạo tài khoản" }),
  ).toBeVisible();
  await expect(create).toBeEnabled();
  await main.getByLabel("Tìm nhân sự", { exact: true }).fill(name);
  await main.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
  const row = main.locator("tbody tr").filter({ hasText: name });
  await expect(row).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await row.getByRole("button", { name: "Chỉnh sửa", exact: true }).click();
  await form.getByLabel("Trạng thái", { exact: true }).selectOption("false");
  await form
    .getByLabel("Lý do thay đổi", { exact: true })
    .fill("DEMO kiểm thử khóa tài khoản tổng hợp");
  await form.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(row).toContainText("Đã khóa");
  await page.screenshot({
    path: `${evidenceRoot}/administration-users-${info.project.name}.png`,
    fullPage: true,
  });
  await main.getByRole("button", { name: "Phòng ban", exact: true }).click();
  await expect(
    main.getByRole("heading", { name: "Cơ cấu phòng ban", exact: true }),
  ).toBeVisible();
  await main
    .getByRole("button", { name: "Vai trò & quyền", exact: true })
    .click();
  await expect(
    main.getByRole("heading", { name: "Vai trò & phạm vi quyền", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Nhân viên không truy cập được quản trị nhân sự", async ({ page }) => {
  await login(page, "employee");
  await page.goto("/admin/users");
  await expect(
    page.getByRole("heading", {
      name: "Bạn không có quyền quản trị nhân sự",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Quản trị nhân sự", exact: true }),
  ).toHaveCount(0);
});
