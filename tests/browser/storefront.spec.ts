import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFile } from "node:fs/promises";
let fixture: {
  images: { id: string }[];
  activeBanner: string;
  expiredBanner: string;
};
test.beforeAll(async ({ request }) => {
  const response = await request.post(
    "http://127.0.0.1:54329/fixture/storefront",
  );
  const data = await response.json();
  expect(response.ok(), JSON.stringify(data)).toBe(true);
  fixture = data;
});
test.afterAll(async ({ request }) => {
  await request.post("http://127.0.0.1:54329/fixture/storefront/clear");
});

test("storefront discovers published products, filters and supports accessible colour/size enquiries", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await expect(
    page.getByRole("heading", { name: "Less ordinary. More you." }),
  ).toBeVisible();
  await expect(page.getByText("Secret draft jacket")).toHaveCount(0);
  await page.screenshot({
    path: "artifacts/storefront-home-desktop.png",
    fullPage: true,
  });
  await page.goto("/categories/clothing");
  await expect(
    page.getByRole("heading", { name: "Clothing", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Everyday cotton polo" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Everyday wallet" }),
  ).toHaveCount(0);
  await page.getByLabel("Colour", { exact: true }).selectOption("White");
  await page.getByLabel("Size", { exact: true }).selectOption("L");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByRole("heading", { name: "Everyday cotton polo" }),
  ).toBeVisible();
  await page.goto("/shop?search=nonexistent");
  await expect(
    page.getByRole("heading", { name: "Nothing quite matches. Yet." }),
  ).toBeVisible();
  await page.goto("/brands/fixture-label");
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.goto("/products/everyday-cotton-polo");
  await expect(
    page.getByRole("heading", { name: "Everyday cotton polo", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Size S", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Size M, out of stock", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Size S", exact: true }).click();
  await expect(
    page.getByText("Only 1 available!", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Size S", exact: true }).click();
  await expect(
    page.getByText("Only 1 available!", { exact: true }),
  ).toBeVisible();
  const enquiry = page.getByRole("link", { name: "Enquire via WhatsApp" });
  await expect(enquiry).toBeVisible();
  const url = new URL((await enquiry.getAttribute("href"))!);
  expect(url.hostname).toBe("wa.me");
  expect(url.searchParams.get("text")).toContain(
    "Colour: Black. Size: S. Price: LKR 2,000.00.",
  );
  await page
    .getByRole("button", { name: "Open full-screen product image" })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Colour: White", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Size L", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Size S", exact: true }),
  ).toHaveCount(0);
  await expect(enquiry).toHaveCount(0);
  await expect(
    page
      .getByRole("button", { name: "Open full-screen product image" })
      .getByRole("img"),
  ).toHaveAttribute("alt", "White polo front");
  await page.getByRole("button", { name: "Size L", exact: true }).click();
  await expect(page.getByText("2 available", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "artifacts/storefront-product-desktop.png",
    fullPage: true,
  });
  for (const width of [390, 360, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect
    .poll(() =>
      page
        .locator(".gallery-main img")
        .evaluate((e) => getComputedStyle(e).animationName),
    )
    .toBe("none");
  await page.screenshot({
    path: "artifacts/storefront-product-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Store navigation" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("navigation", { name: "Store navigation" }),
  ).not.toBeVisible();
  await page.goto("/");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "artifacts/storefront-home-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open search", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button",{name:"Open search",exact:true})).toBeFocused();
  await page.getByRole("button",{name:"Open search",exact:true}).click();
  await expect(
    page.getByRole("textbox", { name: "Search the catalogue" }),
  ).toBeFocused();
  await page
    .getByRole("textbox", { name: "Search the catalogue" })
    .fill("cotton");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.goto("/cart");
  await expect(
    page.getByRole("heading", { name: "Your bag.",exact:true }),
  ).toBeVisible();
  for (const path of ["/about", "/contact", "/brands"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
  }
});

test("storefront passes automated WCAG checks on desktop and mobile", async ({
  page,
}) => {
  const violations = [];
  for (const [path, width] of [
    ["/", 1440],
    ["/shop", 1440],
    ["/products/everyday-cotton-polo", 390],
    ["/contact", 390],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    if (path.startsWith("/products"))
      await expect(
        page.getByRole("button", { name: "Size S", exact: true }),
      ).toBeEnabled();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    violations.push(
      ...result.violations.map((v) => ({
        path,
        width,
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    );
  }
  await writeFile(
    "artifacts/storefront-accessibility.json",
    JSON.stringify(violations, null, 2),
  );
  expect(violations).toEqual([]);
});

test("private image proxy rejects drafts, arbitrary paths and expired banners; stock refresh invalidates a selection", async ({
  page,
  request,
}) => {
  const image = fixture.images[0]!.id;
  const valid = await request.get(`/media/product/${image}?w=320`);
  expect(valid.status()).toBe(200);
  expect(valid.headers()["content-type"]).toBe("image/webp");
  expect(valid.headers()["cache-control"]).toContain("no-store");
  for (const path of [
    `/media/product/${fixture.images[3]!.id}`,
    `/media/banner/${fixture.expiredBanner}`,
    `/media/product/${image}?path=invoices/private.pdf`,
    `/media/product/${image}?w=99999`,
    "/media/product/..%2Fprivate",
  ]) {
    expect((await request.get(path)).status()).toBe(404);
  }
  expect(
    (await request.get(`/media/banner/${fixture.activeBanner}`)).status(),
  ).toBe(200);
  // Next streaming pages can already have sent HTTP 200 before notFound().
  // Assert the missing-product UI and absent content; JSON/media APIs must 404.
  await page.goto("/products/secret-draft-jacket");
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await expect(page.getByText("Private description")).toHaveCount(0);
  expect(
    (
      await request.get("/api/catalogue/availability/secret-draft-jacket")
    ).status(),
  ).toBe(404);
  await page.goto("/products/everyday-cotton-polo");
  await expect(
    page.getByRole("button", { name: "Size S", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Size S", exact: true }).click();
  await expect(
    page.getByText("Only 1 available!", { exact: true }),
  ).toBeVisible();
  await request.post("http://127.0.0.1:54329/fixture/storefront/stock");
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(
    page.getByRole("button", { name: "Size S, out of stock", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "Enquire via WhatsApp" }),
  ).toHaveCount(0);
  await request.post("http://127.0.0.1:54329/fixture/storefront/unpublish");
  expect((await request.get(`/media/product/${image}?w=320`)).status()).toBe(
    404,
  );
  expect(
    (
      await request.get("/api/catalogue/availability/everyday-cotton-polo")
    ).status(),
  ).toBe(404);
});
