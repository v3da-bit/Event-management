import { test, expect } from "@playwright/test";

const eventId = "123456789012345678901234";
const invitationId = "123456789012345678901235";
const userId = "123456789012345678901236";
const apiPattern = /(?:^http:\/\/localhost:4000\/|\/api\/)/;
const event = {
  _id: eventId,
  title: "Dinner with everyone",
  description: "An evening together",
  team: "GROOM",
  startDate: "2099-02-15T04:30:00Z",
  endDate: "2099-02-15T06:30:00Z",
  timezone: "Asia/Kolkata",
  location: "Garden venue",
  wishlist: [],
  joined: false,
  participantCount: 1,
  reminderMinutes: 60,
};

test("host sends an in-app invitation without requesting email delivery", async ({
  page,
}) => {
  let sent = 0;
  const user = {
    _id: userId,
    fullName: "Host",
    email: "host@example.com",
    team: "GROOM",
  };
  await page.route(apiPattern, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      /^\/api(?=\/)/,
      "",
    );
    let body: unknown = {};
    if (path === "/auth/me") body = user;
    else if (path === `/events/${eventId}`) body = event;
    else if (path.endsWith("/participants")) body = [];
    else if (path === "/events/reminders") body = { total: 0, items: [] };
    else if (path === `/events/${eventId}/invitations/in-app`) {
      expect(route.request().method()).toBe("POST");
      expect(route.request().postDataJSON()).toEqual({
        email: "guest@example.com",
      });
      sent++;
      body = { message: "In-app invitation sent" };
    } else if (path === `/events/${eventId}/invitations`) {
      expect(route.request().method()).toBe("GET");
      body = sent
        ? [
            {
              _id: invitationId,
              fullName: "Invited guest",
              email: "guest@example.com",
              inApp: true,
              deliveryStatus: "FAILED",
              sendCount: 0,
              resendAvailableAt: null,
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
  await expect(page.getByLabel("Delivery method")).toHaveValue("in-app");
  await page.getByLabel("Guest’s account email").fill("GUEST@example.com");
  await page
    .getByRole("button", { name: "Send invitation", exact: true })
    .click();
  await expect(page.getByText("Invited in app · not joined yet")).toBeVisible();
  await expect(page.getByText("Email failed · not joined")).toHaveCount(0);
  await expect(
    page.getByText("guest@example.com", { exact: true }),
  ).toHaveCount(1);
  expect(sent).toBe(1);
});

test("guest sees their inbox, can retry acceptance and joins the event", async ({
  page,
}) => {
  let accepted = false;
  let attempts = 0;
  const user = {
    _id: userId,
    fullName: "Guest",
    email: "guest@example.com",
    team: "BRIDE",
  };
  await page.route(apiPattern, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      /^\/api(?=\/)/,
      "",
    );
    let body: unknown = {};
    let status = 200;
    if (path === "/auth/me") body = user;
    else if (path === "/invitations")
      body = accepted
        ? []
        : [{ _id: invitationId, inviterName: "Host", event }];
    else if (path === `/invitations/${invitationId}/accept`) {
      expect(route.request().method()).toBe("POST");
      attempts++;
      if (attempts === 1) {
        status = 503;
        body = { message: "Please try again" };
      } else {
        accepted = true;
        body = { eventId };
      }
    } else if (path === `/events/${eventId}`)
      body = { ...event, joined: accepted };
    else if (path.endsWith("/participants")) body = [];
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
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/invitations");
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Please try again" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventId}$`));
  await expect(page.getByText("Your seat is saved.", { exact: true })).toBeVisible();
  await page.goto("/invitations");
  await expect(
    page.getByRole("heading", { name: "No pending invitations" }),
  ).toBeVisible();
  expect(attempts).toBe(2);
});
