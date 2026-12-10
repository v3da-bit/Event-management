import { test, expect } from "@playwright/test";

// Mail delivery and invitation permissions are tested against real MongoDB in
// the API suite. These deterministic browser tests exercise the email landing,
// authentication handoff and event UI without sending any emails.
const eventId = "123456789012345678901234";
const userId = "123456789012345678901235";
const invitationId = "123456789012345678901236";
const apiPattern = /(?:^http:\/\/localhost:4000\/|\/api\/)/;
const apiPath = (url: string) => new URL(url).pathname.replace(/^\/api(?=\/)/, "");
const event = {
  _id: eventId,
  title: "An invitation to celebrate",
  description: "Dinner and dancing",
  team: "GROOM",
  timezone: "Asia/Kolkata",
  startDate: "2099-02-15T04:30:00Z",
  endDate: "2099-02-15T06:30:00Z",
  reminderMinutes: 60,
  wishlist: [],
  joined: true,
  participantCount: 1,
  syncStatus: "PENDING",
};

test("email invitation survives registration and joins with the existing event experience", async ({
  page,
}) => {
  let signedIn = false;
  let accepted = 0;
  const user = {
    _id: userId,
    fullName: "Invited Bride",
    email: "new@example.com",
    team: "BRIDE",
    googleCalendarConnected: false,
  };
  await page.route(apiPattern, async (route) => {
    const path = apiPath(route.request().url());
    let body: unknown = {};
    let status = 200;
    if (path === "/auth/me") {
      status = signedIn ? 200 : 401;
      body = signedIn ? user : { message: "Sign in" };
    } else if (path === "/auth/refresh") {
      status = 401;
    } else if (path === "/auth/register") {
      expect(route.request().postDataJSON()).toMatchObject({
        email: user.email,
        team: "BRIDE",
      });
      signedIn = true;
      body = user;
    } else if (path === "/invitations/accept") {
      expect(signedIn).toBe(true);
      expect(route.request().postDataJSON()).toEqual({
        token: "email-invitation-token",
      });
      accepted++;
      body = { eventId };
    } else if (path === `/events/${eventId}`) body = event;
    else if (path.endsWith("/participants"))
      body = [{ _id: userId, userId: user, syncStatus: "PENDING" }];
    else if (path.endsWith("/invitations")) body = [];
    else if (path === "/events/reminders") body = { total: 0, items: [] };
    await route.fulfill({
      status,
      json: body,
      headers: {
        "Access-Control-Allow-Origin": "http://localhost:3000",
        "Access-Control-Allow-Credentials": "true",
      },
    });
  });
  await page.goto("/invitations/join#email-invitation-token");
  await expect(
    page.getByRole("link", { name: "Create account and join" }),
  ).toBeVisible();
  expect(accepted).toBe(0);
  await page.getByRole("link", { name: "Create account and join" }).click();
  await page.getByLabel("Full name").fill(user.fullName);
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("InvitationTest123");
  await page.getByLabel("Confirm password").fill("InvitationTest123");
  await page.getByRole("button", { name: "Start planning together" }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventId}$`));
  await expect(
    page.getByRole("heading", { name: "Joined users" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Invited users" }),
  ).toBeVisible();
  await expect(page.getByText("Your seat is saved.")).toBeVisible();
  expect(accepted).toBe(1);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("everafter:event-invitation"),
    ),
  ).toBeNull();
});

test("owning team sends invitations and sees one recipient with a resend cooldown", async ({
  page,
}) => {
  const user = {
    _id: userId,
    fullName: "Event Host",
    email: "host@example.com",
    team: "GROOM",
    googleCalendarConnected: false,
  };
  let sent = 0;
  await page.route(apiPattern, async (route) => {
    const path = apiPath(route.request().url());
    let body: unknown = {};
    if (path === "/auth/me") body = user;
    else if (path === `/events/${eventId}`) body = event;
    else if (path.endsWith("/participants"))
      body = [{ _id: userId, userId: user }];
    else if (path === "/events/reminders") body = { total: 0, items: [] };
    else if (path.endsWith("/invitations")) {
      if (route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toEqual({
          email: "guest@example.com",
        });
        sent++;
        body = { message: "Invitation email sent" };
      } else
        body = sent
          ? [
              {
                _id: invitationId,
                fullName: "Invited guest",
                email: "guest@example.com",
                deliveryStatus: "SENT",
                sendCount: sent,
                resendAvailableAt: new Date(Date.now() + 60000).toISOString(),
              },
            ]
          : [];
    }
    await route.fulfill({
      json: body,
      headers: {
        "Access-Control-Allow-Origin": "http://localhost:3000",
        "Access-Control-Allow-Credentials": "true",
      },
    });
  });
  await page.goto(`/events/${eventId}`);
  await page.getByLabel("Delivery method").selectOption("email");
  await page.getByLabel("Invite by email").fill("guest@example.com");
  await page
    .getByRole("button", { name: "Send invitation", exact: true })
    .click();
  await expect(
    page.getByText("guest@example.com", { exact: true }),
  ).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  expect(sent).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("wrong-account recipient can switch accounts and accept the same invitation", async ({
  page,
}) => {
  let signedIn = true;
  let correct = false;
  const user = { _id: userId, fullName: "Invited guest", email: "guest@example.com", team: "BRIDE" };
  await page.route(apiPattern, async (route) => {
    const path = apiPath(route.request().url());
    let status = 200;
    let body: unknown = {};
    if (path === "/auth/me") {
      status = signedIn ? 200 : 401;
      body = correct ? user : { ...user, _id: invitationId, email: "wrong@example.com" };
    } else if (path === "/auth/logout") signedIn = false;
    else if (path === "/auth/refresh") status = 401;
    else if (path === "/auth/login") {
      signedIn = true; correct = true; body = user;
    } else if (path === "/invitations/accept") {
      status = correct ? 200 : 403;
      body = correct ? { eventId } : { message: "Sign in with the email address that received this invitation" };
    } else if (path === `/events/${eventId}`) body = event;
    else if (path.endsWith("/participants")) body = [{ _id: userId, userId: user }];
    else if (path.endsWith("/invitations")) body = [];
    else if (path === "/events/reminders") body = { total: 0, items: [] };
    await route.fulfill({
      status,
      json: body,
      headers: {
        "Access-Control-Allow-Origin": "http://localhost:3000",
        "Access-Control-Allow-Credentials": "true",
      },
    });
  });
  await page.goto("/invitations/join#email-invitation-token");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Sign in with the email address" }),
  ).toHaveText("Sign in with the email address that received this invitation");
  await expect(
    page.getByRole("button", { name: "Use another account" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Use another account" }).click();
  await expect(page).toHaveURL(/\/login\?next=\/invitations\/join$/);
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("InvitationTest123");
  await page.getByRole("button", { name: "Step into your celebration" }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventId}$`));
});
