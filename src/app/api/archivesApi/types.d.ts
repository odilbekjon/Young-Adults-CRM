// GET /api/v1/archives — confirmed via Swagger: page/limit + search (name or
// phone) + status/branchId/role/reasonId/startDate/endDate. `x-branch-id` and
// `x-lang` are sent centrally by baseApi's prepareHeaders (same as every other
// module), so they aren't part of this request type.
export type ArchiveStatus = "ACTIVE" | "INACTIVE";

export type ArchiveRole = "SUPERADMIN" | "ADMIN" | "TEACHER" | "STUDENT";

export interface ArchivesRequest {
  page?: number;
  limit?: number;
  search?: string;
  status?: ArchiveStatus;
  branchId?: string;
  role?: ArchiveRole;
  reasonId?: string;
  startDate?: string;
  endDate?: string;
}

// The shape the Archive page consumes: normalizeArchiveRecord maps whichever field names the
// backend sends onto it (a STUDENT row sends leaveReason / leaveNote / deletedById rather than
// reason / comment / archivedBy). Rows of teachers and staff were not seen.
export interface ArchiveBranchRef {
  id: string;
  name: string;
}

export interface ArchiveReasonRef {
  id: string;
  name: string;
}

export interface ArchivedByRef {
  id: string;
  name: string;
}

export interface ArchiveRecord {
  id: string;
  name: string;
  phone?: string | null;
  role?: ArchiveRole | string | null;
  balance?: number | null;
  branch?: ArchiveBranchRef | null;
  reason?: ArchiveReasonRef | null;
  reasonId?: string | null;
  comment?: string | null;
  archivedBy?: ArchivedByRef | null;
  // Id of the staff member (GET /archives sends deletedById); archivedBy.name is
  // empty when the backend sends no name, so the page looks this id up.
  archivedById?: string | null;
  archivedAt?: string | null;
  status?: ArchiveStatus | string | null;
}

export interface ArchivesResponse {
  success: boolean;
  message?: string;
  data: ArchiveRecord[];
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}
