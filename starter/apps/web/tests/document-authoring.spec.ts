import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const evidence = process.env.UI_EVIDENCE_DIR || "../../../docs/reports/sprint1";
type Version = { id: string; version_id: string; revision: number };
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
async function write(page: Page, path: string, data: unknown, method = "POST") {
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const response = await page.request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: {
      "X-CSRF-Token": me.csrf_token,
      Origin: new URL(page.url()).origin,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}
const input = (v: Version) => ({
  content_id: v.id,
  version_id: v.version_id,
  revision: v.revision,
});

test("Tài liệu: phân loại, ngày hiệu lực, thứ tự, ảnh và lịch sử bất biến", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  test.skip(!process.env.UI_UAT_FIXTURES, "Cần fixture DEMO riêng với HR.");
  const fixtures = JSON.parse(
    readFileSync(process.env.UI_UAT_FIXTURES!, "utf8"),
  );
  const title = `DEMO · Biên soạn tài liệu ${info.project.name} ${Date.now()}`;
  await login(page, fixtures[info.project.name].username);
  let row: Version = await write(page, "/workspace/contents", {
    kind: "DOCUMENT",
    title,
    body: { text: "Nội dung DEMO" },
  });
  await page.goto("/workspace");
  await page
    .getByRole("button")
    .filter({ has: page.locator("strong", { hasText: title }) })
    .click();
  const editor = page.getByRole("region", {
    name: "Biên soạn tài liệu",
    exact: true,
  });
  await editor
    .getByLabel("Loại tài liệu", { exact: true })
    .selectOption({ label: "An toàn" });
  await editor.getByLabel("Ngày hiệu lực", { exact: true }).fill("2099-01-02");
  await editor
    .getByLabel("Tóm tắt thay đổi", { exact: true })
    .fill("DEMO · Ban hành lần đầu");
  await editor.getByLabel("Tiêu đề mục 1", { exact: true }).fill("Z. Chuẩn bị");
  await editor
    .getByLabel("Nội dung mục 1", { exact: true })
    .fill("Nội dung chuẩn bị DEMO");
  await editor
    .getByRole("button", { name: "Thêm mục nội dung", exact: true })
    .click();
  await editor.getByLabel("Tiêu đề mục 2", { exact: true }).fill("A. Kiểm tra");
  await editor
    .getByLabel("Nội dung mục 2", { exact: true })
    .fill("Nội dung kiểm tra DEMO");
  await editor
    .getByRole("button", { name: "Đưa mục 2 lên", exact: true })
    .click();
  const save = async () => {
    await editor
      .getByRole("button", { name: "Lưu chỉnh sửa", exact: true })
      .click();
    await expect(
      editor.getByRole("button", { name: "Gửi duyệt bản đã lưu", exact: true }),
    ).toBeEnabled();
  };
  await save();
  await expect(editor.getByLabel("Tiêu đề mục 1", { exact: true })).toHaveValue(
    "A. Kiểm tra",
  );
  const upload = async () => {
    await editor
      .getByLabel("Tải tệp tài liệu", { exact: true })
      .setInputFiles("public/images/login-approved/logo.jpg");
    await expect(
      editor.getByLabel("Mục hiển thị của logo.jpg", { exact: true }),
    ).toBeVisible({ timeout: 20000 }); // Original + normalized bytes are both scanned before upload completes.
    await expect(
      editor.getByLabel("Tải tệp tài liệu", { exact: true }),
    ).toBeEnabled();
  };
  await upload();
  await editor
    .getByRole("button", { name: "Xóa tệp logo.jpg", exact: true })
    .click();
  await expect(
    editor.getByLabel("Mục hiển thị của logo.jpg", { exact: true }),
  ).toHaveCount(0);
  await upload();
  await editor
    .getByLabel("Mục hiển thị của logo.jpg", { exact: true })
    .selectOption("A. Kiểm tra");
  await save();
  const image = editor
    .getByRole("region", { name: "Xem trước tài liệu", exact: true })
    .getByRole("img", { name: "logo.jpg", exact: true });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((e) => (e as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `${evidence}/document-editor-${info.project.name}.png`,
    fullPage: true,
  });
  await editor
    .getByRole("button", { name: "Gửi duyệt bản đã lưu", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu thay đổi" }),
  ).toBeVisible();
  row = (
    await (await page.request.get("/api/v1/workspace/contents")).json()
  ).find((v: Version) => v.version_id === row.version_id);
  await login(page, fixtures.hr.username);
  row = await write(page, "/workspace/contents/approve", input(row));
  await login(page, fixtures[info.project.name].username);
  await page.goto(`/documents/${row.id}`);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Sắp hiệu lực", { exact: true }).first(),
  ).toBeVisible();
  const content = await (
    await page.request.get(`/api/v1/documents/${row.id}`)
  ).json();
  expect(content.section_order).toEqual(["A. Kiểm tra", "Z. Chuẩn bị"]);
  expect(content.category_name).toBe("An toàn");
  const v1 = row.version_id;
  row = await write(page, "/workspace/contents/fork", input(row));
  row = await write(
    page,
    "/workspace/contents",
    {
      ...input(row),
      body: { "Bản mới": "Nội dung DEMO v2" },
      section_order: ["Bản mới"],
      effective_at: null,
      change_note: "DEMO · Sửa lần hai",
    },
    "PUT",
  );
  row = await write(page, "/workspace/contents/submit", input(row));
  await login(page, fixtures.hr.username);
  row = await write(page, "/workspace/contents/approve", input(row));
  await login(page, fixtures[info.project.name].username);
  await page.goto(`/documents/${row.id}`);
  if (info.project.name === "mobile")
    await page
      .getByRole("tab", { name: "Lịch sử phiên bản", exact: true })
      .click();
  await expect(
    page.getByText("DEMO · Sửa lần hai", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Xem v1", exact: true }).click();
  if (info.project.name === "mobile")
    await page.getByRole("tab", { name: "Nội dung", exact: true }).click();
  await expect(
    page.getByText("Đang xem bản lưu trữ.", { exact: false }),
  ).toBeVisible();
  const old = await (
    await page.request.get(`/api/v1/documents/${row.id}/versions/${v1}`)
  ).json();
  expect(old.change_note).toBe("DEMO · Ban hành lần đầu");
  const oldImage = page
    .getByRole("img", { name: "logo.jpg", exact: true })
    .first();
  await expect(oldImage).toBeVisible();
  await expect
    .poll(() => oldImage.evaluate((e) => (e as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `${evidence}/document-history-${info.project.name}.png`,
    fullPage: true,
  });
});

test("Bản nháp tri thức: xóa tệp và giữ nội dung đang soạn", async ({
  page,
}, info) => {
  test.skip(!process.env.UI_UAT_FIXTURES, "Cần staging với ClamAV thật.");
  await login(page, "employee");
  const row: Version = await write(page, "/workspace/contents", {
    kind: "ARTICLE",
    title: `DEMO · Xóa tệp ${info.project.name} ${Date.now()}`,
    body: { text: "Nội dung DEMO gốc" },
  });
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const uploaded = await page.request.post(
    `/api/v1/content-versions/${row.version_id}/attachments`,
    {
      headers: {
        "X-CSRF-Token": me.csrf_token,
        Origin: new URL(page.url()).origin,
      },
      multipart: {
        file: {
          name: "remove-demo.jpg",
          mimeType: "image/jpeg",
          buffer: readFileSync("public/images/login-approved/logo.jpg"),
        },
      },
    },
  );
  expect(uploaded.status()).toBe(201);
  const file = await uploaded.json();
  await page.goto(`/knowledge/new?id=${row.id}`);
  if (info.project.name === "mobile")
    await page.getByRole("tab", { name: /Đính kèm/ }).click();
  await page
    .getByRole("button", { name: "Xóa tệp remove-demo.jpg", exact: true })
    .click();
  await expect(
    page.getByText("Đã xóa tệp khỏi bản nháp.", { exact: true }),
  ).toBeVisible();
  expect(
    (
      await page.request.get(`/api/v1/attachments/${file.id}/download`)
    ).status(),
  ).toBe(404);
  const versions = await (
    await page.request.get("/api/v1/workspace/contents")
  ).json();
  expect(
    versions.find((v: Version) => v.version_id === row.version_id).body.text,
  ).toBe("Nội dung DEMO gốc");
});
