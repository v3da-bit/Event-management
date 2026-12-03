export interface InvitationEmail {
  guestName: string;
  inviterName: string;
  title: string;
  description: string;
  startDate: Date;
  endDate: Date;
  timezone: string;
  location?: string;
  locationPin?: { lat: number; lng: number } | null;
  team: string;
  reminderMinutes: number;
  joinUrl: string;
}

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export function invitationEmail(data: InvitationEmail) {
  const format = (value: Date) =>
    new Intl.DateTimeFormat("en-IN", {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: data.timezone,
    }).format(value);
  const location =
    data.location ||
    (data.locationPin
      ? `${data.locationPin.lat}, ${data.locationPin.lng}`
      : "Location to be announced");
  const query = data.locationPin
    ? `${data.locationPin.lat},${data.locationPin.lng}`
    : data.location;
  const mapUrl = query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : null;
  const reminder = (
    {
      0: "No reminder",
      15: "15 minutes before",
      60: "1 hour before",
      1440: "1 day before",
      10080: "1 week before",
    } as Record<number, string>
  )[data.reminderMinutes];
  const details = [
    ["Starts", format(data.startDate)],
    ["Ends", format(data.endDate)],
    ["Timezone", data.timezone],
    ["Where", location],
    ["Hosted by", `Team ${data.team === "BRIDE" ? "Bride" : "Groom"}`],
    ["Reminder", reminder],
  ];
  const note =
    "Sign in with the email address that received this invitation. Your invitation will be accepted after sign-in. This link expires in 7 days or when the event ends, whichever comes first.";
  const footer =
    "After joining, your usual in-app reminders apply. If Google Calendar is connected, this event and its configured reminder will sync automatically. Event details may change; the event page always shows the latest plans.";
  return {
    subject: `You're invited: ${data.title.replace(/[\r\n]/g, " ")}`,
    text: `EVER AFTER\n\nHi ${data.guestName},\n\n${data.inviterName} has invited you to ${data.title}.\n\n${data.description}\n\n${details.map(([label, value]) => `${label}: ${value}`).join("\n")}\n${mapUrl ? `Map: ${mapUrl}\n` : ""}\nJoin event: ${data.joinUrl}\n\n${note}\n\n${footer}\n\nAn invitation to make a memory together.`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#f3f5f3;color:#25382e;font-family:Arial,sans-serif;font-size:16px;line-height:1.6">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="padding:30px;background:#355847;color:#fff"><p style="margin:0;letter-spacing:3px;font-size:14px">EVER AFTER</p><h1 style="font-family:Georgia,serif;font-size:32px;line-height:1.2;margin:16px 0 0">A moment is better with you.</h1></td></tr>
<tr><td style="padding:30px"><p>Hi ${escape(data.guestName)},</p><p>${escape(data.inviterName)} would love you to join the celebration.</p><h2 style="font-family:Georgia,serif;font-size:28px">${escape(data.title)}</h2>
<p style="white-space:pre-wrap">${escape(data.description)}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${details.map(([label, value]) => `<tr><td style="padding:8px 12px 8px 0;vertical-align:top;font-weight:bold">${escape(label)}</td><td style="padding:8px 0">${escape(value)}</td></tr>`).join("")}</table>
${mapUrl ? `<p><a href="${escape(mapUrl)}" style="color:#355847">View location on Google Maps</a></p>` : ""}
<p style="margin:30px 0"><a href="${escape(data.joinUrl)}" style="display:inline-block;padding:14px 28px;border-radius:8px;background:#355847;color:#fff;text-decoration:none;font-weight:bold">Join event</a></p>
<p style="font-size:14px;color:#536258">${escape(note)}</p><p style="font-size:14px;color:#536258">${escape(footer)}</p>
<p style="font-size:14px;word-break:break-all">Button not working? <a href="${escape(data.joinUrl)}" style="color:#355847">Open your invitation</a>.</p></td></tr>
<tr><td style="padding:20px 30px;background:#eaf0ec;font-family:Georgia,serif">An invitation to make a memory together.</td></tr></table></td></tr></table></body></html>`,
  };
}
