export type UserStatus = "ACTIVE" | "INACTIVE";

// "Lavozimlar" (positions) module — referenced by id from CreateUserRequest/
// UpdateUserRequest.rolePermissionId, but no GET endpoint listing available
// RolePermission records has been documented anywhere in this app yet, so
// only the nested read-shape (as returned inline on a StaffUser) is typed
// here; there's no way to build a real dropdown for it until one exists.
export interface RolePermissionRef {
  id: string;
  name: string;
}

export interface StaffUserBranchRef {
  branchId: string;
  branch: { id: string; name: string };
}

// GET /users: {success, data: [{id, name, email, phone, role, rolePermission, photo, status,
// createdAt, branches}]}; `branches` prefills the edit form's branch picker and `jobTitle`
// round-trips too. No meta was seen, so pagination meta is optional like every list envelope that
// is not fully documented.
export interface StaffUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  rolePermission: RolePermissionRef | null;
  // Every assigned position when the backend returns the full list (a user
  // can hold several; `rolePermission` above is only the primary one).
  rolePermissions: RolePermissionRef[];
  jobTitle: string | null;
  photo: string | null;
  status: UserStatus | string;
  createdAt: string | null;
  branches: StaffUserBranchRef[];
}

// GET /users/{id}/for-edit: {id, name, email, phone, rolePermissionId, photo, gender, birthdate,
// branchIds}, the dedicated edit-prefill shape: no `role`/`status`/`createdAt`, but `gender`,
// `birthdate` and `branchIds` flat, which StaffUser does not expose.
export interface StaffUserForEdit {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  // The primary position, as the backend names it.
  rolePermissionId: string | null;
  // Every position id the response names, primary first — just
  // [rolePermissionId] when the backend only sends the one.
  rolePermissionIds: string[];
  jobTitle: string | null;
  photo: string | null;
  gender: string | null;
  birthdate: string | null;
  branchIds: string[];
}

export interface UsersRequest {
  search?: string;
  status?: UserStatus;
  page?: number;
  limit?: number;
  branchId?: string;
}

export interface UsersMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface UsersResult {
  rows: StaffUser[];
  meta: UsersMeta;
}

// POST /users — Swagger: multipart/form-data. name* and rolePermissionId*
// are the only required fields; email/phone are each optional but at least
// one must be supplied (also usable as the login identifier per the
// field descriptions) — enforced client-side since Swagger doesn't specify
// which one to prefer.
export interface CreateUserRequest {
  name: string;
  rolePermissionId: string;
  email?: string;
  phone?: string;
  password?: string;
  role?: string;
  photo?: File;
  branchIds?: string[];
  birthdate?: string;
  gender?: string;
  jobTitle?: string;
}

export interface UpdateUserRequest extends Partial<Omit<CreateUserRequest, "name" | "rolePermissionId">> {
  id: string;
  name?: string;
  rolePermissionId?: string;
}

export interface UserActionResponse {
  success?: boolean;
  message?: string;
  data?: unknown;
}

// GET /users/select?branchId= (branchId required) — "Faqat id, ism, rasm
// qaytaradi."
export interface UserSelectOption {
  id: string;
  name: string;
  photo: string | null;
}
