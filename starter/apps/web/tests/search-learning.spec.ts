import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const evidence = process.env.UI_EVIDENCE_DIR || "../../../docs/reports/sprint1";
test.use({ actionTimeout: 10000 });
type Version = { id: string; version_id: string; revision: number };
async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.UI_DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator("h1")).toContainText("Chào anh/chị");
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
const contentInput = (v: Version) => ({
  content_id: v.id,
  version_id: v.version_id,
  revision: v.revision,
});
const courseInput = (v: Version) => ({
  course_id: v.id,
  version_id: v.version_id,
  revision: v.revision,
});
async function screenshot(page: Page, name: string) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: `${evidence}/${name}.png`, fullPage: true });
}

test("Tìm không dấu theo thẻ, thiết bị và phân trang trên máy chủ", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  test.skip(!process.env.UI_UAT_FIXTURES, "Cần fixture DEMO riêng.");
  const fixtures = JSON.parse(
    readFileSync(process.env.UI_UAT_FIXTURES!, "utf8"),
  );
  const username = fixtures[info.project.name].username;
  const suffix = `${info.project.name}-${Date.now()}`;
  const tagName = `DEMO-${suffix}`;
  await login(page, "admin");
  await page.goto("/admin/taxonomy");
  await page.getByLabel("Tên thẻ", { exact: true }).fill(tagName);
  await page.route(
    "**/api/v1/taxonomy",
    (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { message: "DEMO · Chưa tải lại được danh mục" },
        }),
      }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Thêm thẻ", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Đã lưu danh mục nhưng chưa tải lại được danh sách",
  );
  await page
    .getByRole("button", { name: "Tải lại danh mục", exact: true })
    .click();
  await expect(
    page.getByRole("listitem").filter({ hasText: tagName }),
  ).toBeVisible();
  await page
    .getByLabel("Tìm thẻ nội dung", { exact: true })
    .fill("zzzz-khong-co-the-99999");
  await expect(
    page.getByText("Không tìm thấy thẻ", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Xóa tìm kiếm thẻ", exact: true })
    .click();
  await page.getByRole("tab", { name: /Thiết bị \/ máy/ }).click();
  await page.getByLabel("Mã thiết bị", { exact: true }).fill(tagName);
  await page.getByLabel("Tên thiết bị", { exact: true }).fill("Máy DEMO");
  await page
    .getByRole("button", { name: "Thêm thiết bị", exact: true })
    .click();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: "Máy DEMO" })
      .filter({ hasText: tagName }),
  ).toBeVisible();
  await page.getByLabel("Tìm thiết bị quản lý", { exact: true }).fill(tagName);
  await page.getByLabel("Lọc công đoạn thiết bị").selectOption("assigned");
  await expect(
    page.getByText("Không tìm thấy thiết bị", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Lọc công đoạn thiết bị").selectOption("shared");
  await page
    .getByLabel("Tìm thiết bị quản lý", { exact: true })
    .fill("may demo");
  await expect(
    page.getByRole("listitem").filter({ hasText: tagName }),
  ).toBeVisible();
  const taxonomy = await (await page.request.get("/api/v1/taxonomy")).json();
  const tag = taxonomy.tags.find(
    (t: { label: string }) => t.label === tagName,
  ).id;
  const equipment = taxonomy.equipment.find(
    (e: { code: string }) => e.code === tagName.toUpperCase(),
  ).id;
  await login(page, username);
  await page.goto("/admin/taxonomy");
  await expect(
    page.getByRole("heading", {
      name: "Bạn không có quyền quản trị danh mục.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Thêm thẻ", exact: true }),
  ).toHaveCount(0);
  const processes = await (await page.request.get("/api/v1/processes")).json();
  const processId = processes[0].id;
  const title = `DEMO Lệch màu ${suffix}`;
  let row: Version = await write(page, "/workspace/contents", {
    kind: "ARTICLE",
    title,
    process_id: processId,
    body: { text: "Kiến thức DEMO" },
  });
  await page.goto(`/workspace?id=${row.id}`);
  await page
    .getByLabel("Thiết bị áp dụng", { exact: true })
    .selectOption(equipment);
  await page.getByLabel(tagName, { exact: true }).check();
  await page
    .getByRole("button", { name: "Lưu chỉnh sửa", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu thay đổi" }),
  ).toBeVisible();
  row = (
    await (await page.request.get("/api/v1/workspace/contents")).json()
  ).find((v: Version) => v.version_id === row.version_id);
  const rows: Version[] = [
    await write(page, "/workspace/contents/submit", contentInput(row)),
  ];
  for (let i = 1; i < 9; i++) {
    let v = await write(page, "/workspace/contents", {
      kind: "ARTICLE",
      title: `${title} ${i}`,
      body: { text: "Kiến thức DEMO" },
    });
    v = await write(
      page,
      "/workspace/contents",
      {
        ...contentInput(v),
        body: { text: "Kiến thức DEMO" },
        process_id: processId,
        equipment_id: equipment,
        tag_ids: [tag],
      },
      "PUT",
    );
    rows.push(await write(page, "/workspace/contents/submit", contentInput(v)));
  }
  await login(page, "head");
  for (const v of rows)
    await write(page, "/workspace/contents/approve", contentInput(v));
  await login(page, username);
  await page.goto(`/knowledge?q=${encodeURIComponent(`lech mau ${suffix}`)}`);
  await page
    .getByLabel("Lọc thiết bị", { exact: true })
    .selectOption(equipment);
  const response = page.waitForResponse(
    (r) =>
      r.url().includes("/api/v1/library?") && r.url().includes(`tagId=${tag}`),
  );
  await page.getByLabel("Lọc thẻ", { exact: true }).selectOption(tag);
  const result = await (await response).json();
  expect(result.total).toBe(9);
  expect(result.items).toHaveLength(8);
  const list = page.getByRole("list", {
    name: "Danh sách kết quả",
    exact: true,
  });
  await expect(list.getByRole("listitem")).toHaveCount(8);
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("Trang 2/2", { exact: true })).toBeVisible();
  await screenshot(page, `search-server-${info.project.name}`);
});

