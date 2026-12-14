import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";

// Render real screens with fictional API fixtures; never read or mutate user data.
// UPDATE_GUIDE_SCREENSHOTS=1 npx playwright test e2e/user-guide.spec.ts
const user = {
  _id: "111111111111111111111111",
  fullName: "Aarav Shah",
  email: "aarav@example.com",
  team: "GROOM",
  isAdmin: false,
  googleCalendarConnected: true,
};
const event = {
  _id: "222222222222222222222222",
  title: "An evening of music & memories",
  description:
    "Bring both families together for an evening of music, stories and celebration. Join us in the garden courtyard before the big day.",
  team: "GROOM",
  startDate: "2027-02-15T12:30:00Z",
  endDate: "2027-02-15T16:30:00Z",
  timezone: "Asia/Kolkata",
  location: "The Garden Courtyard",
  reminderMinutes: 1440,
  createdBy: user._id,
  participantCount: 2,
  joined: true,
  syncStatus: "SYNCED",
  wishlist: [
    {
      _id: "333333333333333333333333",
      eventId: "222222222222222222222222",
      title: "Confirm the photographer",
      description: "Capture the family portraits before sunset.",
      isCompleted: true,
      completedAt: "2027-02-01T10:00:00Z",
    },
    {
      _id: "444444444444444444444444",
      eventId: "222222222222222222222222",
      title: "Choose the welcome music",
      description: "A favourite song from each family.",
      isCompleted: false,
    },
  ],
};
const other = {
  ...event,
  _id: "555555555555555555555555",
  title: "Mehendi & memories",
  team: "BRIDE",
  joined: false,
  startDate: "2027-02-16T06:30:00Z",
  endDate: "2027-02-16T10:30:00Z",
  location: "Rose Garden",
  wishlist: [],
};

test("illustrated guide opens from the info icon on desktop and mobile", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.setFixedTime(new Date("2027-02-01T06:00:00Z"));
  await page.route(/(?:\/api\/|localhost:4000\/)/, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, "");
    let data: unknown;
    if (path === "/auth/me") data = user;
    else if (path === "/events/reminders") data = { total: 0, items: [] };
    else if (path === "/events/summary")
      data = {
        own: 1,
        other: 1,
        upcomingOwn: 1,
        joined: 1,
        completed: 1,
        pending: 1,
        totalTasks: 2,
        upcoming: [event, other],
      };
    else if (path.endsWith("/participants"))
      data = [
        {
          _id: "participant",
          userId: user,
          syncStatus: "SYNCED",
          joinedAt: "2027-02-01T06:00:00Z",
        },
      ];
    else if (path === `/events/${event._id}/invitations`) data = [];
    else if (path === `/events/${event._id}`) data = event;
    else if (path === "/invitations")
      data = [{ _id: "invitation", inviterName: "Ananya Patel", event: other }];
    else if (path === "/google-calendar/status")
      data = {
        configured: true,
        connected: true,
        counts: [{ _id: "SYNCED", count: 1 }],
      };
    else if (["/events", "/events/my-team", "/events/joined"].includes(path))
      data = { items: [event, other], total: 2, page: 1, limit: 100 };
    else throw new Error(`Unexpected guide API request: ${path}`);
    await route.fulfill({ json: data });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  if (process.env.UPDATE_GUIDE_SCREENSHOTS) {
    mkdirSync("apps/frontend/public/guide", { recursive: true });
    for (const [path, name, ready] of [
      ["/dashboard", "overview", ".events-grid"],
      ["/events/create", "create-event", ".event-form-layout"],
      [`/events/${event._id}`, "event-detail", ".detail-columns"],
      ["/invitations", "invitations", ".account-grid"],
      ["/calendar", "calendar", ".calendar-grid"],
      ["/settings", "settings", ".connection-status"],
    ]) {
      await page.goto(path);
      await expect(page.locator(ready)).toBeVisible();
      if (name === "overview")
        await expect(page.locator(ready)).toHaveCSS("opacity", "1");
      if (name === "create-event") {
        await page.getByLabel("Event title").fill(event.title);
        await page.getByLabel("Tell the story").fill(event.description);
        await page.getByLabel("Starts at").fill("2027-02-15T18:00");
        await page.getByLabel("Ends at").fill("2027-02-15T22:00");
      }
      await page.screenshot({
        path: `apps/frontend/public/guide/${name}.png`,
        animations: "disabled",
        fullPage: true,
        style: "nextjs-portal { visibility: hidden; }",
      });
    }
  }
  await page.goto("/profile");
  await page.getByRole("link", { name: "About this app", exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Every moment, made easier.",
  );
  for (const link of await page.locator(".guide-contents a").all()) {
    const href = await link.getAttribute("href");
    await expect(page.locator(href!)).toHaveCount(1);
  }
  for (const img of await page.locator(".guide-shot img").all()) {
    await img.scrollIntoViewIfNeeded();
    await expect(img).toBeVisible();
    await expect
      .poll(() =>
        img.evaluate(
          (el: HTMLImageElement) => el.complete && el.naturalWidth > 0,
        ),
      )
      .toBe(true);
  }
  await page
    .getByText("Do I need Google Calendar to use the app?", { exact: true })
    .click();
  await expect(
    page.getByText("No. Your attendance, event lists", { exact: false }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/profile");
  await page.getByRole("link", { name: "About this app", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("navigation", { name: "User guide sections" })
    .getByRole("link", { name: "02 · Event lifecycle" })
    .click();
  await expect(page).toHaveURL(/#lifecycle$/);
  await expect(
    page.getByRole("heading", { name: "The life of every event." }),
  ).toBeInViewport();
  expect(errors).toEqual([]);
});
