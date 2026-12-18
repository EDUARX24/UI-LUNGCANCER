import { apiClient } from "@/lib/api/client";
import { extractApiError } from "@/lib/api/errors";
import type {
  AICheckpointUploadUrlRequest,
  AICheckpointUploadUrlResponse,
  AIDefaultModelConfig,
  AIDefaultModelChangeRequest,
  AIModel,
  AIModelVersion,
  AIModelCreateRequest,
  AIModelVersionCreateRequest,
  AIModelVersionStatusChangeRequest,
  AIRegistryResponse,
  AIRegistryCapabilities,
  AITaskType,
  ListAIModelsParams,
  ListAIModelVersionsParams,
  PaginatedAIModelsResponse,
  PaginatedAIModelVersionsResponse,
} from "../types";

export const aiModelsService = {
  async getCapabilities(): Promise<AIRegistryCapabilities> {
    const response = await apiClient.get<AIRegistryResponse<AIRegistryCapabilities>>("/ai-models/capabilities");
    return response.data.data;
  },
  async setDefaultModel(payload: AIDefaultModelChangeRequest): Promise<AIDefaultModelConfig> {
    if (!Number.isSafeInteger(payload.expected_revision) || payload.expected_revision < 0) {
      throw new Error("Se requiere una revisión válida para cambiar el modelo predeterminado.");
    }
    const response = await apiClient.put<AIRegistryResponse<AIDefaultModelConfig>>(
      "/ai-models/default", payload
    );
    return response.data.data;
  },
  async createModel(payload: AIModelCreateRequest): Promise<AIModel> {
    const response = await apiClient.post<AIRegistryResponse<AIModel>>("/ai-models", payload);
    return response.data.data;
  },

  async createCheckpointUploadUrl(
    modelId: string,
    payload: AICheckpointUploadUrlRequest
  ): Promise<AICheckpointUploadUrlResponse> {
    const response = await apiClient.post<AIRegistryResponse<AICheckpointUploadUrlResponse>>(
      `/ai-models/${encodeURIComponent(modelId)}/checkpoints/upload-url`,
      payload
    );
    return response.data.data;
  },

  uploadCheckpointToR2(
    uploadUrl: string,
    file: File,
    requiredHeaders: Record<string, string> = {},
    onProgress?: (percent: number) => void
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      for (const [key, value] of Object.entries(requiredHeaders)) {
        if (key.toLowerCase() === "content-length") continue;
        xhr.setRequestHeader(key, value);
      }
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0 && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100);
          resolve();
        } else {
          reject(new Error(`Error al subir el checkpoint a R2 (HTTP ${xhr.status}).`));
        }
      };
      xhr.onerror = () => {
        reject(new Error("No se pudo conectar con Cloudflare R2 para subir el checkpoint. Verifica la política CORS del bucket."));
      };
      xhr.onabort = () => {
        reject(new Error("La subida del checkpoint fue cancelada."));
      };
      xhr.send(file);
    });
  },

  async createVersion(
    modelId: string,
    payload: AIModelVersionCreateRequest
  ): Promise<AIModelVersion> {
    const response = await apiClient.post<AIRegistryResponse<AIModelVersion>>(
      `/ai-models/${encodeURIComponent(modelId)}/versions`,
      payload
    );
    return response.data.data;
  },

  async verifyVersion(modelId: string, versionId: string): Promise<AIModelVersion> {
    const response = await apiClient.post<AIRegistryResponse<AIModelVersion>>(
      `/ai-models/${encodeURIComponent(modelId)}/versions/${encodeURIComponent(versionId)}/verify`,
      undefined,
      { timeout: 180000 }
    );
    return response.data.data;
  },

  async changeVersionStatus(
    modelId: string,
    versionId: string,
    payload: AIModelVersionStatusChangeRequest
  ): Promise<AIModelVersion> {
    const response = await apiClient.patch<AIRegistryResponse<AIModelVersion>>(
      `/ai-models/${encodeURIComponent(modelId)}/versions/${encodeURIComponent(versionId)}/status`,
      payload
    );
    return response.data.data;
  },
  async listModels(params: ListAIModelsParams = {}): Promise<PaginatedAIModelsResponse> {
    const { page = 1, size = 20, code, task_type, status } = params;
    const response = await apiClient.get<PaginatedAIModelsResponse>("/ai-models", {
      params: { page, size, code: code?.trim() || undefined, task_type, status },
    });
    return response.data;
  },

  async getModel(modelId: string): Promise<AIModel> {
    const response = await apiClient.get<AIRegistryResponse<AIModel>>(
      `/ai-models/${encodeURIComponent(modelId)}`
    );
    return response.data.data;
  },

  async listVersions(
    modelId: string,
    params: ListAIModelVersionsParams = {}
  ): Promise<PaginatedAIModelVersionsResponse> {
    const { page = 1, size = 20, version, status } = params;
    const response = await apiClient.get<PaginatedAIModelVersionsResponse>(
      `/ai-models/${encodeURIComponent(modelId)}/versions`,
      { params: { page, size, version: version?.trim() || undefined, status } }
    );
    return response.data;
  },

  async getVersion(modelId: string, versionId: string): Promise<AIModelVersion> {
    const response = await apiClient.get<AIRegistryResponse<AIModelVersion>>(
      `/ai-models/${encodeURIComponent(modelId)}/versions/${encodeURIComponent(versionId)}`
    );
    return response.data.data;
  },

  async getDefaultModel(
    taskType: AITaskType = "lung_nodule_segmentation"
  ): Promise<AIDefaultModelConfig | null> {
    try {
      const response = await apiClient.get<AIRegistryResponse<AIDefaultModelConfig>>(
        "/ai-models/default",
        { params: { task_type: taskType } }
      );
      return response.data.data;
    } catch (error) {
      const { status, code } = extractApiError(error);
      if (status === 404 && code === "RESOURCE_NOT_FOUND") return null;
      throw error;
    }
  },
};
