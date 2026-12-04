/**
 * Contracts aligned with FastAPI OpenAPI (/api/v1/users/me/profile-photo).
 */

export type ProfilePhotoAcceptedMimeType = "image/jpeg" | "image/png" | "image/webp";

export type ProfilePhotoStoredMimeType = "image/webp";

export interface ProfilePhotoDownloadData {
  url: string;
  expires_at: string;
  content_type: ProfilePhotoStoredMimeType;
  updated_at: string;
}

export interface ProfilePhotoDownloadResponse {
  data: ProfilePhotoDownloadData;
  message: string;
}

export interface ProfilePhotoMutationData {
  content_type: ProfilePhotoStoredMimeType;
  size_bytes: number;
  updated_at: string;
}

export interface ProfilePhotoMutationResponse {
  data: ProfilePhotoMutationData;
  message: string;
}

export type ProfilePhotoErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FILE_TOO_LARGE"
  | "INVALID_FORMAT"
  | "STORAGE_UNAVAILABLE"
  | "NETWORK_ERROR"
  | "UNKNOWN";

export interface ProfilePhotoError {
  kind: ProfilePhotoErrorCode;
  status?: number;
  code?: string;
  message: string;
  isRetryable: boolean;
}

export type ProfilePhotoValidationErrorCode = "EMPTY_FILE" | "INVALID_FORMAT" | "FILE_TOO_LARGE";

export interface ProfilePhotoValidationResult {
  valid: boolean;
  code?: ProfilePhotoValidationErrorCode;
  message?: string;
}
