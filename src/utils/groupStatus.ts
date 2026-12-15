// The statuses that put a GROUP in the archive. GET /groups sends ACTIVE or ARCHIVE
// on a row (PATCH /groups/{id}/toggle-status flips between them), while its `status`
// QUERY takes ACTIVE/INACTIVE (Swagger) and INACTIVE selects the archived groups; the
// other names are accepted in case a row ever carries them. The Groups page's
// "Archive" filter and the group page share this one list.
export const ARCHIVED_GROUP_STATUSES = ["ARCHIVE", "ARCHIVED", "INACTIVE"];

export const isArchivedGroupStatus = (status: string | null | undefined): boolean =>
  ARCHIVED_GROUP_STATUSES.includes(String(status ?? "").toUpperCase());
