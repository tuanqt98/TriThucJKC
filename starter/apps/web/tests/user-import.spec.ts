import { test, expect } from "@playwright/test";

const person = {
  id: "import-admin",
  username: "admin",
  full_name: "Quản trị thử nghiệm",
  department_id: "production",
  must_change_password: false,
  csrf_token: "import-csrf",
  roles: [{ code: "TECH_ADMIN", scope_department_id: null }],
};
const preview = {
  fingerprint: "a".repeat(64),
  total: 2,
  valid: 2,
  can_import: true,
  rows: [
    {
      row: 2,
      username: "nv001",
      employee_code: "0001",
      full_name: "Nhân viên một",
      department_code: "PRODUCTION",
      department_name: "Sản xuất",
      errors: [],
    },
    {
      row: 3,
      username: "nv002",
      employee_code: "0002",
      full_name: "Nhân viên hai",
      department_code: "PRODUCTION",
      department_name: "Sản xuất",
      errors: [],
    },
  ],
};

async function setup(
  page: import("@playwright/test").Page,
  options: { invalid?: boolean; employee?: boolean } = {},
) {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me"))
      return route.fulfill({
        json: options.employee
          ? {
              ...person,
              roles: [{ code: "EMPLOYEE", scope_department_id: null }],
            }
          : person,
      });
    if (path.endsWith("/notifications"))
      return route.fulfill({ json: { items: [], unread_count: 0, total: 0 } });
    if (path.endsWith("/admin/catalog"))
      return route.fulfill({ json: { departments: [], roles: [] } });
    if (path.endsWith("/admin/users"))
      return route.fulfill({
        json: {
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          summary: { total: 0, active: 0, inactive: 0 },
        },
      });
    if (path.endsWith("/import/template"))
      return route.fulfill({
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        body: "template download fixture",
      });
    if (path.endsWith("/import/preview")) {
      expect(route.request().headers()["x-csrf-token"]).toBe(person.csrf_token);
      expect(route.request().headers()["content-type"]).toContain(
        "multipart/form-data",
      );
      return route.fulfill({
        json: options.invalid
          ? {
              ...preview,
              valid: 1,
              can_import: false,
              rows: [
                preview.rows[0],
                { ...preview.rows[1], errors: ["Tên đăng nhập đã tồn tại."] },
              ],
            }
          : preview,
      });
    }
    if (path.endsWith("/users/import")) {
      expect(route.request().headers()["x-csrf-token"]).toBe(person.csrf_token);
      expect(route.request().postDataBuffer()?.toString()).toContain(
        preview.fingerprint,
      );
      return route.fulfill({
        status: 201,
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        body: "credential download fixture",
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/admin/users");
}

test("Nhập Excel: xem trước, xác nhận, tải mẫu/kết quả và cập nhật danh sách", async ({
  page,
}, info) => {
  await setup(page);
  await page.getByRole("button", { name: "Nhập từ Excel" }).click();
  const panel = page.getByRole("region", {
    name: "Nhập tài khoản từ Excel",
    exact: true,
  });
  const templateDownload = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Tải file Excel mẫu" }).click();
  expect((await templateDownload).suggestedFilename()).toBe(
    "jkc-mau-nhap-tai-khoan.xlsx",
  );
  await panel
    .getByLabel("Chọn file danh sách")
    .setInputFiles({
      name: "users.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from(
        "UI upload fixture; actual XLSX parsing is covered by backend tests",
      ),
    });
  await panel.getByRole("button", { name: "Kiểm tra danh sách" }).click();
  await expect(panel.getByRole("status")).toContainText("2/2 dòng hợp lệ");
  await expect(
    panel.getByRole("cell", { name: "0001", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("import-preview.png"),
    fullPage: true,
  });
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Xác nhận tạo 2 tài khoản" }).click();
  expect((await download).suggestedFilename()).toBe(
    "jkc-tai-khoan-da-tao.xlsx",
  );
  await expect(panel.getByRole("status")).toContainText("Đã tạo 2 tài khoản");
  await expect(
    panel.getByRole("button", { name: "Xác nhận tạo 2 tài khoản" }),
  ).toHaveCount(0);
  const again = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Tải lại file kết quả" }).click();
  expect((await again).suggestedFilename()).toBe("jkc-tai-khoan-da-tao.xlsx");
});

test("Dòng lỗi chặn xác nhận; thay file xóa kết quả kiểm tra cũ", async ({
  page,
}) => {
  await setup(page, { invalid: true });
  await page.getByRole("button", { name: "Nhập từ Excel" }).click();
  const file = page.getByLabel("Chọn file danh sách");
  await file.setInputFiles({
    name: "users.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("fixture"),
  });
  await page.getByRole("button", { name: "Kiểm tra danh sách" }).click();
  await expect(
    page.getByText("Tên đăng nhập đã tồn tại.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Xác nhận tạo 2 tài khoản" }),
  ).toBeDisabled();
  await file.setInputFiles({
    name: "changed.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("changed"),
  });
  await expect(
    page.getByRole("button", { name: "Xác nhận tạo 2 tài khoản" }),
  ).toHaveCount(0);
  await file.setInputFiles({
    name: "bad.xls",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("bad"),
  });
  await expect(page.getByRole("region", { name: "Nhập tài khoản từ Excel", exact: true }).getByRole("alert")).toContainText(
    "Chỉ chọn file .xlsx tối đa 1 MiB",
  );
  await expect(
    page.getByRole("button", { name: "Kiểm tra danh sách" }),
  ).toBeDisabled();
});

test("Nhân viên không có chức năng nhập tài khoản", async ({ page }) => {
  await setup(page, { employee: true });
  await expect(
    page.getByRole("heading", { name: "Bạn không có quyền quản trị nhân sự" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập từ Excel" })).toHaveCount(
    0,
  );
});
