// GET /api/v1/reasons query: search / status / page / limit / branchId. `branchId` is omitted from
// the request types below because baseApi already sends the selected branch as `x-branch-id` (and
// `x-lang`) on every request; the exception is POST, where Swagger marks branchId as a required
// query parameter.
export type ReasonStatus = "ACTIVE" | "INACTIVE";

// Swagger documents the reasons endpoints' parameters but never expands the
// Responses section, so fields beyond id/name are modeled defensively
// (optional/nullable) — the same approach archivesApi/types.d.ts already
// takes for the archive rows.
export interface Reason {
  id: string;
  name: string;
  // Present in the POST/PATCH request body ({name, type}) but with no
  // documented value domain (no enum, no example beyond "string"), so it is
  // typed loosely and never sent with a made-up value — see reasonsApi.tsx.
  type?: string | null;
  status?: ReasonStatus | string | null;
  branchId?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  // GET /reasons rows embed the creator ({id,name,phone,photo}).
  createdBy?: {
    id: string;
    name?: string | null;
    phone?: string | null;
    photo?: string | null;
  } | null;
}

export interface ReasonsRequest {
  search?: string;
  status?: ReasonStatus;
  page?: number;
  limit?: number;
  // Optional explicit scope: "all" or a branch UUID (Swagger). Omitted ->
  // the x-branch-id header alone decides (existing callers unchanged).
  branchId?: string;
}

export interface ReasonsResponse {
  success: boolean;
  message?: string;
  data: Reason[];
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface ReasonResponse {
  success: boolean;
  message?: string;
  data: Reason;
}

// GET /reasons/select: the active-reasons shortlist for dropdowns.
export interface ReasonSelectOption {
  id: string;
  name: string;
}

// POST /reasons — Swagger: branchId is a required *query* parameter, body is
// application/json {name, type}.
export interface CreateReasonRequest {
  branchId: string;
  name: string;
  type?: string;
}

// PATCH /reasons/{id} — application/json {name, type}, id in the path.
export interface UpdateReasonRequest {
  id: string;
  name?: string;
  type?: string;
}

export interface DeleteReasonResponse {
  success: boolean;
  message?: string;
}

export interface ToggleReasonStatusResponse {
  success: boolean;
  message?: string;
  data?: Reason;
}
