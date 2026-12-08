import { test, expect } from "@playwright/test";
import sharp from "sharp";
const admin = "11111111-1111-4111-8111-111111111111";
function token(user: string) {
  return `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub: user, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.fixture`;
}
test("customer cannot open admin; anonymous requests redirect", async ({ page, context }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.post("/admin/api/images")).status()).toBe(401);
  const user = "22222222-2222-4222-8222-222222222222";
  await context.addCookies([
    {
      name: "sb-127-auth-token",
      value: `base64-${Buffer.from(JSON.stringify({ access_token: token(user), refresh_token: "fixture", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: user, email: "customer@example.test" } })).toString("base64url")}`,
      domain: "127.0.0.1",
      path: "/",
    },
  ]);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  expect((await page.request.post("/admin/api/images")).status()).toBe(403);
});
test("admin manages catalogue, images, stock and safe deletion on desktop/mobile", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "sb-127-auth-token",
      value: `base64-${Buffer.from(JSON.stringify({ access_token: token(admin), refresh_token: "fixture", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: admin, email: "admin@example.test" } })).toString("base64url")}`,
      domain: "127.0.0.1",
      path: "/",
    },
  ]);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  expect(
    (
      await page.request.post("/admin/api/images", {
        headers: { origin: "https://other.example.invalid" },
      })
    ).status(),
  ).toBe(403);
  await page.screenshot({ path: "artifacts/admin-overview.png", fullPage: true });
  for (const [path, name] of [
    ["categories", "Clothing"],
    ["brands", "Test label"],
    ["sizes", "M"],
  ]) {
    await page.goto(`/admin/${path}`);
    await page.getByLabel("Name", { exact: true }).fill(name!);
    await page.getByRole("button", { name: /^Create / }).click();
    await expect(page.getByText(name!, { exact: true }).first()).toBeVisible();
  }
  await page.goto("/admin/products/new");
  await page.getByLabel("Product name", { exact: true }).fill("Validation cotton polo");
  await page
    .getByLabel("Description", { exact: true })
    .fill("Manually entered cotton product description.");
  await page.getByLabel("Regular price (LKR)", { exact: true }).fill("2500");
  await page.getByLabel("Sale price (LKR) · optional", { exact: true }).fill("2000");
  await page.getByLabel("Brand", { exact: true }).selectOption({ label: "Test label" });
  await page.getByLabel("Clothing", { exact: true }).check();
  await page.getByRole("button", { name: "+ Add colour", exact: true }).click();
  await page.getByLabel("Colour 1 name").fill("Black");
  await page.getByLabel("M", { exact: true }).check();
  await page.getByLabel("Stock Black M", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Validation cotton polo" })).toBeVisible();
  await page.getByRole("button", { name: "Close preview" }).click();
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]+\?saved=1/);
  await expect(page.getByText("Product saved.", { exact: true })).toBeVisible();
  const png = await sharp({
    create: { width: 200, height: 240, channels: 3, background: "#243b2a" },
  })
    .png()
    .toBuffer();
  await page
    .getByRole("combobox", { name: "Gallery colour", exact: true })
    .selectOption({ label: "Black" });
  await page.getByLabel("Choose images", { exact: true }).setInputFiles([
    { name: "product.png", mimeType: "image/png", buffer: png },
    { name: "detail.png", mimeType: "image/png", buffer: png },
  ]);
  await page.getByRole("button", { name: "Upload selected images" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.getByRole("article").nth(1).getByRole("button", { name: "Set main" }).click();
  await expect(
    page.getByRole("article").nth(1).getByText("Main image", { exact: true }),
  ).toBeVisible();
  await page.getByRole("article").nth(1).getByRole("button", { name: "Move earlier" }).click();
  await expect(
    page.getByRole("article").first().getByText("Main image", { exact: true }),
  ).toBeVisible();
  const replacement = page.waitForResponse(
    (response) =>
      response.url().endsWith("/admin/api/images") && response.request().method() === "POST",
  );
  await page
    .getByRole("article")
    .first()
    .getByLabel("Replace image")
    .setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: png });
  expect((await replacement).ok()).toBe(true);
  await expect(page.getByRole("article").first().getByRole("status")).not.toHaveText("Saving…");
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("article")
    .nth(1)
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByLabel("Product status", { exact: true }).selectOption("active");
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Product status" })).toHaveValue("active");
  await expect(page.getByRole("button", { name: "Save product", exact: true })).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "artifacts/admin-product-editor.png", fullPage: true });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("article").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("article").getByRole("status")).toContainText("Unpublish");
  await page.goto("/admin/inventory");
  await expect(page.getByText("Validation cotton polo", { exact: true })).toBeVisible();
  await page.getByLabel("Stock for Validation cotton polo Black M").fill("0");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("table").getByText("Out of stock", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Administration" })).toBeVisible();
  await page.getByRole("link", { name: "Products", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.screenshot({ path: "artifacts/admin-mobile.png", fullPage: true });
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete product safely" }).click();
  await expect(page).toHaveURL(/notice=deleted/);
  const cleanup = await page.request.get("http://127.0.0.1:54329/fixture/assert");
  await expect(await cleanup.json()).toEqual({ products: 0, jobs: 0, objects: 0 });
});
