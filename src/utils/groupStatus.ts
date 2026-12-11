// The statuses that put a GROUP in the archive. GET /groups sends ACTIVE or ARCHIVE
// (PATCH /groups/{id}/toggle-status flips between them); the other two are accepted
// in case the backend ever names it differently. The Groups page's "Archive" filter
// and the group page share this one list.
export const ARCHIVED_GROUP_STATUSES = ["ARCHIVE", "ARCHIVED", "INACTIVE"];

export const isArchivedGroupStatus = (status: string | null | undefined): boolean =>
  ARCHIVED_GROUP_STATUSES.includes(String(status ?? "").toUpperCase());
