"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/shared/button";
import { Spinner } from "@/components/ui/shared/spinner";
import { useToast } from "@/components/ui/shared/toast";
import { ApiError, NetworkError } from "@/lib/api/client";
import { createReportsApi } from "@/lib/api/reports";
import { can } from "@/lib/auth/can";
import { useAuth } from "@/lib/auth/use-auth";
import { downloadBlob, printPdf } from "./file-actions";
import { reportDef } from "./report-config";
import { ReportFilters } from "./report-filters";
import { formatReportCell, isNumericColumn } from "./report-format";
import { buildReportSearch, defaultFilters, missingFilter, periodProblem, reportFileName } from "./report-query";
import type { ReportColumn, ReportResult, ReportRow } from "./report.types";

const messageOf = (err: unknown) =>
  err instanceof NetworkError
    ? "Could not reach the server. Check your connection and try again."
    : err instanceof ApiError && err.status < 500
      ? err.message
      : "The server is not responding right now. Please try again in a moment.";

function DataTable({ columns, rows, totals }: { columns: ReportColumn[]; rows: ReportRow[]; totals?: ReportRow }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="border-b border-gray-200 text-xs tracking-wide text-gray-500 uppercase">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`px-4 py-3 ${isNumericColumn(c) ? "text-right" : ""}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-gray-100 align-top">
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-2 break-words ${isNumericColumn(c) ? "text-right tabular-nums" : ""}`}>
                  {formatReportCell(c, r[c.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {totals && (
          <tfoot>
            <tr className="border-t border-gray-300 bg-gray-50 font-semibold">
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-2 ${isNumericColumn(c) ? "text-right tabular-nums" : ""}`}>
                  {formatReportCell(c, totals[c.key])}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

type Loaded = { search: string; result?: ReportResult; error?: string };

/** One report: filters, the figures on screen, and Print / PDF / Excel of exactly what is on screen. */
export function ReportView({ name }: { name: string }) {
  const def = reportDef(name);
  if (!def) notFound();
  return <Report key={def.name} def={def} />;
}

function Report({ def }: { def: NonNullable<ReturnType<typeof reportDef>> }) {
  const { client, user } = useAuth();
  const toast = useToast();
  const api = useMemo(() => createReportsApi(client), [client]);
  const allowed = !def.adminOnly || can(user?.role, "report.audit");

  const [values, setValues] = useState(() => defaultFilters(def));
  const [debounced, setDebounced] = useState(values);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState<"print" | "pdf" | "xlsx" | null>(null);

  // Text boxes are sent after a short pause; the other controls change at once.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(values), 300);
    return () => clearTimeout(t);
  }, [values]);

  const missing = missingFilter(def, debounced);
  const problem = periodProblem(debounced);
  const ready = allowed && !missing && !problem;
  const search = buildReportSearch(def, debounced);
  const loading = ready && loaded?.search !== search;

  useEffect(() => {
    if (!ready) return;
    let current = true;
    api
      .get(def.name, search)
      .then((result) => current && setLoaded({ search, result }))
      .catch((err: unknown) => current && setLoaded({ search, error: messageOf(err) }));
    return () => {
      current = false;
    };
  }, [api, def.name, ready, search]);

  const result = loaded?.search === search ? loaded.result : undefined;
  const error = loaded?.search === search ? loaded.error : undefined;

  async function run(kind: "print" | "pdf" | "xlsx") {
    setBusy(kind);
    try {
      const blob = await api.getBlob(def.name, kind === "xlsx" ? "xlsx" : "pdf", search);
      if (kind === "print") printPdf(blob);
      else downloadBlob(blob, reportFileName(def.name, kind));
    } catch (err) {
      toast.error(messageOf(err));
    } finally {
      setBusy(null);
    }
  }

  const canExport = ready && !!result && !loading && busy === null;

  return (
    <section>
      <Link href="/report" className="inline-flex items-center gap-1 rounded text-sm font-medium text-brand-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> All reports
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">{def.title}</h1>
          <p className="mt-1 text-sm text-gray-600">{def.description}</p>
        </div>
        {allowed && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="h-10 px-3" disabled={!canExport} onClick={() => run("print")}>
              {busy === "print" ? <Spinner size="sm" label={null} /> : <Printer aria-hidden="true" />} Print
            </Button>
            <Button variant="outline" className="h-10 px-3" disabled={!canExport} onClick={() => run("pdf")}>
              {busy === "pdf" ? <Spinner size="sm" label={null} /> : <FileText aria-hidden="true" />} PDF
            </Button>
            <Button variant="outline" className="h-10 px-3" disabled={!canExport} onClick={() => run("xlsx")}>
              {busy === "xlsx" ? <Spinner size="sm" label={null} /> : <FileSpreadsheet aria-hidden="true" />} Excel
            </Button>
          </div>
        )}
      </div>

      {!allowed ? (
        <p role="alert" className="mt-4 rounded-lg bg-white p-8 text-center text-gray-700 shadow-sm">
          Only admins can open this report.
        </p>
      ) : (
        <>
          <ReportFilters fields={def.fields} values={values} onChange={(key, value) => setValues((v) => ({ ...v, [key]: value }))} />

          <div className="mt-4 rounded-lg bg-white shadow-sm" aria-busy={loading}>
            {problem ? (
              <p role="alert" className="p-8 text-center text-red-700">{problem}</p>
            ) : missing ? (
              <p className="p-8 text-center text-gray-600">Choose a {missing.toLowerCase()} to run this report.</p>
            ) : error ? (
              <div role="alert" className="flex flex-col items-center gap-3 p-8 text-center">
                <p className="text-gray-700">{error}</p>
                <Button variant="outline" onClick={() => setLoaded(null)}>Retry</Button>
              </div>
            ) : !result ? (
              <div className="flex justify-center p-8"><Spinner label="Loading report…" /></div>
            ) : (
              <div className={loading ? "opacity-60" : undefined}>
                <div className="space-y-1 border-b border-gray-100 p-4 text-sm text-gray-600">
                  {result.filters.map((f) => (
                    <p key={f} className="break-words">{f}</p>
                  ))}
                  {result.notes.map((n) => (
                    <p key={n} className="text-xs text-gray-500 italic">{n}</p>
                  ))}
                </div>
                {result.truncated && (
                  <p role="status" className="bg-amber-50 px-4 py-2 text-sm text-amber-900">
                    More entries match than are listed. Narrow the period or filters to see the rest.
                  </p>
                )}
                {result.rows.length === 0 ? (
                  <p className="p-8 text-center text-gray-600">No data for these filters.</p>
                ) : (
                  <DataTable columns={result.columns} rows={result.rows} totals={result.totals} />
                )}
                {result.sections?.map((s) => (
                  <div key={s.title} className="border-t border-gray-100">
                    <h2 className="px-4 pt-4 text-base font-semibold text-gray-800">{s.title}</h2>
                    <DataTable columns={s.columns} rows={s.rows} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
