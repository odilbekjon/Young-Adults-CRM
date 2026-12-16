// GET /role-permissions/select: the short list of all active positions (lavozim), used by the staff
// create/edit form's position picker.
export interface RolePermissionSelectOption {
  id: string;
  name: string;
}

// POST /role-permissions/{id}/assign-user/{userId} and DELETE
// /role-permissions/{id}/remove-user/{userId} — AUTH_ROLE_DOCS.md §14/§15.
// Both take no body; assign is idempotent (succeeds even if already
// assigned), matching the doc's "Lavozim allaqachon biriktirilgan bo'lsa
// ham muvaffaqiyat qaytadi" note.
export interface RolePermissionAssignmentResponse {
  success?: boolean;
  message?: string;
  data?: {
    userId: string;
    rolePermissionId: string;
    assignedAt: string;
  } | null;
}