// A valid, blank one-page PDF: normalization and antivirus run against real PDF bytes.
function demoPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>",
  ];
  let text = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(text));
    text += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const start = Buffer.byteLength(text);
  text +=
    "xref\n0 4\n0000000000 65535 f \n" +
    offsets
      .slice(1)
      .map((n) => `${String(n).padStart(10, "0")} 00000 n \n`)
      .join("");
  return Buffer.from(
    text + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`,
  );
}

test("Đào tạo: học liệu, thời lượng, lịch mở học và chứng nhận sau khi thi đạt", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  test.skip(!process.env.UI_UAT_FIXTURES, "Cần fixture DEMO riêng.");
  const fixtures = JSON.parse(
    readFileSync(process.env.UI_UAT_FIXTURES!, "utf8"),
  );
  const member = fixtures[info.project.name];
  const title = `DEMO · Học đa phương tiện ${info.project.name} ${Date.now()}`;
  await login(page, member.username);
  let row: Version = await write(page, "/workspace/courses", { title });
  row = await write(
    page,
    "/workspace/courses",
    {
      ...courseInput(row),
      pass_score: 70,
      max_attempts: 2,
      lessons: [
        {
          title: "Bài thao tác DEMO",
          body: { text: "Chỉ sử dụng hướng dẫn đã được duyệt." },
          duration_minutes: 5,
        },
      ],
      questions: [
        {
          question: "Dùng tài liệu nào?",
          options: [
            { answer_text: "Hướng dẫn đã được duyệt", is_correct: true },
            { answer_text: "Bản thử nghiệm", is_correct: false },
          ],
        },
      ],
    },
    "PUT",
  );
  await page.route("**/api/v1/workspace/courses/progress", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        error: { message: "DEMO · Chưa tải được tiến độ đào tạo" },
      }),
    }),
  );
  await page.goto("/learning/manage");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "DEMO · Chưa tải được tiến độ đào tạo",
  );
  await page
    .getByLabel("Tìm khóa quản lý", { exact: true })
    .fill(title.replace("Học đa phương tiện", "hoc da phuong tien"));
  await page.unroute("**/api/v1/workspace/courses/progress");
  await page
    .getByRole("button", { name: "Tải lại tiến độ và người học", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByRole("tab", { name: /Tiến độ đào tạo/ }),
  ).not.toContainText("—");
  await page.getByLabel("Lọc trạng thái khóa quản lý").selectOption("APPROVED");
  await expect(
    page.getByText("Không tìm thấy khóa học", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Lọc trạng thái khóa quản lý").selectOption("DRAFT");
  await page
    .getByRole("button")
    .filter({ has: page.locator("strong", { hasText: title }) })
    .click();
  await page.getByLabel("Thời lượng bài 1", { exact: true }).fill("8");
  await page
    .getByLabel("Link YouTube bài 1", { exact: true })
    .fill("https://youtu.be/bTqVqk7FSmY");
  await page.getByRole("button", { name: "Lưu khóa học", exact: true }).click();
  const upload = page.getByLabel(/^Tải học liệu /);
  await expect(upload).toBeEnabled();
  await upload.setInputFiles("public/images/login-approved/logo.jpg");
  await expect(
    page.getByRole("link", { name: "Tải logo.jpg", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await expect(upload).toBeEnabled();
  await upload.setInputFiles({
    name: "demo.pdf",
    mimeType: "application/pdf",
    buffer: demoPdf(),
  });
  await expect(
    page.getByRole("link", { name: "Tải demo.pdf", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await expect(upload).toBeEnabled();
  await upload.setInputFiles("tests/fixtures/demo.webm");
  await expect(
    page.getByRole("link", { name: "Tải demo.webm", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await expect(upload).toBeEnabled();
  await screenshot(page, `training-editor-${info.project.name}`);
  row = (
    await (await page.request.get("/api/v1/workspace/courses")).json()
  ).find((v: Version) => v.version_id === row.version_id);
  row = await write(page, "/workspace/courses/submit", courseInput(row));
  await login(page, "head");
  row = await write(page, "/workspace/courses/approve", courseInput(row));
  await page.goto("/learning/manage");
  await page.getByLabel("Tìm khóa quản lý", { exact: true }).fill(title);
  await page
    .getByRole("button")
    .filter({ has: page.locator("strong", { hasText: title }) })
    .click();
  await page.getByRole("tab", { name: "Giao khóa học", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Người học hoặc bộ phận", exact: true })
    .selectOption(fixtures.api.user_id);
  await page.getByLabel("Mở học từ", { exact: true }).fill("2099-01-01T08:00");
  await page
    .getByRole("button", { name: "Giao khóa đã ban hành", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu" }),
  ).toBeVisible();
  await write(page, "/workspace/courses/assign", {
    ...courseInput(row),
    user_id: member.user_id,
  });
  await login(page, fixtures.api.username);
  const future = (
    await (await page.request.get("/api/v1/my/learning")).json()
  ).find((a: { title: string }) => a.title === title);
  await page.goto(`/learning/${future.id}`);
  await expect(
    page.getByText(
      "Chưa đến lịch mở học. Nội dung và tiến độ sẽ mở theo lịch.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: "logo.jpg" })).toHaveCount(0);
  const youtubePlayer = page.locator('iframe[title^="Video YouTube"]');
  await expect(youtubePlayer).toHaveCount(0);
  await login(page, member.username);
  const assignment = (
    await (await page.request.get("/api/v1/my/learning")).json()
  ).find((a: { title: string }) => a.title === title);
  await page.route("https://www.youtube-nocookie.com/embed/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<p>Video YouTube DEMO</p>",
    }),
  );
  await page.goto(`/learning/${assignment.id}`);
  await expect(youtubePlayer).toHaveAttribute(
    "src",
    "https://www.youtube-nocookie.com/embed/bTqVqk7FSmY?playsinline=1",
  );
  await expect(youtubePlayer).toBeVisible();
  await expect(
    page.getByText("Thời lượng dự kiến: 8 phút.", { exact: true }),
  ).toBeVisible();
  const image = page.getByRole("img", { name: "logo.jpg", exact: true });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((e) => (e as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(
    page.getByRole("link", { name: "Tải demo.pdf", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.locator("video").evaluate((e) => (e as HTMLVideoElement).readyState),
    )
    .toBeGreaterThanOrEqual(1);
  await page
    .getByRole("button", { name: "Tôi đã hoàn thành bài học này", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Bắt đầu kiểm tra", exact: true })
    .click();
  await page.getByLabel("Hướng dẫn đã được duyệt", { exact: true }).check();
  await page
    .getByRole("button", { name: "Nộp bài kiểm tra", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Nhận chứng nhận hoàn thành", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Chứng nhận hoàn thành", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Phiên bản 1 · Điểm: 100%", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "In / Lưu PDF", exact: true }),
  ).toBeVisible();
  await screenshot(page, `training-certificate-${info.project.name}`);
  if (info.project.name === "desktop") {
    await page.emulateMedia({ media: "print" });
    await expect(
      page.getByRole("button", { name: "In / Lưu PDF", exact: true }),
    ).toBeHidden();
    await page.pdf({
      path: `${evidence}/training-certificate.pdf`,
      format: "A4",
      landscape: true,
      printBackground: true,
      preferCSSPageSize: true,
    });
  }
});
