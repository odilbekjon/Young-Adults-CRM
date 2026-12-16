// GET /sms/auto-settings returns a default row per auto-SMS type (the backend creates missing
// ones). The full row shape is known from Swagger only through the PATCH /sms/auto-settings/{type}
// body ({isActive, template}), so the `type` field linking a list item to its path is added too.
export interface AutoSmsSetting {
  id?: string;
  branchId?: string | null;
  type: string;
  isActive: boolean;
  template: string;
}

// GET /sms/auto-settings requires a `branchId` query param (omitting it answers 400 "So'rov
// ma'lumotlari noto'g'ri"), unlike most endpoints where the x-branch-id header is enough. The
// literal "all" is accepted when no specific branch is selected (as teachersApi's teachersSelect).
export interface AutoSmsSettingsRequest {
  branchId: string;
}

export interface AutoSmsSettingsResponse {
  success: boolean;
  message?: string;
  data: AutoSmsSetting[];
}

// PATCH /sms/auto-settings/{type} — Swagger'da tasdiqlangan JSON body.
export interface UpdateAutoSmsSettingRequest {
  type: string;
  isActive: boolean;
  template: string;
}

export interface UpdateAutoSmsSettingResponse {
  success: boolean;
  message?: string;
  data?: AutoSmsSetting;
}

export interface SmsTemplate {
  id: string;
  title: string;
  content: string;
}

export interface SmsTemplatesResponse {
  success: boolean;
  message?: string;
  data: SmsTemplate[];
}

export interface SmsTemplateResponse {
  success: boolean;
  message?: string;
  data: SmsTemplate;
}

// POST /sms/templates — Swagger'da tasdiqlangan JSON body: {title, content}.
export interface CreateSmsTemplateRequest {
  title: string;
  content: string;
}

// PATCH /sms/templates/{id} — bir xil {title, content} body.
export interface UpdateSmsTemplateRequest extends CreateSmsTemplateRequest {
  id: string;
}

export interface DeleteSmsTemplateResponse {
  success: boolean;
  message?: string;
}

// POST /sms/send/students — Swagger: application/json {studentIds (required),
// text?, templateId?}. Either `text` or `templateId` is presumably needed
// for the backend to have anything to send, but only studentIds is marked
// required, so that's the only field enforced client-side too.
export interface SendSmsToStudentsRequest {
  studentIds: string[];
  text?: string;
  templateId?: string;
}

export interface SendSmsToStudentsResponse {
  success?: boolean;
  message?: string;
}

// POST /sms/send/teachers — Swagger: application/json {teacherIds (required),
// text?, templateId?}; same shape as the students endpoint.
export interface SendSmsToTeachersRequest {
  teacherIds: string[];
  text?: string;
  templateId?: string;
}

export interface SendSmsToTeachersResponse {
  success?: boolean;
  message?: string;
}

// GET /sms/history query: search, status, page, limit, branchId, role. Response: {success, message,
// data: {data: [...], total, ...}}, a row being {id, userId, phone, message, status ("FAILED" ...),
// providerError, createdAt, branchId, user: {id, name, role}}. The pagination fields are read
// defensively.
export interface SmsHistoryRequest {
  search?: string;
  status?: string;
  role?: string;
  branchId?: string;
  page?: number;
  limit?: number;
}

export interface SmsHistoryRow {
  id: string;
  phone: string;
  message: string;
  status: string;
  providerError: string | null;
  createdAt: string;
  userName: string;
  userRole: string;
}

export interface SmsHistoryResult {
  rows: SmsHistoryRow[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

// GET/PUT /sms/config — the Eskiz.uz provider credentials ("Eskiz SMS
// sozlamalari"): PUT body {email, password, alias}. GET's response shape is
// undocumented (it 400s while nothing is configured), so it is read
// defensively.
export interface SmsConfig {
  email: string;
  password: string;
  alias: string;
}
