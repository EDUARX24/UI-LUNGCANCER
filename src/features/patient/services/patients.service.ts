import { apiClient } from "@/lib/api/client";
import type { PaginatedResponse } from "@/features/admin/types";
import type { StudyResponse } from "@/features/studies/types";
import type {
  ListPatientsParams,
  PatientRadiologistAccess,
  PaginatedPatientsResponse,
  PatientCreateRequest,
  PatientDetailResponse,
  PatientLinkRequest,
  PatientPublicResponse,
  PatientStatusRequest,
  PatientUpdateRequest,
} from "../types";

export const patientsService = {
  async listPatientRadiologists(patientId: string, page: number, size: number, signal?: AbortSignal) {
    const response = await apiClient.get<PaginatedResponse<PatientRadiologistAccess>>(
      `/patients/${encodeURIComponent(patientId)}/radiologists`, { params: { page, size }, signal }
    );
    return response.data;
  },

  async grantPatientRadiologist(patientId: string, radiologistId: string) {
    const response = await apiClient.put<StudyResponse<PatientRadiologistAccess>>(
      `/patients/${encodeURIComponent(patientId)}/radiologists/${encodeURIComponent(radiologistId)}`
    );
    return response.data.data;
  },

  async revokePatientRadiologist(patientId: string, radiologistId: string) {
    await apiClient.delete(`/patients/${encodeURIComponent(patientId)}/radiologists/${encodeURIComponent(radiologistId)}`);
  },
  /**
   * Lists patients with server-side pagination and filters (Admin only)
   * GET /api/v1/patients
   */
  async listPatients(params: ListPatientsParams = {}): Promise<PaginatedPatientsResponse> {
    const query: Record<string, string | number> = {
      page: params.page ?? 1,
      size: params.size ?? 20,
    };
    if (params.status) query.status = params.status;
    if (params.search?.trim()) query.search = params.search.trim();

    const response = await apiClient.get<PaginatedPatientsResponse>("/patients", {
      params: query,
    });
    return response.data;
  },

  /**
   * Creates a new patient dossier (Admin only)
   * POST /api/v1/patients
   */
  async createPatient(payload: PatientCreateRequest): Promise<PatientPublicResponse> {
    const response = await apiClient.post<PatientPublicResponse>("/patients", payload);
    return response.data;
  },

  /**
   * Fetches the patient profile linked to the currently authenticated user
   * GET /api/v1/patients/me
   */
  async getMyPatient(): Promise<PatientPublicResponse> {
    const response = await apiClient.get<PatientPublicResponse>("/patients/me");
    return response.data;
  },

  /**
   * Fetches a single patient dossier by ID (returns sensitive ID fields only with patients:read_sensitive)
   * GET /api/v1/patients/{patient_id}
   */
  async getPatient(patientId: string): Promise<PatientDetailResponse> {
    const response = await apiClient.get<PatientDetailResponse>(
      `/patients/${encodeURIComponent(patientId)}`
    );
    return response.data;
  },

  /**
   * Partially updates a patient dossier (Admin only)
   * PATCH /api/v1/patients/{patient_id}
   */
  async updatePatient(
    patientId: string,
    payload: PatientUpdateRequest
  ): Promise<PatientPublicResponse> {
    const response = await apiClient.patch<PatientPublicResponse>(
      `/patients/${encodeURIComponent(patientId)}`,
      payload
    );
    return response.data;
  },

  /**
   * Updates a patient lifecycle status: active, inactive, or archived (Admin only)
   * PATCH /api/v1/patients/{patient_id}/status
   */
  async updatePatientStatus(
    patientId: string,
    payload: PatientStatusRequest
  ): Promise<PatientPublicResponse> {
    const response = await apiClient.patch<PatientPublicResponse>(
      `/patients/${encodeURIComponent(patientId)}/status`,
      payload
    );
    return response.data;
  },

  /**
   * Links a patient dossier to an active user account with PATIENT role (Admin only)
   * PUT /api/v1/patients/{patient_id}/user
   */
  async linkPatientUser(
    patientId: string,
    payload: PatientLinkRequest
  ): Promise<PatientPublicResponse> {
    const response = await apiClient.put<PatientPublicResponse>(
      `/patients/${encodeURIComponent(patientId)}/user`,
      payload
    );
    return response.data;
  },

  /**
   * Unlinks the user account from a patient dossier (Admin only)
   * DELETE /api/v1/patients/{patient_id}/user
   */
  async unlinkPatientUser(patientId: string): Promise<PatientPublicResponse> {
    const response = await apiClient.delete<PatientPublicResponse>(
      `/patients/${encodeURIComponent(patientId)}/user`
    );
    return response.data;
  },
};
