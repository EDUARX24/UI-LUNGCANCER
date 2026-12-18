import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "@/features/auth/context/AuthContext";
import type { UserProfile } from "@/features/auth/types";
import { setAuthTokens } from "@/lib/api/client";
import { extractApiError } from "@/lib/api/errors";
import { aiModelsService } from "@/features/ai-models/services/aiModels.service";
import {
  aiModelQueryKeys,
  useAIDefaultModelQuery,
  useAIModelDetailQuery,
  useAIModelsListQuery,
  useAIModelVersionDetailQuery,
  useAIModelVersionsQuery,
} from "@/features/ai-models/hooks/useAIModels";
import {
  AI_VERSION_STATUS_LABELS,
  formatAIModelErrorMessage,
  hasAIModelPermission,
} from "@/features/ai-models/utils/aiModels.utils";
import type { AIModel, AIModelVersion, AIDefaultModelConfig } from "@/features/ai-models/types";
import { server } from "../../mocks/server";

const timestamp = "2026-12-16T00:00:00Z";
const model: AIModel = {
  id: "11111111-1111-4111-8111-111111111111",
  code: "test-model",
  name: "Modelo simulado",
  task_type: "lung_nodule_segmentation",
  description: null,
  status: "active",
  created_at: timestamp,
  updated_at: timestamp,
  created_by: null,
  updated_by: null,
};
const version: AIModelVersion = {
  id: "22222222-2222-4222-8222-222222222222",
  model_id: model.id,
  version: "1.0.0",
  display_label: "Versión simulada",
  status: "registered",
  architecture_key: "unet2d",
  architecture_config: { class: "UNet2D", in_channels: 6, out_channels: 1, base_channels: 32 },
  in_channels: 6,
  out_channels: 1,
  base_channels: 32,
  input_dimensions: { ndim: 2, min_height: 16, min_width: 16, recommended_height: 512, recommended_width: 512, divisibility_factor: 16 },
  preprocessing_pipeline: "test_pipeline",
  pipeline_config: { hu_window: [-1000, 400], normalization: "min_max_0_1", postprocessing: "sigmoid_binary_threshold" },
  default_threshold: 0.5,
  compatibility: { modalities: ["CT"], supports_cpu: true, supports_gpu: true, framework: "pytorch", artifact_format: "state_dict_pt" },
  verification_status: "pending",
  verification_summary: null,
  verified_at: null,
  verified_by: null,
  activated_at: null,
  retired_at: null,
  retirement_reason: null,
  created_at: timestamp,
  updated_at: timestamp,
  created_by: null,
  updated_by: null,
  artifacts: [{
    id: "33333333-3333-4333-8333-333333333333",
    artifact_role: "checkpoint",
    artifact_format: "state_dict_pt",
    object_key: "test/checkpoint.pt",
    storage_bucket: "test-bucket",
    sha256: "a".repeat(64),
    size_bytes: 100,
    content_type: "application/octet-stream",
    is_primary: true,
    verified_at: null,
  }],
};
const defaultModel: AIDefaultModelConfig = {
  task_type: model.task_type,
  model_id: model.id,
  model_code: model.code,
  model_name: model.name,
  model_version_id: version.id,
  version: version.version,
  display_label: version.display_label,
  architecture_key: version.architecture_key,
  in_channels: 6,
  out_channels: 1,
  base_channels: 32,
  preprocessing_pipeline: version.preprocessing_pipeline,
  default_threshold: 0.5,
  compatibility: { modalities: ["CT"], supports_cpu: true, supports_gpu: true },
  revision: 1,
  updated_at: timestamp,
};
const envelope = <T,>(data: T) => ({ data, message: "Operación completada correctamente." });
const page = <T,>(data: T[]) => ({ data, total: data.length, page: 1, size: 20 });
const errorResponse = (status: number, code: string) =>
  HttpResponse.json({ error: { code, message: "Error simulado" } }, { status });

