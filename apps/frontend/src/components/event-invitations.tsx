"use client";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import type { EventInvitation } from "@everafter/shared-types";
import { api, json } from "@/lib/api";
import { Button } from "./ui/button";

export function EventInvitations({
  eventId,
  canInvite,
  ended,
}: {
  eventId: string;
  canInvite: boolean;
  ended: boolean;
}) {
  const client = useQueryClient();
  const [email, setEmail] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const invitations = useQuery({
    queryKey: ["invitations", eventId],
    queryFn: () => api<EventInvitation[]>(`/events/${eventId}/invitations`),
    refetchInterval: 15000,
  });
  const send = useMutation({
    mutationFn: (address: string) =>
      api(
        `/events/${eventId}/invitations`,
        json("POST", { email: address.trim().toLowerCase() }),
      ),
    onSuccess: () => {
      setEmail("");
      toast.success("Invitation email sent");
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () =>
      client.invalidateQueries({ queryKey: ["invitations", eventId] }),
  });
  return (
    <section className="panel invitation-panel">
      <h3>
        <Mail size={18} /> Invited users
      </h3>
      <p className="muted text-sm">
        {invitations.data?.length ?? 0} awaiting a join
      </p>
      {canInvite && !ended && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send.mutate(email);
          }}
          className="invitation-form"
        >
          <label className="field">
            <span>Invite by email</span>
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              placeholder="guest@example.com"
              autoComplete="off"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <p className="muted text-sm">
            Invite anyone from either team. New guests can create an account
            before joining.
          </p>
          <Button type="submit" disabled={send.isPending}>
            {send.isPending ? "Sending invitation…" : "Send invitation"}
          </Button>
          <p className="muted text-sm">
            You can resend after one minute. Each guest appears only once.
          </p>
        </form>
      )}
      {send.isError && (
        <p role="alert" className="field-error">
          {send.error.message}
        </p>
      )}
      {invitations.isPending && <p role="status">Loading invitations…</p>}
      {invitations.isError && <p role="alert">{invitations.error.message}</p>}
      {invitations.data?.length === 0 && (
        <p className="muted text-sm">No outstanding invitations.</p>
      )}
      {invitations.data?.map((invitation) => {
        const seconds =
          Math.max(
            0,
            Math.ceil(
              (Date.parse(invitation.resendAvailableAt || "") - now) / 1000,
            ),
          ) || 0;
        return (
          <div className="invited-person" key={invitation._id}>
            <strong>{invitation.fullName}</strong>
            {invitation.email && (
              <span className="text-sm">{invitation.email}</span>
            )}
            <small className="muted">
              {invitation.team
                ? `Team ${invitation.team === "BRIDE" ? "Bride" : "Groom"} · `
                : ""}
              {invitation.deliveryStatus === "SENT"
                ? "Invited · not joined yet"
                : invitation.deliveryStatus === "FAILED"
                  ? "Email failed · not joined"
                  : seconds
                    ? "Sending email…"
                    : "Delivery unconfirmed · can resend"}
            </small>
            {canInvite && invitation.email && !ended && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={send.isPending || seconds > 0}
                onClick={() => send.mutate(invitation.email!)}
              >
                {seconds > 0 ? `Resend in ${seconds}s` : "Resend invitation"}
              </Button>
            )}
          </div>
        );
      })}
    </section>
  );
}
