import type { ReportName, ReportResult } from "@/features/reports/report.types";
import type { ApiClient } from "./client";

const BASE = "/reports";

/** Typed calls for the report endpoints. `search` is the query string from `buildReportSearch`, with its leading `?`. */
export function createReportsApi(client: Pick<ApiClient, "request" | "requestBlob">) {
  return {
    get: (name: ReportName, search: string, init?: { signal?: AbortSignal }) => client.request<ReportResult>(`${BASE}/${name}${search}`, init),
    /** The same report as a PDF or an Excel file. */
    getBlob: (name: ReportName, format: "pdf" | "xlsx", search: string) => client.requestBlob(`${BASE}/${name}/${format}${search}`),
  };
}

export type ReportsApi = ReturnType<typeof createReportsApi>;
