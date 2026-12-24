export type ImportState = "created" | "uploading" | "validating" | "needs_review" | "ready" | "publishing" | "published" | "failed" | "cancelled" | "expired";
export type ImportFileState = "pending" | "uploading" | "uploaded" | "verified" | "duplicate" | "excluded" | "promoted" | "failed";
export type DicomStatus = "pending" | "valid" | "invalid" | "undetermined";

export interface ImportCreate {
  expected_file_count: number;
  expected_total_bytes: number;
}

export interface ImportLimits {
  max_file_count: number;
  max_total_bytes: number;
  max_file_bytes: number;
  max_upload_attempts: number;
  ttl_seconds: number;
}

export interface ImportView extends ImportCreate {
  id: string;
  study_id: string;
  created_by: string;
  state: ImportState;
  revision: number;
  progress: {
    registered_file_count: number;
    received_file_count: number;
    received_bytes: number;
    failed_file_count: number;
  };
  limits: ImportLimits;
  retryable: boolean | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
  published_at: string | null;
  supports_original_filename?: boolean;
}

export interface ImportFileCreate {
  client_file_id: string;
  size_bytes: number;
  sha256: string;
  original_filename?: string;
}

export interface ImportFileView {
  id: string;
  client_file_id: string;
  declared_size: number;
  declared_sha256: string;
  original_filename?: string | null;
  actual_size: number | null;
  actual_sha256: string | null;
  state: ImportFileState;
  dicom_status: DicomStatus;
  upload_attempt: number;
  result_codes: string[] | null;
  transport_verified: boolean;
}

export interface ImportFileBatchView {
  files: ImportFileView[];
  revision: number;
}

export interface UploadAuthorization {
  file: ImportFileView;
  upload_url: string | null;
  expires_in: number | null;
  headers: Record<string, string>;
  revision: number;
}

export interface CleanupView {
  deleted_count: number;
  deferred_until: string | null;
  needs_recheck: boolean;
}