function mockUser(roles: string[], permissions?: string[]) {
  const user: UserProfile & { permissions?: string[] } = {
    id: "mock-user",
    email: "mock@example.test",
    first_name: "Test",
    last_name: "User",
    roles,
    permissions,
  };
  vi.spyOn(AuthContext, "useAuth").mockReturnValue({
    user, isAuthenticated: true, isLoading: false,
    login: vi.fn(), logout: vi.fn(), logoutAll: vi.fn(),
    refreshToken: vi.fn(), refetchUser: vi.fn(),
  });
}

function createWrapper() {
  const client = new QueryClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { Wrapper, client };
}

describe("Model Registry read contract", () => {
  beforeEach(() => {
    setAuthTokens("mock-token", "mock-csrf");
    server.use(
      http.get("*/ai-models/default", () => HttpResponse.json(envelope(defaultModel))),
      http.get("*/ai-models", () => HttpResponse.json(page([model]))),
      http.get("*/ai-models/:modelId", () => HttpResponse.json(envelope(model))),
      http.get("*/ai-models/:modelId/versions", () => HttpResponse.json(page([version]))),
      http.get("*/ai-models/:modelId/versions/:versionId", () => HttpResponse.json(envelope(version)))
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setAuthTokens(null, null);
  });

  it("sends model filters, pagination and existing Bearer authentication", async () => {
    server.use(http.get("*/ai-models", ({ request }) => {
      expect(request.headers.get("Authorization")).toBe("Bearer mock-token");
      expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
        page: "2", size: "10", code: "test-model", task_type: model.task_type, status: "active",
      });
      return HttpResponse.json({ data: [model], total: 11, page: 2, size: 10 });
    }));
    expect(await aiModelsService.listModels({
      page: 2, size: 10, code: " test-model ", task_type: model.task_type, status: "active",
    })).toEqual({ data: [model], total: 11, page: 2, size: 10 });
  });

  it("handles the model and version detail envelopes and version filters", async () => {
    server.use(http.get("*/ai-models/:modelId/versions", ({ request, params }) => {
      expect(params.modelId).toBe(model.id);
      expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
        page: "1", size: "20", version: "1.0.0", status: "registered",
      });
      return HttpResponse.json(page([version]));
    }));
    expect(await aiModelsService.getModel(model.id)).toEqual(model);
    expect(await aiModelsService.listVersions(model.id, { version: "1.0.0", status: "registered" })).toEqual(page([version]));
    expect(await aiModelsService.getVersion(model.id, version.id)).toEqual(version);
  });

  it("reads the clinical default with its task filter", async () => {
    server.use(http.get("*/ai-models/default", ({ request }) => {
      expect(new URL(request.url).searchParams.get("task_type")).toBe(model.task_type);
      return HttpResponse.json(envelope(defaultModel));
    }));
    expect(await aiModelsService.getDefaultModel()).toEqual(defaultModel);
  });

  it("supports empty lists and an absent default while preserving other 404 errors", async () => {
    server.use(
      http.get("*/ai-models", () => HttpResponse.json(page([]))),
      http.get("*/ai-models/:modelId/versions", () => HttpResponse.json(page([]))),
      http.get("*/ai-models/default", () => errorResponse(404, "RESOURCE_NOT_FOUND")),
      http.get("*/ai-models/:modelId", () => errorResponse(404, "RESOURCE_NOT_FOUND"))
    );
    expect(await aiModelsService.listModels()).toEqual(page([]));
    expect(await aiModelsService.listVersions(model.id)).toEqual(page([]));
    expect(await aiModelsService.getDefaultModel()).toBeNull();
    await expect(aiModelsService.getModel(model.id)).rejects.toSatisfy(
      (error: unknown) => extractApiError(error).status === 404
    );
  });

  it("reuses the existing refresh and CSRF handling", async () => {
    server.use(
      http.get("*/ai-models", ({ request }) =>
        request.headers.get("Authorization") === "Bearer refreshed-token"
          ? HttpResponse.json(page([]))
          : errorResponse(401, "UNAUTHORIZED")
      ),
      http.post("*/auth/refresh", ({ request }) => {
        expect(request.headers.get("X-CSRF-Token")).toBe("mock-csrf");
        return HttpResponse.json({ access_token: "refreshed-token", csrf_token: "new-csrf" });
      })
    );
    expect(await aiModelsService.listModels()).toEqual(page([]));
  });

  it.each([401, 403])("preserves final HTTP %i and formats the existing error", async (status) => {
    const code = status === 401 ? "UNAUTHORIZED" : "FORBIDDEN";
    server.use(
      http.get("*/ai-models/default", () => errorResponse(status, code)),
      http.post("*/auth/refresh", () => errorResponse(401, "UNAUTHORIZED"))
    );
    await expect(aiModelsService.getDefaultModel()).rejects.toSatisfy((error: unknown) => {
      expect(extractApiError(error)).toMatchObject({ status, code });
      expect(formatAIModelErrorMessage(error)).toContain(status === 401 ? "sesión" : "permisos");
      return true;
    });
  });

  it("loads all five queries and maintains separate cache keys", async () => {
    mockUser(["ADMIN"]);
    const { Wrapper, client } = createWrapper();
    const { result } = renderHook(() => ({
      list: useAIModelsListQuery(),
      model: useAIModelDetailQuery(model.id),
      versions: useAIModelVersionsQuery(model.id),
      version: useAIModelVersionDetailQuery(model.id, version.id),
      defaultModel: useAIDefaultModelQuery(),
    }), { wrapper: Wrapper });
    await waitFor(() => expect(Object.values(result.current).every((query) => query.isSuccess)).toBe(true));
    expect(result.current.version.data).toEqual(version);
    expect(result.current.defaultModel.data).toEqual(defaultModel);
    expect(client.getQueriesData({ queryKey: aiModelQueryKeys.all })).toHaveLength(5);
    expect(aiModelQueryKeys.list({ status: "active" })).not.toEqual(aiModelQueryKeys.list());
    expect(aiModelQueryKeys.versionDetail(model.id, version.id)).not.toEqual(aiModelQueryKeys.versionList(model.id));
  });

  it("enforces role and explicit permission gates, empty IDs and enabled options", async () => {
    mockUser(["RADIOLOGIST"], ["ai_models:read_default"]);
    const listSpy = vi.spyOn(aiModelsService, "listModels");
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => ({
      list: useAIModelsListQuery(),
      defaultModel: useAIDefaultModelQuery(),
      disabled: useAIDefaultModelQuery(undefined, { enabled: false }),
      detail: useAIModelDetailQuery(""),
    }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.defaultModel.isSuccess).toBe(true));
    expect(result.current.list.fetchStatus).toBe("idle");
    expect(result.current.disabled.fetchStatus).toBe("idle");
    expect(result.current.detail.fetchStatus).toBe("idle");
    expect(listSpy).not.toHaveBeenCalled();
    expect(hasAIModelPermission({ roles: ["ADMIN"], permissions: [] }, "ai_models:read")).toBe(false);
    expect(hasAIModelPermission({ roles: ["PATIENT"] }, "ai_models:read_default")).toBe(false);
    expect(hasAIModelPermission({ roles: ["RADIOLOGIST"], permissions: ["ai_models:read"] }, "ai_models:read")).toBe(false);
    expect(hasAIModelPermission(null, "ai_models:read")).toBe(false);
  });

  it("does not retry forbidden queries", async () => {
    mockUser(["ADMIN"]);
    const request = vi.fn(() => errorResponse(403, "FORBIDDEN"));
    server.use(http.get("*/ai-models", request));
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useAIModelsListQuery(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("provides labels for every version status", () => {
    expect(AI_VERSION_STATUS_LABELS).toEqual({
      registered: "Registrado", verified: "Verificado", available: "Disponible", retired: "Retirado",
    });
  });
});
