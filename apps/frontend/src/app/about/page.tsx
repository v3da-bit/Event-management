import type { Metadata } from "next";
import Link from "next/link";
import { Shell, PageHeading } from "@/components/shell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "About this app & user guide | Ever After",
  description:
    "Learn how to plan celebrations, invite guests, manage wishlists and follow every event from creation to completion.",
};

function Screenshot({
  name,
  alt,
  caption,
}: {
  name: string;
  alt: string;
  caption: string;
}) {
  return (
    <figure className="guide-shot">
      <a
        href={`/guide/${name}.png`}
        target="_blank"
        rel="noreferrer"
        aria-label={`Enlarge screenshot: ${caption} (opens in a new tab)`}
      >
        <img
          src={`/guide/${name}.png`}
          alt={alt}
          width={1280}
          height={900}
          loading="lazy"
        />
      </a>
      <figcaption>
        {caption} <span>Click to enlarge.</span>
      </figcaption>
    </figure>
  );
}

const lifecycle = [
  [
    "Create",
    "Save a celebration with its dates and timezone. It belongs to your team, and you automatically join it. There is no separate publish step.",
  ],
  [
    "Prepare & invite",
    "Add wishlist tasks, invite guests and refine the details. Both teams can see the event. Joining or accepting an invitation saves a guest’s place.",
  ],
  [
    "Celebrate",
    "Reminders appear before the start. Guests can still join while the event is happening, until its end time.",
  ],
  [
    "Keep the memory",
    "After the end time, the event appears under Past and new joins and invitations close. Its wishlist is not automatically marked complete.",
  ],
  [
    "Remove if needed",
    "The hosting team or an admin can delete the event, including a past event. Its wishlist is removed and calendar cleanup is queued. There is no restore button.",
  ],
];

