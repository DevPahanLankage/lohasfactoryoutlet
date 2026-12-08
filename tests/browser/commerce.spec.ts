import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Page, BrowserContext } from "@playwright/test";
const origin = "http://127.0.0.1:3101",
  fixture = "http://127.0.0.1:54329";
test.beforeEach(async ({ request }) => {
  const result = await request.post(`${fixture}/fixture/storefront`);
  expect(result.ok(), await result.text()).toBe(true);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fixture}/fixture/storefront/clear`);
});
async function enterAccess(page: Page, order: { id: string; code: string }) {
  await page.goto("/orders/access");
  await page.getByLabel("Private order ID").fill(order.id);
  await page.getByLabel("Private access code").fill(order.code);
  await page.getByRole("button", { name: "Open your order" }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${order.id}$`));
}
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
async function accessibility(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}

test("guest bag persists, edits variants/prices and reviews pickup/delivery without an unconfigured payment", async ({
  page,
}) => {
  await page.goto("/products/everyday-cotton-polo");
  await page
    .getByRole("button", { name: "Colour: White", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Size M", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Size M", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add to bag", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Add to bag", exact: true }).click();
  await expect(page.getByText(/Added to your bag at/)).toBeVisible();
  await page.goto("/cart");
  await expect(
    page.getByRole("heading", { name: "Your bag.", exact: true }),
  ).toBeVisible();
  const quantity = page.getByRole("spinbutton");
  await expect(quantity).toHaveValue("1");
  await quantity.fill("2");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(quantity).toHaveValue("2");
  await page.reload();
  await expect(page.getByRole("spinbutton")).toHaveValue("2");
  await page.getByRole("link", { name: "Change colour / size" }).click();
  await page
    .getByRole("button", { name: "Colour: White", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Size L", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Size L", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Replace bag item" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Replace bag item" }).click();
  await expect(page.getByText(/Bag updated at/)).toBeVisible();
  await page.request.post(`${fixture}/fixture/commerce/price`);
  await page.goto("/cart");
  await expect(
    page.getByText("The price has changed. Review the current price below."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Accept current prices" }).click();
  await expect(
    page.getByText("The price has changed. Review the current price below."),
  ).toHaveCount(0);
  await expect(
    page.locator(".order-summary").getByText("LKR 3,600.00", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await accessibility(page);
  await page.screenshot({
    path: "artifacts/phase2c-cart-mobile.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "Review checkout" }).click();
  await expect(
    page.getByRole("heading", { name: "Make it yours." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Online payments coming soon" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Review current total" }).click();
  await expect(
    page.getByText("Enter your full name.", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Full name", { exact: true }).fill("Alex Perera");
  await page.getByLabel("Phone number", { exact: true }).fill("0701581227");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("alex@example.test");
  await page.getByRole("radio", { name: /Islandwide delivery/ }).check();
  await page.getByRole("button", { name: "Review current total" }).click();
  await expect(
    page.getByText("Enter your street address.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
    "Alex Perera",
  );
  await page
    .getByLabel("Address line 1", { exact: true })
    .fill("19 Example Road");
  await page.getByLabel("City", { exact: true }).fill("Kadawatha");
  await page.getByLabel("District", { exact: true }).fill("Gampaha");
  await page.getByRole("button", { name: "Review current total" }).click();
  await expect(
    page.locator(".order-summary").getByText("LKR 400.00", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".order-summary").getByText("LKR 4,000.00", { exact: true }),
  ).toBeVisible();
  await page.getByRole("radio", { name: /Store pickup/ }).check();
  await page.getByRole("button", { name: "Review current total" }).click();
  await expect(
    page
      .locator(".order-summary")
      .getByText("LKR 0.00", { exact: true })
      .last(),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: /I have reviewed/ }).check();
  await expect(
    page.getByRole("button", { name: "Online payments coming soon" }),
  ).toBeDisabled();
  const quote = await page.request.post("/api/commerce/quote", {
    headers: { origin },
    data: { fulfilment: { method: "pickup", district: "" }, code: "" },
  });
  expect(quote.ok()).toBe(true);
  const q = await quote.json();
  const blocked = await page.request.post("/api/commerce/checkout", {
    headers: { origin },
    data: {
      full_name: "Alex Perera",
      phone: "0701581227",
      email: "alex@example.test",
      method: "pickup",
      checkout_key: crypto.randomUUID(),
      quote_key: q.quote_key,
      accept_totals: true,
    },
  });
  expect(blocked.status()).toBe(503);
  expect(
    await (await page.request.get(`${fixture}/fixture/commerce/assert`)).json(),
  ).toEqual({ orders: 0, reservations: 0, invoices: 0 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await accessibility(page);
  await page.screenshot({
    path: "artifacts/phase2c-checkout-mobile.png",
    fullPage: true,
  });
  expect(
    (
      await page.request.post("/api/commerce/cart", {
        headers: { origin: "https://attacker.invalid" },
        data: { action: "remove" },
      })
    ).status(),
  ).toBe(403);
});

test("guest order capability protects confirmation, cancellation and unpaid invoice; success redirect is not proof", async ({
  page,
  request,
}) => {
  const response = await request.post(`${fixture}/fixture/commerce/order`, {
    data: { paid: false },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const order = await response.json();
  await page.goto(`/orders/${order.id}`);
  await expect(
    page.getByRole("heading", { name: "Private order access", exact: true }),
  ).toBeVisible();
  expect((await page.request.get(`/orders/${order.id}/invoice`)).status()).toBe(
    404,
  );
  await enterAccess(page, order);
  await expect(
    page.getByText("Payment: pending", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Download invoice" }),
  ).toHaveCount(0);
  expect((await page.request.get(`/orders/${order.id}/invoice`)).status()).toBe(
    409,
  );
  await page.goto(`/payments/return?order=${order.id}&status=success`);
  await expect(
    page.getByText("Payment: pending", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await accessibility(page);
  await page.screenshot({
    path: "artifacts/phase2c-order-pending.png",
    fullPage: true,
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancel pending order" }).click();
  await expect(
    page.getByText("Payment: failed", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Order cancelled." }),
  ).toBeVisible();
  await expect(page.getByText(/Stock: released/)).toBeVisible();
  expect(
    (
      await page.request.post("/payments/webhooks/fixture_gateway", {
        data: { status: "succeeded" },
      })
    ).status(),
  ).toBe(404);
});

test("paid snapshot invoice, admin fulfilment/settings/notifications and customer denial", async ({
  page,
  request,
  context,
}) => {
  const response = await request.post(`${fixture}/fixture/commerce/order`, {
    data: { paid: true },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const order = await response.json();
  await enterAccess(page, order);
  await expect(page.getByText("Payment: paid", { exact: true })).toBeVisible();
  const invoice = await page.request.get(`/orders/${order.id}/invoice`);
  expect(invoice.status()).toBe(200);
  expect(invoice.headers()["content-type"]).toBe("application/pdf");
  expect((await invoice.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await authenticate(context, "11111111-1111-4111-8111-111111111111");
  await page.goto("/admin/orders");
  await expect(
    page.getByText(order.order_number, { exact: true }).last(),
  ).toBeVisible();
  await page.getByRole("link", { name: "View order", exact: true }).click();
  await expect(
    page.getByText("Checkout fixture customer", { exact: false }).first(),
  ).toBeVisible();
  await page.getByLabel("Next fulfilment status").selectOption("confirmed");
  await page.getByRole("button", { name: "Update fulfilment" }).click();
  await expect(
    page.getByText("Fulfilment: confirmed", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Next fulfilment status").selectOption("processing");
  await page.getByRole("button", { name: "Update fulfilment" }).click();
  await expect(
    page.getByText("Fulfilment: processing", { exact: true }),
  ).toBeVisible();
  await page.goto("/admin/settings");
  await page.getByLabel("Default islandwide delivery fee (LKR)").fill("450.00");
  await page.getByLabel("Reservation duration (seconds, 60–1800)").fill("600");
  await page.getByRole("button", { name: "Add delivery zone" }).click();
  await page.getByLabel("Zone 1 name").fill("Colombo district");
  await page.getByLabel("Zone 1 districts").fill("Colombo");
  await page.getByLabel("Zone 1 fee").fill("250.00");
  await page.getByRole("button", { name: "Save delivery settings" }).click();
  await expect(
    page.getByText("Settings saved. Existing order snapshots are unchanged."),
  ).toBeVisible();
  await page.goto(`/admin/orders/${order.id}`);
  await expect(
    page
      .locator(".order-summary")
      .getByText("LKR 0.00", { exact: true })
      .last(),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "artifacts/phase2c-admin-order.png",
    fullPage: true,
  });
  await page.goto("/admin/orders");
  for (let i = 0; i < 2; i++) {
    await page
      .getByRole("button", { name: "Acknowledge", exact: true })
      .first()
      .click();
    await expect(
      page.getByRole("button", { name: "Acknowledge", exact: true }),
    ).toHaveCount(1 - i);
  }
  await expect(
    page.getByRole("heading", { name: "Order alerts · 0 unread" }),
  ).toBeVisible();
  await authenticate(context, "22222222-2222-4222-8222-222222222222");
  expect((await page.request.get("/admin/api/commerce/orders")).status()).toBe(
    403,
  );
  expect(
    (
      await page.request.post("/admin/api/commerce/status", {
        headers: { origin },
        data: {
          id: order.id,
          status: "completed",
          p_actor_id: "11111111-1111-4111-8111-111111111111",
        },
      })
    ).status(),
  ).toBe(403);
});
