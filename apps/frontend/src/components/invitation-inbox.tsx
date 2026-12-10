"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { InboxInvitation } from "@everafter/shared-types";
import { api, date, json } from "@/lib/api";
import { useAuth } from "./providers";
import { Shell, PageHeading } from "./shell";
import { Button } from "./ui/button";

export function InvitationInbox() {
  const { user } = useAuth();
  const client = useQueryClient();
  const router = useRouter();
  const inbox = useQuery({
    queryKey: ["invitation-inbox", user?._id],
    queryFn: () => api<InboxInvitation[]>("/invitations"),
    enabled: !!user,
    refetchInterval: 15000,
  });
  const accept = useMutation({
    mutationFn: (id: string) =>
      api<{ eventId: string }>(`/invitations/${id}/accept`, json("POST")),
    onSuccess: async ({ eventId }) => {
      await client.invalidateQueries({ queryKey: ["invitation-inbox"] });
      await client.invalidateQueries({ queryKey: ["events"] });
      await client.invalidateQueries({ queryKey: ["event", eventId] });
      await client.invalidateQueries({ queryKey: ["participants", eventId] });
      await client.invalidateQueries({ queryKey: ["reminders"] });
      toast.success("Invitation accepted. Your seat is saved.");
      router.push(`/events/${eventId}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Shell>
      <PageHeading
        eyebrow="YOU’RE INVITED"
        title="A place for you."
        description="Invitations sent to your account. Accept one to join the celebration."
      />
      {inbox.isPending && <p role="status">Loading your invitations…</p>}
      {inbox.isError && (
        <div role="alert" className="panel form-panel">
          <p>{inbox.error.message}</p>
          <Button variant="outline" onClick={() => inbox.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {inbox.data?.length === 0 && (
        <section className="panel form-panel">
          <h2>No pending invitations</h2>
          <p className="muted">
            Invitations sent to {user?.email} will appear here. If someone
            invited you with another address, sign in with that account.
          </p>
          <Link href="/events">Browse events →</Link>
        </section>
      )}
      {accept.isError && (
        <p role="alert" className="field-error">
          {accept.error.message}
        </p>
      )}
      <div className="account-grid">
        {inbox.data?.map((invitation) => (
          <section className="panel form-panel" key={invitation._id}>
            <p className="muted text-sm">
              {invitation.inviterName} invited you · Team{" "}
              {invitation.event.team === "BRIDE" ? "Bride" : "Groom"}
            </p>
            <h2>{invitation.event.title}</h2>
            <p>{invitation.event.description}</p>
            <p className="muted">
              {date(invitation.event.startDate, invitation.event.timezone, {
                hour: "numeric",
                minute: "2-digit",
                year: "numeric",
              })}{" "}
              ({invitation.event.timezone})
            </p>
            {invitation.event.location && (
              <p className="muted">{invitation.event.location}</p>
            )}
            <Button
              disabled={accept.isPending}
              onClick={() => accept.mutate(invitation._id)}
            >
              {accept.isPending && accept.variables === invitation._id
                ? "Joining…"
                : "Accept invitation"}
            </Button>
          </section>
        ))}
      </div>
    </Shell>
  );
}
