import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import sharp from "sharp";
const fixture = "http://127.0.0.1:54329",
  origin = "http://127.0.0.1:3101",
  admin = "11111111-1111-4111-8111-111111111111",
  customer = "22222222-2222-4222-8222-222222222222";
async function authenticate(context: BrowserContext, id: string) {
  const token = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub: id, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.fixture`;
  await context.addCookies([
    {
      name: "sb-127-auth-token",
      value: `base64-${Buffer.from(JSON.stringify({ access_token: token, refresh_token: "fixture", expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id, email: "fixture@example.test" } })).toString("base64url")}`,
      domain: "127.0.0.1",
      path: "/",
    },
  ]);
}
async function accessible(page: Page) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    r.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
test.beforeEach(async ({ request }) => {
  const r = await request.post(`${fixture}/fixture/storefront`);
  expect(r.ok(), await r.text()).toBe(true);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fixture}/fixture/storefront/clear`);
});

test("promotion editor creates, previews, edits and deactivates authoritative offers", async ({
  page,
  context,
}) => {
  await authenticate(context, admin);
  await page.goto("/admin/promotions");
  await page
    .getByRole("button", { name: "Create promotion", exact: true })
    .click();
  await page
    .getByLabel("Promotion name", { exact: true })
    .fill("December edit");
  await page.getByLabel("Promotion code", { exact: true }).fill("DECEMBER");
  // Fixture rows share one rollback transaction; choose an already-started offer.
  await page
    .getByLabel("Starts at (Sri Lanka)", { exact: true })
    .fill(
      new Date(Date.now() - 86400000)
        .toLocaleString("sv-SE", { timeZone: "Asia/Colombo" })
        .slice(0, 16)
        .replace(" ", "T"),
    );
  await page
    .getByLabel("Description", { exact: true })
    .fill("A defined saving on eligible pieces.");
  await page.getByLabel("Percentage discount", { exact: true }).fill("101");
  await page.getByLabel("Promotion active", { exact: true }).check();
  await page
    .getByRole("button", { name: "Save promotion", exact: true })
    .click();
  await expect(
    page.getByText("Percentage must be greater than zero and at most 100."),
  ).toBeVisible();
  await expect(page.getByLabel("Promotion name", { exact: true })).toHaveValue(
    "December edit",
  );
  await page.getByLabel("Percentage discount", { exact: true }).fill("15");
  await page
    .getByRole("button", { name: "Save promotion", exact: true })
    .click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page.goto("/offers");
  await expect(
    page.getByRole("heading", { name: "December edit", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("15.00% off eligible items", { exact: false }),
  ).toBeVisible();
  await accessible(page);
  await page.goto("/admin/promotions");
  await page
    .getByRole("button", { name: "Edit December edit", exact: true })
    .click();
  await page.getByLabel("Percentage discount", { exact: true }).fill("20");
  await page
    .getByRole("button", { name: "Save promotion", exact: true })
    .click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page
    .getByRole("button", { name: "Edit December edit", exact: true })
    .click();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Deactivate promotion", exact: true })
    .click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page.goto("/offers");
  await expect(
    page.getByRole("heading", { name: "No current promotions.", exact: true }),
  ).toBeVisible();
});

test("homepage sections publish edits, curated selection, ordering and visibility without deployment", async ({
  page,
  context,
}) => {
  await authenticate(context, admin);
  await page.goto("/admin/homepage");
  await page
    .getByRole("button", {
      name: "Customize existing homepage sections",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("Existing homepage collections are ready to customize.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Edit New to the edit", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Create section", exact: true })
    .click();
  await page.getByLabel("Section key", { exact: true }).fill("a-store-note");
  await page
    .getByLabel("Section title", { exact: true })
    .fill("A note from LOHAS");
  await page.getByLabel("Section type", { exact: true }).selectOption("text");
  await page
    .getByLabel("Section description", { exact: true })
    .fill("New store-supplied copy appears immediately.");
  await page.getByRole("button", { name: "Save section", exact: true }).click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page
    .getByRole("button", { name: "Create section", exact: true })
    .click();
  await page.getByLabel("Section key", { exact: true }).fill("curated-edit");
  await page
    .getByLabel("Section title", { exact: true })
    .fill("Our chosen pieces");
  await page.getByLabel("Display limit (1–12)", { exact: true }).fill("1");
  await page
    .getByRole("group", { name: /Curated products/ })
    .getByRole("checkbox", { name: "Everyday cotton polo", exact: true })
    .check();
  await page.getByRole("button", { name: "Save section", exact: true }).click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page
    .getByRole("button", { name: "Move Our chosen pieces up", exact: true })
    .click();
  await expect(page.getByText("Order saved.")).toBeVisible();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Our chosen pieces", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("New store-supplied copy appears immediately.", {
      exact: true,
    }),
  ).toBeVisible();
  const titles = await page.locator("main h2").allTextContents();
  expect(titles.indexOf("Our chosen pieces")).toBeLessThan(
    titles.indexOf("A note from LOHAS"),
  );
  await page.screenshot({
    path: "artifacts/phase2d-homepage.png",
    fullPage: true,
  });
  await page.goto("/admin/homepage");
  await page
    .getByRole("button", { name: "Edit Our chosen pieces", exact: true })
    .click();
  await page.getByLabel("Section visible", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Save section", exact: true }).click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Our chosen pieces", exact: true }),
  ).toHaveCount(0);
});

