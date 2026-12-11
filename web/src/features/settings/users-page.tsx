"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/shared/button";
import { Input } from "@/components/ui/shared/input";
import { Label } from "@/components/ui/shared/label";
import { PageSpinner, Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError } from "@/lib/api/client";
import { createUsersApi, type UserRow } from "@/lib/api/users";
import { can, manageableTypes } from "@/lib/auth/can";
import { useAuth } from "@/lib/auth/use-auth";
import { ROLE_LABEL, USER_TYPE_OPTIONS, type UserTypeCode } from "@/lib/auth/user-types";
import { cn } from "@/lib/utils";
import { Field } from "../customers/customer-form";
import {
  editUserSchema,
  newUserSchema,
  resetPasswordSchema,
  type EditUserValues,
  type NewUserValues,
  type ResetPasswordValues,
} from "./user-schema";

const SELECT_CLASS = "h-10 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

const messageOf = (err: unknown) => {
  if (err instanceof ApiError) {
    const first = (err.data as { errors?: string[] } | null)?.errors?.[0];
    return first ?? err.message;
  }
  return "Could not reach the server. Please try again.";
};

type Panel = { kind: "add" } | { kind: "edit"; user: UserRow } | { kind: "reset"; user: UserRow } | null;

function TypeSelect({ id, types, value, onChange, disabled }: { id: string; types: UserTypeCode[]; value: number; onChange: (v: UserTypeCode) => void; disabled?: boolean }) {
  return (
    <select id={id} className={SELECT_CLASS} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value) as UserTypeCode)}>
      {USER_TYPE_OPTIONS.filter((o) => types.includes(o.code) || o.code === value).map((o) => (
        <option key={o.code} value={o.code} disabled={!types.includes(o.code)}>{o.label}</option>
      ))}
    </select>
  );
}

function PanelShell({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="mt-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-800">{title}</h2>
        <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
      </div>
      {children}
    </div>
  );
}

