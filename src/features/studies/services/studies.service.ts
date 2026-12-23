import { apiClient } from "@/lib/api/client";
import type {
  PatientStudyView,
  PatientReference,
  StudyCreateRequest,
  StudyUpdateRequest,
  SeriesListView,
  StudyListParams,
  StudyListView,
  StudyPage,
  StudyPageParams,
  StudyResponse,
  StudyView,
} from "../types";

function pageParams(params: StudyPageParams) {
  return { page: params.page ?? 1, size: params.size ?? 20 };
}

export const studiesService = {
  async listEligiblePatients(params: StudyPageParams = {}, signal?: AbortSignal) {
    const response = await apiClient.get<StudyPage<PatientReference>>("/studies/eligible-patients", {
      params: pageParams(params), signal,
    });
    return response.data;
  },

  async createStudy(payload: StudyCreateRequest, key: string) {
    const response = await apiClient.post<StudyResponse<StudyView>>("/studies", payload, {
      headers: { "Idempotency-Key": key },
    });
    return response.data.data;
  },

  async updateStudy(studyId: string, payload: StudyUpdateRequest) {
    const response = await apiClient.patch<StudyResponse<StudyView>>(
      `/studies/${encodeURIComponent(studyId)}`, payload
    );
    return response.data.data;
  },

  async listStudies(params: StudyListParams = {}, signal?: AbortSignal) {
    const response = await apiClient.get<StudyPage<StudyListView>>("/studies", {
      params: {
        ...pageParams(params),
        status: params.status,
        assigned_radiologist_id: params.assigned_radiologist_id,
      },
      signal,
    });
    return response.data;
  },

  async getStudy(studyId: string, signal?: AbortSignal) {
    const response = await apiClient.get<StudyResponse<StudyView>>(
      `/studies/${encodeURIComponent(studyId)}`, { signal }
    );
    return response.data.data;
  },

  async listSeries(studyId: string, params: StudyPageParams = {}, signal?: AbortSignal) {
    const response = await apiClient.get<StudyPage<SeriesListView>>(
      `/studies/${encodeURIComponent(studyId)}/series`, { params: pageParams(params), signal }
    );
    return response.data;
  },

  // These projections are reserved for authenticated PATIENT accounts by FastAPI.
  async listMyStudies(params: StudyPageParams = {}, signal?: AbortSignal) {
    const response = await apiClient.get<StudyPage<PatientStudyView>>("/studies/me", {
      params: pageParams(params), signal,
    });
    return response.data;
  },

  async getMyStudy(studyId: string, signal?: AbortSignal) {
    const response = await apiClient.get<StudyResponse<PatientStudyView>>(
      `/studies/me/${encodeURIComponent(studyId)}`, { signal }
    );
    return response.data.data;
  },
};
