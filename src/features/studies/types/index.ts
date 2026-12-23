export type StudyStatus = "active" | "archived";
export type IngestionStatus = "registered" | "uploading" | "verified" | "failed";

export interface StudyPageParams {
  page?: number;
  size?: number;
}

export interface StudyListParams extends StudyPageParams {
  status?: StudyStatus;
  assigned_radiologist_id?: string;
}

export interface StudyPage<T> {
  data: T[];
  total: number;
  page: number;
  size: number;
}

export interface StudyResponse<T> {
  data: T;
  message: string;
}

export interface RadiologistReference {
  id: string;
  first_name: string;
  last_name: string;
}

export interface PatientReference extends RadiologistReference {
  patient_code: string;
}

export interface StudyCreateRequest {
  patient_id: string;
  title: string;
  study_date: string | null;
}

export interface StudyUpdateRequest {
  title?: string;
  study_date?: string | null;
}

export interface StudyListView {
  id: string;
  patient_id: string;
  patient: PatientReference;
  assigned_radiologist_id: string | null;
  assigned_radiologist: RadiologistReference | null;
  title: string;
  study_date: string | null;
  status: StudyStatus;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudyView extends StudyListView {
  study_instance_uid: string | null;
  archive_reason: string | null;
  created_by: string;
  updated_by: string;
}

export interface PatientStudyView {
  id: string;
  title: string;
  study_date: string | null;
  availability_status: "available";
}

export interface SeriesListView {
  id: string;
  study_id: string;
  modality: "CT";
  label: string | null;
  series_number: number | null;
  ingestion_status: IngestionStatus;
  instance_count: number;
  rows: number | null;
  columns: number | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}
