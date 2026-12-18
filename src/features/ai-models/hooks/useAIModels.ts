import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useAuth } from "@/features/auth/context/AuthContext";
import { extractApiError } from "@/lib/api/errors";
import { aiModelsService } from "../services/aiModels.service";
import type {
  AIDefaultModelChangeRequest,
  AIModelCreateRequest,
  AIModelVersionCreateRequest,
  AIModelVersionStatusChangeRequest,
  AITaskType,
  ListAIModelsParams,
  ListAIModelVersionsParams,
} from "../types";
import { canManageAIModels, hasAIModelPermission, type AIModelReadPermission } from "../utils/aiModels.utils";

function useAIModelManageMutation<TVariables, TData>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidate: (client: ReturnType<typeof useQueryClient>, variables: TVariables) => Promise<void>,
  refreshOnConflict = false
) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const client = useQueryClient();
  const allowed =
    !isLoading &&
    isAuthenticated &&
    canManageAIModels(user);
  return useMutation({
    retry: false,
    mutationFn: (variables: TVariables) => {
      if (!allowed) throw new Error("No tienes permiso para administrar el Model Registry.");
      return mutationFn(variables);
    },
    onSuccess: (_data, variables) => invalidate(client, variables),
    onError: async (error, variables) => {
      if (refreshOnConflict && extractApiError(error).status === 409) {
        await invalidate(client, variables);
      }
    },
  });
}

export function useSetAIDefaultModelMutation() {
  return useAIModelManageMutation(
    (payload: AIDefaultModelChangeRequest) => aiModelsService.setDefaultModel(payload),
    async (client) => {
      await client.invalidateQueries({ queryKey: aiModelQueryKeys.all });
    },
    true
  );
}

export function useCreateAIModelMutation() {
  return useAIModelManageMutation(
    (payload: AIModelCreateRequest) => aiModelsService.createModel(payload),
    async (client) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: aiModelQueryKeys.lists() }),
        client.invalidateQueries({ queryKey: aiModelQueryKeys.all }),
      ]);
    }
  );
}

export function useCreateAIModelVersionMutation(modelId: string) {
  return useAIModelManageMutation(
    (payload: AIModelVersionCreateRequest) => aiModelsService.createVersion(modelId, payload),
    async (client) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: aiModelQueryKeys.versions(modelId) }),
        client.invalidateQueries({ queryKey: aiModelQueryKeys.details() }),
      ]);
    }
  );
}

export function useVerifyAIModelVersionMutation(modelId: string, versionId: string) {
  return useAIModelManageMutation(
    () => aiModelsService.verifyVersion(modelId, versionId),
    async (client) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: aiModelQueryKeys.versionDetail(modelId, versionId) }),
        client.invalidateQueries({ queryKey: aiModelQueryKeys.versions(modelId) }),
      ]);
    }
  );
}

export function useChangeAIModelVersionStatusMutation(modelId: string, versionId: string) {
  return useAIModelManageMutation(
    (payload: AIModelVersionStatusChangeRequest) =>
      aiModelsService.changeVersionStatus(modelId, versionId, payload),
    async (client, payload) => {
      const invalidations = [
        client.invalidateQueries({ queryKey: aiModelQueryKeys.versionDetail(modelId, versionId) }),
        client.invalidateQueries({ queryKey: aiModelQueryKeys.versions(modelId) }),
        client.invalidateQueries({ queryKey: aiModelQueryKeys.lists() }),
      ];
      if (payload.status === "available" || payload.status === "retired") {
        invalidations.push(client.invalidateQueries({ queryKey: aiModelQueryKeys.default() }));
      }
      await Promise.all(invalidations);
    }
  );
}

export const aiModelQueryKeys = {
  all: ["ai-models"] as const,
  capabilities: () => [...aiModelQueryKeys.all, "capabilities"] as const,
  lists: () => [...aiModelQueryKeys.all, "list"] as const,
  list: (params: ListAIModelsParams = {}) => [...aiModelQueryKeys.lists(), params] as const,
  details: () => [...aiModelQueryKeys.all, "detail"] as const,
  detail: (modelId: string) => [...aiModelQueryKeys.details(), modelId] as const,
  versions: (modelId: string) => [...aiModelQueryKeys.detail(modelId), "versions"] as const,
  versionList: (modelId: string, params: ListAIModelVersionsParams = {}) =>
    [...aiModelQueryKeys.versions(modelId), "list", params] as const,
  versionDetail: (modelId: string, versionId: string) =>
    [...aiModelQueryKeys.versions(modelId), "detail", versionId] as const,
  default: (taskType: AITaskType = "lung_nodule_segmentation") =>
    [...aiModelQueryKeys.all, "default", taskType] as const,
};

interface QueryOptions {
  enabled?: boolean;
  staleTime?: number;
}

function useRegistryQuery<T>(
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  permission: AIModelReadPermission,
  enabled: boolean,
  staleTime?: number
) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const allowed = !isLoading && isAuthenticated && hasAIModelPermission(user, permission);
  return useQuery({
    queryKey: [...queryKey, allowed ? user?.id : "restricted"],
    queryFn: allowed && enabled ? queryFn : skipToken,
    enabled: allowed && enabled,
    ...(staleTime !== undefined ? { staleTime } : {}),
    retry: (failureCount, error) => {
      const { status } = extractApiError(error);
      return (status === undefined || status >= 500) && failureCount < 1;
    },
  });
}

export function useAIModelsListQuery(params: ListAIModelsParams = {}, options?: QueryOptions) {
  return useRegistryQuery(
    aiModelQueryKeys.list(params),
    () => aiModelsService.listModels(params),
    "ai_models:read",
    options?.enabled ?? true,
    options?.staleTime
  );
}

export function useAIRegistryCapabilitiesQuery(options?: QueryOptions) {
  return useRegistryQuery(aiModelQueryKeys.capabilities(), () => aiModelsService.getCapabilities(), "ai_models:read", options?.enabled ?? true);
}

export function useAIModelDetailQuery(modelId: string, options?: QueryOptions) {
  return useRegistryQuery(
    aiModelQueryKeys.detail(modelId),
    () => aiModelsService.getModel(modelId),
    "ai_models:read",
    Boolean(modelId) && (options?.enabled ?? true),
    options?.staleTime
  );
}

export function useAIModelVersionsQuery(
  modelId: string,
  params: ListAIModelVersionsParams = {},
  options?: QueryOptions
) {
  return useRegistryQuery(
    aiModelQueryKeys.versionList(modelId, params),
    () => aiModelsService.listVersions(modelId, params),
    "ai_models:read",
    Boolean(modelId) && (options?.enabled ?? true),
    options?.staleTime
  );
}

export function useAIModelVersionDetailQuery(
  modelId: string,
  versionId: string,
  options?: QueryOptions
) {
  return useRegistryQuery(
    aiModelQueryKeys.versionDetail(modelId, versionId),
    () => aiModelsService.getVersion(modelId, versionId),
    "ai_models:read",
    Boolean(modelId && versionId) && (options?.enabled ?? true),
    options?.staleTime
  );
}

export function useAIDefaultModelQuery(
  taskType: AITaskType = "lung_nodule_segmentation",
  options?: QueryOptions
) {
  return useRegistryQuery(
    aiModelQueryKeys.default(taskType),
    () => aiModelsService.getDefaultModel(taskType),
    "ai_models:read_default",
    options?.enabled ?? true,
    options?.staleTime
  );
}