function AddUser({ types, onDone, onClose }: { types: UserTypeCode[]; onDone: (u: UserRow) => void; onClose: () => void }) {
  const { client } = useAuth();
  const api = useMemo(() => createUsersApi(client), [client]);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<NewUserValues>({
    resolver: zodResolver(newUserSchema),
    mode: "onTouched",
    defaultValues: { username: "", fullName: "", userType: (types.includes(3) ? 3 : types[0]!) as UserTypeCode, password: "" },
  });
  const type = useWatch({ control, name: "userType" });

  async function submit(v: NewUserValues) {
    setBusy(true);
    setServerError(null);
    try {
      const created = await api.create({ username: v.username, fullName: v.fullName, userType: v.userType, password: v.password });
      toast.success(`Added ${created.username}. They must choose a new password at first sign-in.`);
      onDone(created);
    } catch (err) {
      setServerError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <PanelShell title="Add a user" onClose={onClose}>
      <form noValidate onSubmit={handleSubmit(submit)} className="mt-3 grid gap-4 md:grid-cols-2" aria-busy={busy}>
        {serverError && <p role="alert" className="text-validation rounded-lg bg-red-50 p-3 md:col-span-2">{serverError}</p>}
        <Field id="new-username" label="Username" required error={errors.username?.message} hint="5–20 letters or digits, starting with a letter.">
          {(p) => <Input {...p} className="h-10" autoComplete="off" disabled={busy} {...register("username")} />}
        </Field>
        <Field id="new-fullName" label="Full name" required error={errors.fullName?.message}>
          {(p) => <Input {...p} className="h-10" autoComplete="off" disabled={busy} {...register("fullName")} />}
        </Field>
        <div>
          <Label htmlFor="new-type">User type</Label>
          <div className="mt-1.5">
            <TypeSelect id="new-type" types={types} value={type} onChange={(v) => setValue("userType", v, { shouldValidate: true })} disabled={busy} />
          </div>
        </div>
        <Field id="new-password" label="Temporary password" required error={errors.password?.message} hint="They must change it at first sign-in. 8+ characters with a letter and a number.">
          {(p) => <Input {...p} type="text" className="h-10 font-mono" autoComplete="off" disabled={busy} {...register("password")} />}
        </Field>
        <div className="flex justify-end gap-3 md:col-span-2">
          <Button type="button" variant="outline" className="h-10 px-4" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className="h-10 px-5" disabled={busy}>{busy ? <><Spinner size="sm" label={null} /> Adding…</> : "Add user"}</Button>
        </div>
      </form>
    </PanelShell>
  );
}

function EditUser({ user, types, isSelf, canRename, onDone, onClose }: { user: UserRow; types: UserTypeCode[]; isSelf: boolean; canRename: boolean; onDone: (u: UserRow) => void; onClose: () => void }) {
  const { client } = useAuth();
  const api = useMemo(() => createUsersApi(client), [client]);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<EditUserValues>({
    resolver: zodResolver(editUserSchema),
    mode: "onTouched",
    defaultValues: { username: user.username, fullName: user.fullName, userType: user.userType, isActive: user.isActive },
  });
  const type = useWatch({ control, name: "userType" });

  async function submit(v: EditUserValues) {
    setBusy(true);
    setServerError(null);
    try {
      const changes: { username?: string; fullName?: string; userType?: UserTypeCode; isActive?: boolean } = {};
      if (canRename && v.username !== user.username) changes.username = v.username;
      if (v.fullName !== user.fullName) changes.fullName = v.fullName;
      if (v.userType !== user.userType) changes.userType = v.userType;
      if (v.isActive !== user.isActive) changes.isActive = v.isActive;
      if (Object.keys(changes).length === 0) { toast.info("No changes to save."); onClose(); return; }
      onDone(await api.update(user.id, changes));
      toast.success(`Saved ${user.username}.`);
    } catch (err) {
      setServerError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <PanelShell title={`Edit ${user.username}`} onClose={onClose}>
      <form noValidate onSubmit={handleSubmit(submit)} className="mt-3 grid gap-4 md:grid-cols-2" aria-busy={busy}>
        {serverError && <p role="alert" className="text-validation rounded-lg bg-red-50 p-3 md:col-span-2">{serverError}</p>}
        <Field id="edit-username" label="Username" required error={errors.username?.message} hint={canRename ? "Only a super admin can change a username here." : "Only a super admin can change this. Everyone changes their own under My account."}>
          {(p) => <Input {...p} className="h-10" autoComplete="off" disabled={busy || !canRename} {...register("username")} />}
        </Field>
        <Field id="edit-fullName" label="Full name" required error={errors.fullName?.message}>
          {(p) => <Input {...p} className="h-10" disabled={busy} {...register("fullName")} />}
        </Field>
        <div>
          <Label htmlFor="edit-type">User type</Label>
          <div className="mt-1.5">
            <TypeSelect id="edit-type" types={types} value={type} onChange={(v) => setValue("userType", v)} disabled={busy || isSelf} />
          </div>
          {isSelf && <p className="mt-1 text-xs text-gray-500">You cannot change your own type.</p>}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-800 md:col-span-2">
          <input type="checkbox" className="size-4" disabled={busy || isSelf} {...register("isActive")} />
          Active (inactive people cannot sign in)
        </label>
        <div className="flex justify-end gap-3 md:col-span-2">
          <Button type="button" variant="outline" className="h-10 px-4" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className="h-10 px-5" disabled={busy}>{busy ? <><Spinner size="sm" label={null} /> Saving…</> : "Save"}</Button>
        </div>
      </form>
    </PanelShell>
  );
}

function ResetPassword({ user, onDone, onClose }: { user: UserRow; onDone: (u: UserRow) => void; onClose: () => void }) {
  const { client } = useAuth();
  const api = useMemo(() => createUsersApi(client), [client]);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm<ResetPasswordValues>({ resolver: zodResolver(resetPasswordSchema), mode: "onTouched", defaultValues: { password: "" } });

  async function submit(v: ResetPasswordValues) {
    setBusy(true);
    setServerError(null);
    try {
      onDone(await api.resetPassword(user.id, v.password));
      toast.success(`Password reset for ${user.username}. They must choose a new one at next sign-in.`);
    } catch (err) {
      setServerError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <PanelShell title={`Reset password for ${user.username}`} onClose={onClose}>
      <form noValidate onSubmit={handleSubmit(submit)} className="mt-3 space-y-4" aria-busy={busy}>
        {serverError && <p role="alert" className="text-validation rounded-lg bg-red-50 p-3">{serverError}</p>}
        <Field id="reset-password" label="Temporary password" required error={errors.password?.message} hint="They are signed out everywhere and must change it at next sign-in.">
          {(p) => <Input {...p} type="text" className="h-10 max-w-sm font-mono" autoComplete="off" disabled={busy} {...register("password")} />}
        </Field>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" className="h-10 px-4" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className="h-10 px-5" disabled={busy}>{busy ? <><Spinner size="sm" label={null} /> Resetting…</> : "Reset password"}</Button>
        </div>
      </form>
    </PanelShell>
  );
}

const when = (u: UserRow) => `${u.c_date} ${u.c_time}`;

export function UsersPage() {
  const { client, user: me } = useAuth();
  const api = useMemo(() => createUsersApi(client), [client]);
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);

  const types = manageableTypes(me?.role);
  const manage = can(me?.role, "users.manage");

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    api
      .list()
      .then((list) => current && setRows(list))
      .catch(() => current && setError("Could not load the users."));
    return () => {
      current = false;
    };
  }, [api, attempt]);
  const load = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  const mayTouch = (u: UserRow) => manage && types.includes(u.userType);
  const replace = (u: UserRow) => {
    setRows((list) => (list ?? []).map((r) => (r.id === u.id ? u : r)));
    setPanel(null);
  };

  if (error) {
    return (
      <div role="alert" className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-gray-700">{error}</p>
        <Button variant="outline" onClick={load}>Retry</Button>
      </div>
    );
  }
  if (!rows) return <PageSpinner label="Loading users…" />;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-800">Users</h1>
        {manage && <Button className="h-10 px-4" onClick={() => setPanel({ kind: "add" })}>Add user</Button>}
      </div>
      {!manage && <p role="status" className="mt-2 rounded-md bg-gray-50 p-3 text-sm text-gray-700">You can see who has access, but only an admin can add or change users.</p>}

      {panel?.kind === "add" && (
        <AddUser types={types} onClose={() => setPanel(null)} onDone={(u) => { setRows((l) => [...(l ?? []), u]); setPanel(null); }} />
      )}
      {panel?.kind === "edit" && <EditUser user={panel.user} types={types} isSelf={panel.user.id === me?.id} canRename={can(me?.role, "users.manageSuperAdmin")} onClose={() => setPanel(null)} onDone={replace} />}
      {panel?.kind === "reset" && <ResetPassword user={panel.user} onClose={() => setPanel(null)} onDone={replace} />}

      <div className="mt-4 overflow-x-auto rounded-lg bg-white shadow-sm">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b bg-gray-50 text-gray-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Username</th>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Created</th>
              {manage && <th className="px-4 py-3 font-semibold"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((u) => (
              <tr key={u.id} className={cn(!u.isActive && "text-gray-500")}>
                <td className="px-4 py-3 font-mono">{u.username}{u.id === me?.id && <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 font-sans text-xs text-brand-primary">you</span>}</td>
                <td className="px-4 py-3">{u.fullName}</td>
                <td className="px-4 py-3">{ROLE_LABEL[u.role]}</td>
                <td className="px-4 py-3">
                  {!u.isActive ? "Inactive" : u.mustChangePassword ? <span className="text-amber-700">Must change password</span> : "Active"}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{when(u)}</td>
                {manage && (
                  <td className="px-4 py-3">
                    {mayTouch(u) && (
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setPanel({ kind: "edit", user: u })} aria-label={`Edit ${u.username}`}>Edit</Button>
                        {u.id !== me?.id && (
                          <Button variant="outline" size="sm" onClick={() => setPanel({ kind: "reset", user: u })} aria-label={`Reset password of ${u.username}`}>Reset password</Button>
                        )}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
