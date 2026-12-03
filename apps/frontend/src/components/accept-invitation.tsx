"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api, json } from "@/lib/api";
import { useAuth } from "./providers";
import { Brand } from "./shell";
import { Button } from "./ui/button";

const storageKey = "everafter:event-invitation";
export function AcceptInvitation() {
  const { user, loading } = useAuth();
  const client = useQueryClient();
  const router = useRouter();
  const [token, setToken] = useState<string>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [switching, setSwitching] = useState(false);
  const started = useRef("");
  useEffect(() => {
    try {
      const incoming = window.location.hash.slice(1);
      if (incoming) sessionStorage.setItem(storageKey, incoming);
      const saved = incoming || sessionStorage.getItem(storageKey) || "";
      setToken(saved);
      if (incoming) window.history.replaceState(null, "", "/invitations/join");
      if (!saved)
        setError(
          "Open the Join event link from your invitation email to continue.",
        );
    } catch {
      setError(
        "Allow session storage in this browser, then open your email invitation again.",
      );
    }
  }, []);
  useEffect(() => {
    if (!user || !token) return;
    const key = `${user._id}:${token}:${attempt}`;
    if (started.current === key) return;
    started.current = key;
    setError("");
    void api<{ eventId: string }>(
      "/invitations/accept",
      json("POST", { token }),
    )
      .then((result) => {
        sessionStorage.removeItem(storageKey);
        client.invalidateQueries({ queryKey: ["events"] });
        client.invalidateQueries({ queryKey: ["event", result.eventId] });
        client.invalidateQueries({
          queryKey: ["participants", result.eventId],
        });
        client.invalidateQueries({ queryKey: ["invitations", result.eventId] });
        client.invalidateQueries({ queryKey: ["reminders"] });
        router.replace(`/events/${result.eventId}`);
      })
      .catch((failure: Error) => setError(failure.message));
  }, [user, token, attempt, client, router]);
  async function switchAccount() {
    setSwitching(true);
    try {
      await api("/auth/logout", json("POST"));
      await client.cancelQueries();
      client.setQueryData(["me"], null);
      client.removeQueries({
        predicate: (query) => query.queryKey[0] !== "me",
      });
      router.replace("/login?next=/invitations/join");
    } catch (failure) {
      setError((failure as Error).message);
      setSwitching(false);
    }
  }
  return (
    <main className="invitation-landing">
      <Brand />
      <section className="panel">
        <span className="eyebrow">YOU'RE INVITED</span>
        <h1>A moment is waiting for you.</h1>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : loading || token === undefined ? (
          <p role="status">Opening your invitation…</p>
        ) : user ? (
          <p role="status">Joining your celebration…</p>
        ) : (
          <>
            <p>
              Sign in or create an account with the email address that received
              this invitation. You’ll join the event automatically afterward.
            </p>
            <div className="form-actions">
              <Button asChild>
                <Link href="/login?next=/invitations/join">
                  Sign in and join
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/register?next=/invitations/join">
                  Create account and join
                </Link>
              </Button>
            </div>
          </>
        )}
        {user && error && token && (
          <div className="form-actions">
            <Button onClick={() => setAttempt((value) => value + 1)}>
              Try again
            </Button>
            <Button
              variant="outline"
              disabled={switching}
              onClick={switchAccount}
            >
              Use another account
            </Button>
          </div>
        )}
        <p className="muted text-sm">
          Once joined, your usual reminders and connected Google Calendar
          synchronization apply.
        </p>
      </section>
    </main>
  );
}