export default function AboutPage() {
  return (
    <Shell>
      <article className="user-guide">
        <PageHeading
          eyebrow="A LITTLE GUIDANCE, A LOT OF JOY"
          title="Every moment, made easier."
          description="Your guide to planning together with Ever After."
        />
        <section className="guide-intro panel" aria-labelledby="purpose">
          <p className="eyebrow">ABOUT THIS APP</p>
          <h2 id="purpose">Two families. One place to plan.</h2>
          <p>
            Ever After is a shared wedding workspace for Team Bride and Team
            Groom. Bring your celebrations, people, places and preparation tasks
            together—from the first gathering to the wedding day.
          </p>
          <p>
            Use it to discover both teams’ events, plan your own team’s moments,
            track who is coming and keep the little details on schedule.
          </p>
          <Button asChild>
            <Link href="/events/create">Plan a celebration</Link>
          </Button>
        </section>
        <nav className="guide-contents" aria-label="User guide sections">
          {[
            ["start", "01 · Get started"],
            ["lifecycle", "02 · Event lifecycle"],
            ["plan", "03 · Plan an event"],
            ["guests", "04 · Invite & join"],
            ["wishlist", "05 · Wishlist"],
            ["calendar", "06 · Calendar & reminders"],
            ["account", "07 · Account & help"],
          ].map(([id, label]) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
        <p className="guide-example-note">
          Screenshots show the actual application with fictional sample data.
          Your events and available controls may differ.
        </p>

        <section id="start" className="guide-section">
          <p className="eyebrow">01 · FIND YOUR FEET</p>
          <h2>Start with your workspace.</h2>
          <ol>
            <li>
              Create an account with your name, email and password, then choose{" "}
              <strong>Team Bride</strong> or <strong>Team Groom</strong>. Your
              team is permanent, so choose carefully.
            </li>
            <li>
              Sign in to <strong>Overview</strong> for team event counts, joined
              events, wishlist progress and upcoming celebrations.
            </li>
            <li>
              Open <strong>All events</strong> to browse both teams. Search by
              event title, filter by team, or choose Upcoming or Past.
            </li>
            <li>
              Use <strong>My team events</strong> for celebrations your team
              manages, and <strong>Joined events</strong> for those you attend.
              On a phone, use the menu button to open navigation.
            </li>
          </ol>
          <Screenshot
            name="overview"
            alt="Overview showing team event counts, wishlist progress, event cards and the Create event button."
            caption="Overview: your planning starting point."
          />
          <div className="guide-callout">
            <strong>Who can do what?</strong>
            <p>
              Both teams can browse events and join before they end. Members of
              the hosting team and admins can edit or delete an event, manage
              its wishlist and send invitations. Joining another team’s event
              does not give you editing access.
            </p>
          </div>
        </section>

        <section id="lifecycle" className="guide-section">
          <p className="eyebrow">02 · FROM PLANS TO MEMORIES</p>
          <h2>The life of every event.</h2>
          <p>
            These stages explain the workflow. Upcoming and Past are based on
            the event’s end time; there is no manual event-completion status. An
            ongoing event remains in Upcoming until it ends.
          </p>
          <ol className="guide-lifecycle">
            {lifecycle.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <p>
            <strong>Plans changed?</strong> Edit the dates or details and save.
            Joined guests’ connected Google Calendar entries update in the
            background. Leaving an event removes your participation and queues
            removal of your calendar entry; it does not delete the event. You
            can rejoin before it ends.
          </p>
        </section>

        <section id="plan" className="guide-section">
          <p className="eyebrow">03 · MAKE A MOMENT</p>
          <h2>Plan and update a celebration.</h2>
          <ol>
            <li>
              Select <strong>Create event</strong> or{" "}
              <strong>Plan a moment</strong>.
            </li>
            <li>
              Enter an <strong>Event title</strong> and description in{" "}
              <strong>Tell the story</strong>. Set <strong>Starts at</strong>,{" "}
              <strong>Ends at</strong> and <strong>Timezone</strong>. The end
              must be later than the start; both can be on the same date.
            </li>
            <li>
              Optionally add a venue or map pin, a cover image and initial
              wishlist tasks. Choose a reminder: none, 15 minutes, 1 hour, 1 day
              or 1 week before.
            </li>
            <li>
              Select <strong>Create celebration</strong>. You become a
              participant automatically, and the event belongs to your
              registered team.
            </li>
            <li>
              Open the event and use the pencil icon to edit, then{" "}
              <strong>Save changes</strong>. Use the trash icon and confirm to
              delete. To find a finished celebration, select{" "}
              <strong>Past</strong> in the event list.
            </li>
          </ol>
          <Screenshot
            name="create-event"
            alt="Create celebration form showing title, story, start and end times, timezone, location and reminder fields."
            caption="Create event: set the details and check the timezone."
          />
          <p>
            Images are optional. Upload JPEG, PNG or WebP files up to 5 MB. If
            uploading is unavailable, you can still save an event without a
            picture.
          </p>
        </section>

        <section id="guests" className="guide-section">
          <p className="eyebrow">04 · BRING EVERYONE TOGETHER</p>
          <h2>Invite guests. Save your place.</h2>
          <ol>
            <li>
              To attend, open an event and select <strong>Join event</strong>.
              It appears in <strong>Joined events</strong>. Select{" "}
              <strong>Leave event</strong> if your plans change.
            </li>
            <li>
              To invite someone to an event you manage, find{" "}
              <strong>Invited users</strong> on its detail page. Choose a{" "}
              <strong>Delivery method</strong>, enter the guest’s email and
              select <strong>Send invitation</strong>.
            </li>
            <li>
              <strong>In-app invitation:</strong> no email is sent. The guest
              signs in—or registers—with that email, opens{" "}
              <strong>Invitations</strong> and selects{" "}
              <strong>Accept invitation</strong>.
            </li>
            <li>
              <strong>Email invitation:</strong> the guest opens the email’s
              join link and signs in or registers with the invited address. The
              invitation page joins them automatically when signed in with the
              matching account. Links expire after seven days or when the event
              ends, whichever comes first.
            </li>
          </ol>
          <Screenshot
            name="event-detail"
            alt="Event detail with Leave event, edit and delete controls, Joined users, an invitation delivery selector and wishlist tasks."
            caption="Event detail: manage the celebration and invite your guests."
          />
          <Screenshot
            name="invitations"
            alt="Invitations inbox with a sample celebration and its Accept invitation button."
            caption="Invitations: accept to become a participant."
          />
          <p>
            <strong>Invited is not joined.</strong> Outstanding guests appear
            under Invited users; accepted or directly joined guests appear under
            Joined users. If an email fails, check the address and retry when
            available (after the one-minute cooldown). If an invitation is
            missing, check that you signed in with the invited email address.
          </p>
        </section>

        <section id="wishlist" className="guide-section">
          <p className="eyebrow">05 · THE LITTLE DETAILS</p>
          <h2>Turn a wishlist into a finished plan.</h2>
          <ol>
            <li>
              Open the event and find{" "}
              <strong>Love is in the little details.</strong> Select{" "}
              <strong>Add item</strong>.
            </li>
            <li>
              Give the task a title. Optionally add a description, image or
              location, then select <strong>Save detail</strong>.
            </li>
            <li>
              Tick a task when it is done. It moves from Pending to Completed
              and updates the progress bar. Untick it to reopen it.
            </li>
            <li>
              Use a task’s pencil to edit or trash icon to remove it. The
              opposite team can view the wishlist; the hosting team and admins
              manage it.
            </li>
          </ol>
          <div className="guide-callout">
            <strong>Wishlist progress and attendance are separate.</strong>
            <p>
              Completing every task does not end the event. Leaving an event
              does not remove its wishlist. Keep checking pending tasks as the
              celebration approaches.
            </p>
          </div>
        </section>

        <section id="calendar" className="guide-section">
          <p className="eyebrow">06 · KEEP THE DATE CLOSE</p>
          <h2>Calendars and timely reminders.</h2>
          <p>
            Open <strong>Calendar</strong> for month or week views. Move between
            dates, filter by team or show joined events, then select an event to
            open it. The calendar grid uses <strong>Asia/Kolkata</strong>; event
            detail pages show the event’s selected timezone.
          </p>
          <Screenshot
            name="calendar"
            alt="Monthly calendar with team and joined-event filters and sample celebrations on their dates."
            caption="Calendar: see how your celebrations fit together."
          />
          <ol>
            <li>
              Open <strong>Settings</strong> and select{" "}
              <strong>Connect Google Calendar</strong>. Complete Google’s
              consent screen.
            </li>
            <li>
              Joined events synchronize to your personal Google Calendar.
              Changes flow from Ever After to Google; edits in Google do not
              update this workspace.
            </li>
            <li>
              If synchronization is pending, allow time for background
              processing. If it fails, reconnect and use{" "}
              <strong>Sync joined events</strong> in Settings.
            </li>
            <li>
              Disconnecting keeps your attendance saved and queues removal of
              app-created calendar entries. Cleanup may need reconnection if
              Google access was revoked.
            </li>
          </ol>
          <Screenshot
            name="settings"
            alt="Settings with Google Calendar connection status, Sync joined events and Disconnect controls."
            caption="Settings: connect and manage Google Calendar synchronization."
          />
          <div className="guide-callout">
            <strong>Where do reminders appear?</strong>
            <p>
              Before the start, your team’s events and events you joined can
              appear in Overview’s Upcoming reminders, including pending
              wishlist tasks. Notifications appear while the app is open and
              signed in. The chosen reminder window controls when they appear;
              No reminder disables them. These in-app reminders are not emails.
            </p>
          </div>
        </section>

        <section id="account" className="guide-section">
          <p className="eyebrow">07 · YOUR LITTLE CORNER</p>
          <h2>Account details and common questions.</h2>
          <p>
            Select your avatar or name to edit your profile name and image, then{" "}
            <strong>Save your details</strong>. Your email and team are
            read-only. Change your password from Profile or Settings using your
            current password and a new password with at least 10 characters,
            uppercase, lowercase and a number. You will sign in again afterward.
          </p>
          <div className="guide-faq">
            <details>
              <summary>Why can’t I edit an event or tick its tasks?</summary>
              <p>
                Check the hosting team badge. Only that team’s members and
                admins can manage the event and wishlist. Joining or receiving
                an invitation does not change your team or permissions.
              </p>
            </details>
            <details>
              <summary>Why can’t I join or invite someone?</summary>
              <p>
                Check the event’s end time. New joins and invitations close when
                the event ends. Already joined guests cannot be invited again.
                Only the hosting team and admins see invitation controls.
              </p>
            </details>
            <details>
              <summary>Do I need Google Calendar to use the app?</summary>
              <p>
                No. Your attendance, event lists and in-app calendar work
                without it. If the connect button is unavailable, ask the
                workspace administrator to enable the integration.
              </p>
            </details>
            <details>
              <summary>What if an upload, invitation or save fails?</summary>
              <p>
                Read the displayed error and check your connection and entered
                details. Image uploads, invitation emails and Google Calendar
                each need their service enabled by the administrator. In-app
                invitations do not require email delivery. If an event saves but
                some initial wishlist items fail, open the saved event and add
                the missing items there.
              </p>
            </details>
          </div>
          <p className="guide-return">
            <Link href="/dashboard">Back to your workspace →</Link>
          </p>
        </section>
      </article>
    </Shell>
  );
}