test("banner upload/replace/delete preserves private media, scheduling and validation", async ({
  page,
  context,
}) => {
  await authenticate(context, admin);
  await page.goto("/admin/banners");
  await page
    .getByRole("button", { name: "Create banner", exact: true })
    .click();
  await page
    .getByLabel("Banner title", { exact: true })
    .fill("A seasonal note");
  await page
    .getByLabel("Banner supporting text", { exact: true })
    .fill("An editorial campaign from the store.");
  await page
    .getByLabel("Image alternative text", { exact: true })
    .fill("A neutral textile detail");
  await page.getByRole("button", { name: "Save banner", exact: true }).click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page
    .getByRole("button", { name: "Edit A seasonal note", exact: true })
    .click();
  await page.getByLabel("Banner active", { exact: true }).check();
  await page.getByRole("button", { name: "Save banner", exact: true }).click();
  await expect(
    page.getByText("Upload an image before activating this banner."),
  ).toBeVisible();
  const invalid = await page.request.post("/admin/api/store/upload", {
    headers: { origin },
    multipart: {
      id: crypto.randomUUID(),
      image: {
        name: "bad.png",
        mimeType: "image/png",
        buffer: Buffer.from("not an image"),
      },
    },
  });
  expect(invalid.status()).toBe(400);
  const png = await sharp({
    create: { width: 120, height: 80, channels: 3, background: "#9b8f79" },
  })
    .png()
    .toBuffer();
  await page
    .getByLabel("Upload or replace banner image", { exact: true })
    .setInputFiles({
      name: "campaign.png",
      mimeType: "image/png",
      buffer: png,
    });
  await expect(page.locator(".management-preview img")).toBeVisible();
  await page.getByRole("button", { name: "Save banner", exact: true }).click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A seasonal note", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("An editorial campaign from the store.", { exact: true }),
  ).toBeVisible();
  const bannerImage = page.locator('img[alt="A neutral textile detail"]');
  await expect(bannerImage).toBeVisible();
  await bannerImage.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      bannerImage.evaluate((e) => (e as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.goto("/admin/banners");
  await page
    .getByRole("button", { name: "Edit A seasonal note", exact: true })
    .click();
  const replacement = await sharp({
    create: { width: 180, height: 90, channels: 3, background: "#605f57" },
  })
    .png()
    .toBuffer();
  const uploaded = page.waitForResponse((r) =>
    r.url().endsWith("/admin/api/store/upload"),
  );
  await page
    .getByLabel("Upload or replace banner image", { exact: true })
    .setInputFiles({
      name: "replacement.png",
      mimeType: "image/png",
      buffer: replacement,
    });
  expect((await uploaded).ok()).toBe(true);
  await expect(
    page.getByText("Uploading and validating image…", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByLabel("Destination path", { exact: true })
    .fill("https://evil.invalid");
  await page.getByRole("button", { name: "Save banner", exact: true }).click();
  await expect(page.getByText(/Use a local path/)).toBeVisible();
  await page.getByLabel("Destination path", { exact: true }).fill("/shop");
  await page
    .getByLabel("Banner starts at (Sri Lanka, optional)", { exact: true })
    .fill("2035-01-01T09:00");
  await page
    .getByLabel("Banner ends at (Sri Lanka, optional)", { exact: true })
    .fill("2035-01-02T17:00");
  await page.getByRole("button", { name: "Save banner", exact: true }).click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A seasonal note", exact: true }),
  ).toHaveCount(0);
  await page.goto("/admin/banners");
  await page
    .getByRole("button", { name: "Edit A seasonal note", exact: true })
    .click();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Delete banner", exact: true })
    .click();
  await expect(page.getByText("Deleted successfully.")).toBeVisible();
});

test("business settings persist and public contact/about use current optional values safely on mobile", async ({
  page,
  context,
}) => {
  await authenticate(context, admin);
  await page.goto("/admin/settings");
  await page
    .getByLabel("Store name", { exact: true })
    .fill("LOHAS updated store");
  await page
    .getByLabel("About page title (optional)", { exact: true })
    .fill("Our everyday edit");
  await page
    .getByLabel("About page content (plain text)", { exact: true })
    .fill("Business-supplied words, without invented sourcing claims.");
  await page
    .getByLabel("Contact page title (optional)", { exact: true })
    .fill("Visit the current edit");
  await page
    .getByLabel("Contact page content (plain text)", { exact: true })
    .fill("Call the store to plan your visit.");
  await page
    .getByLabel("monday opening status", { exact: true })
    .selectOption("open");
  await page.getByLabel("monday opens", { exact: true }).fill("09:00");
  await page.getByLabel("monday closes", { exact: true }).fill("17:00");
  await page
    .getByLabel("Instagram URL (optional)", { exact: true })
    .fill("https://www.instagram.com/lohas/");
  await page
    .getByRole("button", { name: "Save business details", exact: true })
    .click();
  await expect(page.getByText(/Saved successfully/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Store name", { exact: true })).toHaveValue(
    "LOHAS updated store",
  );
  await page.goto("/about");
  await expect(
    page.getByRole("heading", { name: "Our everyday edit", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Business-supplied words, without invented sourcing claims.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.goto("/contact");
  await expect(
    page.getByRole("heading", { name: "Visit the current edit", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Call the store to plan your visit.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("09:00–17:00", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Contact us to confirm", { exact: true }),
  ).toHaveCount(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await accessible(page);
  await page.screenshot({
    path: "artifacts/phase2d-contact-mobile.png",
    fullPage: true,
  });
  await authenticate(context, customer);
  expect((await page.request.get("/admin/api/store/data")).status()).toBe(403);
  expect(
    (
      await page.request.post("/admin/api/store/settings", {
        headers: { origin },
        data: { payload: { business_name: "Spoof" } },
      })
    ).status(),
  ).toBe(403);
});

test("management editors remain accessible and usable with a keyboard at mobile width", async ({
  page,
  context,
}) => {
  await authenticate(context, admin);
  for (const [route, create] of [
    ["promotions", "Create promotion"],
    ["homepage", "Create section"],
    ["banners", "Create banner"],
  ] as const) {
    await page.goto(`/admin/${route}`);
    await page.getByRole("button", { name: create, exact: true }).click();
    await accessible(page);
  }
  await page.goto("/admin/settings");
  await expect(page.getByLabel("Store name", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.getByLabel("Store name", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Store phone", { exact: true })).toBeFocused();
  await accessible(page);
  await page.screenshot({
    path: "artifacts/phase2d-admin-settings-mobile.png",
    fullPage: true,
  });
});

test("registration, login bag restoration, profile persistence, owned history/invoice and logout", async ({
  page,
  request,
  context,
}) => {
  await page.goto("/register?next=/account");
  await page
    .getByLabel("Full name", { exact: true })
    .fill("New fixture customer");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("new-customer@example.test");
  await page
    .getByLabel("Password (at least 12 characters)", { exact: true })
    .fill("fixture-password-long");
  await page.getByRole("button", { name: /Create account/ }).click();
  await expect(
    page.getByText(
      "Check your email to confirm the account, then return to your bag.",
    ),
  ).toBeVisible();
  await page.goto("/products/everyday-cotton-polo");
  await page
    .getByRole("button", { name: "Colour: White", exact: true })
    .click();
  await page.getByRole("button", { name: "Size M", exact: true }).click();
  await page.getByRole("button", { name: "Add to bag", exact: true }).click();
  await expect(page.getByText(/Added to your bag at/)).toBeVisible();
  await page.goto("/login?next=/cart");
  await page.getByLabel("Email", { exact: true }).fill("customer@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("fixture-password-long");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("spinbutton")).toHaveValue("1");
  await page.goto("/account");
  await expect(
    page.getByText("You have no account orders yet.", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Profile full name", { exact: true })
    .fill("Alex Customer");
  await page
    .getByLabel("Profile phone number", { exact: true })
    .fill("0701581227");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByLabel("Profile full name", { exact: true }),
  ).toHaveValue("Alex Customer");
  const ownResponse = await request.post(`${fixture}/fixture/commerce/order`, {
    data: { account: true, paid: true },
  });
  expect(ownResponse.ok(), await ownResponse.text()).toBe(true);
  const own = await ownResponse.json();
  await page.reload();
  await expect(
    page.getByRole("link", { name: own.order_number, exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: own.order_number, exact: true }).click();
  await expect(page.getByText("Payment: paid", { exact: true })).toBeVisible();
  expect((await page.request.get(`/orders/${own.id}/invoice`)).status()).toBe(
    200,
  );
  // The fixture exposes the administrator's account as a different customer identity.
  await authenticate(context, admin);
  expect((await page.request.get(`/orders/${own.id}/invoice`)).status()).toBe(
    404,
  );
  await page.goto("/account");
  await expect(
    page.getByRole("link", { name: own.order_number, exact: true }),
  ).toHaveCount(0);
  await authenticate(context, customer);
  await page.goto("/account");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await accessible(page);
  await page.screenshot({
    path: "artifacts/phase2d-account-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get(`/orders/${own.id}/invoice`)).status()).toBe(
    404,
  );
});
