"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/shared/button";
import { Input } from "@/components/ui/shared/input";
import { Label } from "@/components/ui/shared/label";
import { Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { useAuth } from "@/lib/auth/use-auth";
import { changePasswordSchema, type ChangePasswordValues } from "./change-password-schema";

const FIELDS = [
  { name: "currentPassword", label: "Current password", autoComplete: "current-password" },
  { name: "newPassword", label: "New password", autoComplete: "new-password" },
  { name: "confirmPassword", label: "Type the new password again", autoComplete: "new-password" },
] as const;

/** The forced first-sign-in step (also reachable after an admin resets the password). */
export function ChangePasswordForm({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { user, changePassword } = useAuth();
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    resetField,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    mode: "onTouched",
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  async function onSubmit(values: ChangePasswordValues) {
    if (busy) return;
    setBusy(true);
    setServerError(null);
    const error = await changePassword(values.currentPassword, values.newPassword);
    if (error === null) {
      toast.success("Password changed");
      if (embedded) {
        reset();
        setBusy(false);
        return;
      }
      router.replace("/dashboard");
      return;
    }
    setServerError(error);
    resetField("currentPassword");
    setBusy(false);
  }

  return (
    <section className="mx-auto w-full max-w-md rounded-lg bg-white p-6 shadow-sm">
      {embedded ? (
        <h2 className="text-xl font-bold text-gray-800">Password</h2>
      ) : (
        <h1 className="text-2xl font-bold text-gray-800">Choose a new password</h1>
      )}
      <p className="mt-2 text-sm text-gray-600">
        {user?.mustChangePassword ? "For your security, set your own password before you continue." : "Set a new password."} Use at least 8
        characters with a letter and a number.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
        <div aria-live="polite" className="empty:hidden">
          {serverError && (
            <p role="alert" className="text-validation rounded-lg bg-red-50 p-3">
              {serverError}
            </p>
          )}
        </div>
        {FIELDS.map((f) => (
          <div key={f.name} className="space-y-1.5">
            <Label htmlFor={f.name} className="text-gray-700">{f.label}</Label>
            <Input
              id={f.name}
              type="password"
              autoComplete={f.autoComplete}
              aria-invalid={errors[f.name] ? true : undefined}
              aria-describedby={errors[f.name] ? `${f.name}-error` : undefined}
              className="h-11 px-4"
              {...register(f.name)}
            />
            {errors[f.name] && (
              <p id={`${f.name}-error`} className="text-validation">
                {errors[f.name]?.message}
              </p>
            )}
          </div>
        ))}
        <Button type="submit" disabled={busy} aria-busy={busy} className="h-11 w-full">
          {busy && <Spinner size="sm" label={null} />}
          {busy ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </section>
  );
}
