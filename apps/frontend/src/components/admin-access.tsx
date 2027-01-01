"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AdminAccount } from "@everafter/shared-types";
import { api, json } from "@/lib/api";
import { Field } from "./auth-form";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

function AccountDetails({ account }: { account: AdminAccount }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <strong>{account.fullName}</strong>
      <p className="muted text-sm">
        {account.email} · Team {account.team === "GROOM" ? "Groom" : "Bride"}
      </p>
    </div>
  );
}

export function AdminAccess({ userId }: { userId: string }) {
  const client = useQueryClient();
  const [email, setEmail] = useState("");
  const [target, setTarget] = useState<AdminAccount>();
  const queryKey = ["admins", userId];
  const admins = useQuery({
    queryKey,
    queryFn: () => api<AdminAccount[]>("/users/admins"),
    staleTime: 0,
  });
  const lookup = useMutation({
    mutationFn: () =>
      api<AdminAccount>(
        "/users/admins/lookup",
        json("POST", { email: email.trim() }),
      ),
    onSuccess(account) {
      if (account.isAdmin) {
        toast.info("This account already has admin access.");
        client.invalidateQueries({ queryKey });
      } else setTarget(account);
    },
  });
  const change = useMutation({
    mutationFn: (account: AdminAccount) =>
      api<AdminAccount>(
        `/users/admins/${account._id}`,
        json("PATCH", { isAdmin: !account.isAdmin }),
      ),
    onSuccess(account) {
      if (account.isAdmin) setEmail("");
      toast.success(
        account.isAdmin ? "Admin access granted" : "Admin access removed",
      );
    },
    onError(error) {
      toast.error(error.message);
      client.invalidateQueries({ queryKey: ["me"] });
    },
    onSettled() {
      setTarget(undefined);
      return client.invalidateQueries({ queryKey });
    },
  });
  const busy = lookup.isPending || change.isPending;

  return (
    <section
      className="panel form-panel col-span-full min-w-0"
      aria-labelledby="admin-title"
    >
      <h2 id="admin-title">Admin access</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            lookup.mutate();
          }}
        >
          <p className="muted text-sm mb-5">
            Event admins can create, edit and delete events for both teams. They
            can also manage wishlists and invitations.
          </p>
          <Field label="Registered email" error={lookup.error?.message}>
            <input
              type="email"
              required
              maxLength={254}
              placeholder="name@example.com"
              value={email}
              disabled={busy}
              onChange={(event) => {
                setEmail(event.target.value);
                lookup.reset();
              }}
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {lookup.isPending ? "Looking up account…" : "Find account"}
          </Button>
        </form>
        <div className="min-w-0">
          <h3>Current admins</h3>
          {admins.isPending && <p role="status">Loading admins…</p>}
          {admins.isError && (
            <p className="field-error" role="alert">
              {admins.error.message}
            </p>
          )}
          <ul className="divide-y divide-[var(--line)]">
            {admins.data?.map((account) => (
              <li
                key={account._id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <AccountDetails account={account} />
                {account.canManageAdmins ? (
                  <small className="status-pill connected">
                    {account._id === userId ? "You · " : ""}Access manager
                  </small>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setTarget(account)}
                  >
                    Remove access
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open && !change.isPending) setTarget(undefined);
        }}
        title={target?.isAdmin ? "Remove admin access?" : "Grant admin access?"}
      >
        {target && (
          <>
            <AccountDetails account={target} />
            <p className="muted text-sm my-5">
              {target.isAdmin
                ? "They’ll keep their account and can still manage events for their own team."
                : "Confirm this is the right account. They’ll be able to manage both teams’ events, but can’t give admin access to others."}
            </p>
            <div className="form-actions flex-wrap">
              <Button
                variant="outline"
                disabled={change.isPending}
                onClick={() => setTarget(undefined)}
              >
                Cancel
              </Button>
              <Button
                variant={target.isAdmin ? "destructive" : "default"}
                disabled={change.isPending}
                onClick={() => change.mutate(target)}
              >
                {target.isAdmin ? "Remove admin access" : "Grant admin access"}
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </section>
  );
}
