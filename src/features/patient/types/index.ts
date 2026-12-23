import type { ExtractedApiError } from "@/lib/api/errors";

/**
 * Allowed lifecycle statuses for a patient dossier.
 */
export type PatientStatus = "active" | "inactive" | "archived";

/**
 * Allowed biological/administrative sex values accepted by the backend.
 */
export type PatientSex = "female" | "male" | "other" | "unknown";

/**
 * Public patient projection returned by list, create, update, status, link/unlink, and /patients/me.
 * Deliberately excludes sensitive identification fields and internal research_code.
 */
export interface PatientPublicResponse {
  id: string;
  patient_code: string;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  sex: PatientSex | null;
  status: PatientStatus;
  created_at: string;
  updated_at: string;
  user_id: string | null;
  has_profile_photo?: boolean;
}

/**
 * Sensitive patient projection returned by GET /api/v1/patients/{patient_id}
 * only when the caller holds the `patients:read_sensitive` permission.
 * Note: `research_code` is internal to the backend and never exposed by the API.
 */
export interface PatientSensitiveResponse extends PatientPublicResponse {
  identification_type?: string | null;
  identification_number?: string | null;
}

/**
 * Union response for GET /api/v1/patients/{patient_id}, depending on caller permissions.
 */
export type PatientDetailResponse = PatientPublicResponse | PatientSensitiveResponse;

/**
 * Paginated collection response returned by GET /api/v1/patients.
 */
export interface PaginatedPatientsResponse {
  data: PatientPublicResponse[];
  total: number;
  page: number;
  size: number;
}

/**
 * Query parameters supported by GET /api/v1/patients.
 */
export interface ListPatientsParams {
  page?: number;
  size?: number;
  status?: PatientStatus | "";
  search?: string;
}

/**
 * Request body for POST /api/v1/patients.
 * Backend forbids extra properties such as `research_code`.
 */
export interface PatientCreateRequest {
  first_name: string;
  last_name: string;
  birth_date?: string | null;
  sex?: PatientSex | null;
  identification_type?: string | null;
  identification_number?: string | null;
}

/**
 * Request body for PATCH /api/v1/patients/{patient_id}.
 * Backend forbids extra properties such as `research_code`.
 */
export interface PatientUpdateRequest {
  first_name?: string | null;
  last_name?: string | null;
  birth_date?: string | null;
  sex?: PatientSex | null;
  identification_type?: string | null;
  identification_number?: string | null;
}

/**
 * Request body for PATCH /api/v1/patients/{patient_id}/status.
 */
export interface PatientStatusRequest {
  status: PatientStatus;
}

/**
 * Request body for PUT /api/v1/patients/{patient_id}/user.
 */
export interface PatientLinkRequest {
  user_id: string;
}

/** Clinical authorization to initiate studies for a patient. */
export interface PatientRadiologistAccess {
  id: string;
  patient_id: string;
  radiologist_id: string;
  granted_by: string;
  granted_at: string;
  revoked_by: string | null;
  revoked_at: string | null;
}

/**
 * Error codes returned by FastAPI patient endpoints or network layer.
 */
export type PatientErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "RESOURCE_NOT_FOUND"
  | "RESOURCE_CONFLICT"
  | "VALIDATION_ERROR"
  | "ACCOUNT_INACTIVE"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "ERR_NETWORK"
  | (string & {});

/**
 * Standard FastAPI ErrorResponse payload for patient endpoints.
 */
export interface PatientApiErrorResponse {
  error: {
    code: PatientErrorCode;
    message: string;
  };
}

/**
 * Normalized API error extracted by `extractApiError` for patient operations.
 */
export interface PatientApiError extends ExtractedApiError {
  code?: PatientErrorCode;
}

/**
 * Type guard to detect whether a patient detail response includes sensitive identification fields.
 */
export function isSensitivePatientResponse(
  patient: PatientDetailResponse
): patient is PatientSensitiveResponse {
  return "identification_type" in patient || "identification_number" in patient;
}
