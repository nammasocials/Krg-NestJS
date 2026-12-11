"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/shared/button";
import { Input } from "@/components/ui/shared/input";
import { Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError } from "@/lib/api/client";
import { createUsersApi } from "@/lib/api/users";
import { ROLE_LABEL } from "@/lib/auth/user-types";
import { useAuth } from "@/lib/auth/use-auth";
import { ChangePasswordForm } from "../auth/change-password-form";
import { Field } from "../customers/customer-form";
import { ownUsernameSchema, type OwnUsernameValues } from "./user-schema";

function UsernameForm() {
  const { client, user, refreshUser } = useAuth();
  const api = useMemo(() => createUsersApi(client), [client]);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<OwnUsernameValues>({ resolver: zodResolver(ownUsernameSchema), mode: "onTouched", defaultValues: { username: user?.username ?? "" } });

  async function submit(v: OwnUsernameValues) {
    if (v.username === user?.username) return toast.info("That is already your username.");
    setBusy(true);
    setServerError(null);
    try {
      await api.changeOwnUsername(v.username);
      await refreshUser();
      reset({ username: v.username });
      toast.success("Username changed. Use it the next time you sign in.");
    } catch (err) {
      setServerError(err instanceof ApiError ? ((err.data as { errors?: string[] } | null)?.errors?.[0] ?? err.message) : "Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-md rounded-lg bg-white p-6 shadow-sm">
      <h2 className="text-xl font-bold text-gray-800">Username</h2>
      <p className="mt-1 text-sm text-gray-600">
        You are signed in as <span className="font-medium">{user?.fullName}</span> ({user ? ROLE_LABEL[user.role] : ""}).
      </p>
      <form noValidate onSubmit={handleSubmit(submit)} className="mt-4 space-y-4" aria-busy={busy}>
        {serverError && (
          <p role="alert" className="text-validation rounded-lg bg-red-50 p-3">
            {serverError}
          </p>
        )}
        <Field id="own-username" label="Username" required error={errors.username?.message} hint="5–20 letters or digits, starting with a letter.">
          {(p) => <Input {...p} className="h-10" autoComplete="username" disabled={busy} {...register("username")} />}
        </Field>
        <Button type="submit" className="h-10 w-full" disabled={busy}>
          {busy ? (
            <>
              <Spinner size="sm" label={null} /> Saving…
            </>
          ) : (
            "Save username"
          )}
        </Button>
      </form>
    </section>
  );
}

/** Everyone, whatever their type, changes their own username and password here. */
export function AccountPage() {
  return (
    <div className="space-y-6">
      <UsernameForm />
      <ChangePasswordForm embedded />
    </div>
  );
}
