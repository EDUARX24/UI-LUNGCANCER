import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, useRoutes } from "react-router-dom";
import { Toaster } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router } from "@/app/router";
import { QueryClient as TestQueryClient, QueryClientProvider as TestQueryClientProvider } from "@tanstack/react-query";
import { renderHook, act } from "@testing-library/react";
import * as AuthContext from "@/features/auth/context/AuthContext";
import type { UserProfile } from "@/features/auth/types";
import type { AIModel, AIModelVersion, AIDefaultModelConfig } from "@/features/ai-models/types";
import { createAIModelSchema, createAIModelVersionSchema } from "@/features/ai-models/schemas/aiModel.schemas";
import { createWindowedVersionSchema, serializeWindowedVersion } from "@/features/ai-models/schemas/aiModelWindowed.schemas";
import exp05Manifest from "../../../docs/analysis/EXP05-MANIFEST-V2.json";
import { AI_MODEL_VERSION_TRANSITIONS, canActivateAIModelVersion, canRetireAIModelVersion, canVerifyAIModelVersion } from "@/features/ai-models/utils/aiModels.utils";
import { setAuthTokens } from "@/lib/api/client";
import { aiModelsService } from "@/features/ai-models/services/aiModels.service";
import { aiModelQueryKeys, useChangeAIModelVersionStatusMutation, useCreateAIModelMutation, useCreateAIModelVersionMutation, useSetAIDefaultModelMutation, useVerifyAIModelVersionMutation } from "@/features/ai-models/hooks/useAIModels";
import { server } from "../../mocks/server";

const date = "2026-12-16T00:00:00Z";
const model: AIModel = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Modelo de prueba",
  code: "test-model",
  description: "Familia simulada para pruebas",
  task_type: "lung_nodule_segmentation",
  status: "active",
  created_at: date,
  updated_at: date,
  created_by: null,
  updated_by: null,
};
const version: AIModelVersion = {
  id: "22222222-2222-4222-8222-222222222222",
  model_id: model.id,
  version: "1.0.0",
  display_label: "Versión de prueba",
  status: "verified",
  architecture_key: "unet2d",
  architecture_config: { class: "UNet2D", private_key: "hidden-config-secret" },
  in_channels: 6,
  out_channels: 1,
  base_channels: 32,
  input_dimensions: {
    ndim: 2,
    min_height: 16,
    min_width: 16,
    recommended_height: 512,
    recommended_width: 512,
    divisibility_factor: 16,
  },
  preprocessing_pipeline: "test_pipeline",
  pipeline_config: {
    hu_window: [-1000, 400],
    normalization: "min_max_0_1",
    postprocessing: "sigmoid_binary_threshold",
    secret: "hidden-pipeline-secret",
  },
  default_threshold: 0.5,
  compatibility: {
    modalities: ["CT"],
    supports_cpu: true,
    supports_gpu: true,
    framework: "pytorch",
    artifact_format: "state_dict_pt",
  },
  verification_status: "storage_verified",
  verification_summary: {
    storage_verified: true,
    runtime_verified: false,
    reason_code: "hidden-verification-secret",
  },
  verified_at: date,
  verified_by: null,
  activated_at: null,
  retired_at: null,
  retirement_reason: null,
  created_at: date,
  updated_at: date,
  created_by: null,
  updated_by: null,
  artifacts: [
    {
      id: "33333333-3333-4333-8333-333333333333",
      artifact_role: "checkpoint",
      artifact_format: "state_dict_pt",
      object_key: "hidden-private/path.pt",
      storage_bucket: "hidden-bucket",
      sha256: "a".repeat(64),
      size_bytes: 1234,
      content_type: "application/octet-stream",
      is_primary: true,
      verified_at: date,
    },
  ],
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
  updated_at: date,
};
const directoryPath = "/admin/ai-models";
const modelPath = `${directoryPath}/${model.id}`;
const versionPath = `${modelPath}/versions/${version.id}`;

function responsePage<T>(data: T[], request: Request, total = data.length) {
  const params = new URL(request.url).searchParams;
  return HttpResponse.json({
    data,
    total,
    page: Number(params.get("page") ?? 1),
    size: Number(params.get("size") ?? 20),
  });
}

function error(status: number, code: string) {
  return HttpResponse.json({ error: { code, message: "Error de prueba" } }, { status });
}

function mockAuth(roles: string[] | null, permissions?: string[]) {
  const user: (UserProfile & { permissions?: string[] }) | null = roles
    ? {
        id: "mock-admin",
        email: "test@example.test",
        first_name: "Test",
        last_name: "Admin",
        roles,
        permissions,
      }
    : null;
  vi.spyOn(AuthContext, "useAuth").mockReturnValue({
    user,
    isLoading: false,
    isAuthenticated: Boolean(user),
    login: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    refreshToken: vi.fn(),
    refetchUser: vi.fn(),
  });
}

function ConfiguredRoutes() {
  return useRoutes(router.routes[0].children ?? []);
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ConfiguredRoutes />
      </MemoryRouter>
      <Toaster position="top-right" theme="dark" richColors />
    </QueryClientProvider>
  );
}

function renderMutationHook<T>(hook: () => T) {
  const client = new TestQueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <TestQueryClientProvider client={client}>{children}</TestQueryClientProvider>;
  }
  return { ...renderHook(hook, { wrapper: Wrapper }), client };
}

describe("UI-IA-02 Model Registry ADMIN portal", () => {
  beforeEach(() => {
    mockAuth(["ADMIN"]);
    setAuthTokens("mock-access", "mock-csrf");
    server.use(
      http.get("*/ai-models/capabilities", () => HttpResponse.json({ data: { registration_profiles: [{ architecture_key: "unet2d", preprocessing_pipeline: "unet2d_ct_windowed_v2", schema_version: 2, engine_key: "unet2d_ct_windowed_v1", artifact_formats: ["state_dict_pt"], max_slices: 31, max_windows: 16 }] } })),
      http.get("*/ai-models/default", () => HttpResponse.json({ data: defaultModel })),
      http.get("*/ai-models", ({ request }) => responsePage([model], request)),
      http.get("*/ai-models/:modelId", () => HttpResponse.json({ data: model })),
      http.get("*/ai-models/:modelId/versions", ({ request }) => responsePage([version], request)),
      http.get("*/ai-models/:modelId/versions/:versionId", () =>
        HttpResponse.json({ data: version })
      )
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setAuthTokens(null, null);
  });

  it("opens the directory from ADMIN navigation and navigates to the family and version", async () => {
    renderAt("/admin");
    const navLink = await screen.findByRole("link", { name: "Modelos IA" });
    expect(navLink).toHaveAttribute("href", directoryPath);
    fireEvent.click(navLink);
    const row = await screen.findByRole("row", { name: /Modelo de prueba/ }, { timeout: 5000 });
    expect(within(row).getByText("test-model")).toBeInTheDocument();
    expect(within(row).getByText("Activo")).toBeInTheDocument();
    await waitFor(() => expect(within(row).getByText("1")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Ver versión predeterminada" })).toHaveAttribute(
      "href",
      versionPath
    );
    fireEvent.click(within(row).getByRole("link", { name: "Ver detalle de Modelo de prueba" }));
    expect(await screen.findByRole("heading", { name: "Modelo de prueba" })).toBeInTheDocument();
    expect(await screen.findByText("Versión de prueba")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Ver detalle técnico de versión 1.0.0" }));
    expect(
      await screen.findByRole("heading", { name: "Arquitectura y canales" })
    ).toBeInTheDocument();
    expect(screen.getByText("UNet2D", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("-1000 a 400 HU")).toBeInTheDocument();
    expect(screen.getByText("Almacenamiento verificado", { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText("0.5")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("hidden-");
    expect(document.body.textContent).not.toContain("a".repeat(64));
    fireEvent.click(screen.getByRole("link", { name: "Volver al detalle del modelo" }));
    expect(await screen.findByRole("heading", { name: "Modelo de prueba" })).toBeInTheDocument();
  });

  it("validates model family fields against the FastAPI schema", () => {
    expect(createAIModelSchema.safeParse({
      code: "INVALID Code", name: "", task_type: model.task_type, description: "",
    }).success).toBe(false);
    expect(createAIModelSchema.safeParse({
      code: "new-family", name: "Nueva familia", task_type: model.task_type, description: "",
    }).success).toBe(true);
    expect(createAIModelSchema.safeParse({
      code: "new-family", name: "Nueva familia", task_type: "invalid", description: "",
    }).success).toBe(false);
  });

  it("shows the sole task as a keyboard-accessible read-only field and submits its canonical value", async () => {
    const writes = vi.fn();
    server.use(http.post("*/ai-models", async ({ request }) => {
      writes(await request.json());
      return HttpResponse.json({ data: { ...model, code: "new-family", name: "Nueva familia" } }, { status: 201 });
    }));
    renderAt(directoryPath);
    const opener = await screen.findByRole("button", { name: "Registrar modelo" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Registrar modelo" });
    const nameInput = within(dialog).getByRole("textbox", { name: "Nombre" });
    const task = within(dialog).getByRole("textbox", { name: "Tipo de tarea" });
    const submit = within(dialog).getByRole("button", { name: "Registrar modelo" });
    expect(nameInput).toHaveFocus();
    expect(task).toHaveValue("Segmentación de nódulos pulmonares");
    expect(task).toHaveAttribute("readonly");
    expect(task).toBeEnabled();
    expect(task.tabIndex).toBe(0);
    expect(task).toHaveAccessibleDescription("Único tipo de tarea admitido actualmente por el Model Registry.");
    expect(within(dialog).queryByRole("combobox", { name: "Tipo de tarea" })).not.toBeInTheDocument();
    task.focus();
    fireEvent.click(task);
    fireEvent.keyDown(task, { key: "ArrowDown" });
    expect(task).toHaveFocus();
    expect(task).toHaveValue("Segmentación de nódulos pulmonares");
    submit.focus();
    fireEvent.keyDown(submit, { key: "Tab" });
    expect(nameInput).toHaveFocus();
    fireEvent.keyDown(nameInput, { key: "Tab", shiftKey: true });
    expect(submit).toHaveFocus();
    fireEvent.keyDown(submit, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Registrar modelo" })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(writes).not.toHaveBeenCalled();

    fireEvent.click(opener);
    const reopened = screen.getByRole("dialog", { name: "Registrar modelo" });
    expect(within(reopened).getByRole("textbox", { name: "Tipo de tarea" })).toHaveValue("Segmentación de nódulos pulmonares");
    fireEvent.change(within(reopened).getByRole("textbox", { name: "Nombre" }), { target: { value: "Nueva familia" } });
    fireEvent.change(within(reopened).getByRole("textbox", { name: "Código" }), { target: { value: "new-family" } });
    fireEvent.click(within(reopened).getByRole("button", { name: "Registrar modelo" }));
    await waitFor(() => expect(writes).toHaveBeenCalledOnce());
    expect(writes).toHaveBeenCalledWith({
      name: "Nueva familia", code: "new-family", task_type: "lung_nodule_segmentation", description: null,
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Registrar modelo" })).not.toBeInTheDocument());
  });

  it("sends creation payloads to the real write routes and invalidates related caches", async () => {
    const createdModel = { ...model, id: "44444444-4444-4444-8444-444444444444" };
    const createdVersion = { ...version, id: "55555555-5555-4555-8555-555555555555" };
    const requests: string[] = [];
    server.use(
      http.post("*/ai-models", () => {
        requests.push("POST /ai-models");
        return HttpResponse.json({ data: createdModel }, { status: 201 });
      }),
      http.post("*/ai-models/:modelId/versions", ({ params }) => {
        requests.push("POST versions");
        expect(params.modelId).toBe(model.id);
        return HttpResponse.json({ data: createdVersion }, { status: 201 });
      }),
      http.post("*/ai-models/:modelId/versions/:versionId/verify", ({ params }) => {
        requests.push("POST verify");
        expect(params.versionId).toBe(version.id);
        return HttpResponse.json({ data: { ...version, status: "verified" } });
      }),
      http.patch("*/ai-models/:modelId/versions/:versionId/status", async ({ request }) => {
        requests.push("PATCH status");
        expect(await request.json()).toEqual({ status: "retired", reason: "Prueba controlada" });
        return HttpResponse.json({ data: { ...version, status: "retired" } });
      })
    );
    const invalidations: unknown[] = [];
    vi.spyOn(TestQueryClient.prototype, "invalidateQueries").mockImplementation(function (filters) {
      invalidations.push(filters);
      return Promise.resolve([]);
    });
    expect((await aiModelsService.createModel({ code: "new-family", name: "Nueva", task_type: model.task_type, description: null })).id).toBe(createdModel.id);
    expect((await aiModelsService.createVersion(model.id, {
      version: "1.2.3", display_label: "Versión", architecture_key: "unet2d",
      architecture_config: { class: "UNet2D", in_channels: 6, out_channels: 1, base_channels: 32 },
      in_channels: 6, out_channels: 1, base_channels: 32,
      input_dimensions: { ndim: 2, min_height: 16, min_width: 16, recommended_height: 512, recommended_width: 512, divisibility_factor: 16, channel_context: "6_adjacent_or_multiwindow_slices" },
      preprocessing_pipeline: "exp05_ct_6ch_v1",
      pipeline_config: { hu_window: [-1000, 400], normalization: "min_max_0_1", postprocessing: "sigmoid_binary_threshold" },
      default_threshold: 0.5, compatibility: { modalities: ["CT"], supports_cpu: true, supports_gpu: true, framework: "pytorch", artifact_format: "state_dict_pt" },
      checkpoint: { artifact_format: "state_dict_pt", object_key: `models/${model.code}/1.2.3/checkpoint-${"a".repeat(12)}.pt`, sha256: "a".repeat(64), size_bytes: 1024 },
    })).id).toBe(createdVersion.id);
    const { result: createHook } = renderMutationHook(() => useCreateAIModelMutation());
    const { result: versionHook } = renderMutationHook(() => useCreateAIModelVersionMutation(model.id));
    const { result: verifyHook } = renderMutationHook(() => useVerifyAIModelVersionMutation(model.id, version.id));
    const { result: statusHook } = renderMutationHook(() => useChangeAIModelVersionStatusMutation(model.id, version.id));
    await act(async () => {
      await createHook.current.mutateAsync({ code: "new-family", name: "Nueva", task_type: model.task_type, description: null });
      await versionHook.current.mutateAsync({} as never);
      await verifyHook.current.mutateAsync();
      await statusHook.current.mutateAsync({ status: "retired", reason: "Prueba controlada" });
    });
    expect(requests).toEqual(["POST /ai-models", "POST versions", "POST /ai-models", "POST versions", "POST verify", "PATCH status"]);
    expect(invalidations).toContainEqual({ queryKey: aiModelQueryKeys.lists() });
    expect(invalidations).toContainEqual({ queryKey: aiModelQueryKeys.versions(model.id) });
    expect(invalidations).toContainEqual({ queryKey: aiModelQueryKeys.versionDetail(model.id, version.id) });
    expect(invalidations).toContainEqual({ queryKey: aiModelQueryKeys.all });
  });

  it("validates version dimensions, threshold, checkpoint digest and canonical private key", () => {
    const input = {
      version: "1.2.3", display_label: "Version 1", architecture_key: "unet2d", base_channels: 32,
      min_height: 16, min_width: 16, recommended_height: 512, recommended_width: 512,
      preprocessing_pipeline: "exp05_ct_6ch_v1", hu_min: -1000, hu_max: 400, default_threshold: 0.5,
      artifact_format: "state_dict_pt", min_pytorch_version: "", min_worker_version: "",
      supports_cpu: true, supports_gpu: false, object_key: `models/${model.code}/1.2.3/checkpoint-${"a".repeat(12)}.pt`,
      sha256: "a".repeat(64), size_bytes: 1024,
    } as const;
    expect(createAIModelVersionSchema.safeParse(input).success).toBe(true);
    expect(createAIModelVersionSchema.safeParse({ ...input, object_key: input.object_key.replace(/\.pt$/, ".pth") }).success).toBe(true);
    expect(createAIModelVersionSchema.safeParse({ ...input, hu_min: "", hu_max: 400 }).success).toBe(false);
    expect(createAIModelVersionSchema.safeParse({
      ...input, recommended_height: 8, hu_max: -1001, supports_cpu: false,
      sha256: "z".repeat(64), object_key: "other/path.pt",
    }).success).toBe(false);
  });

  it("serializes the original Exp05 manifest exactly and rejects unsupported window and tiling configurations", () => {
    const source = exp05Manifest;
    const formData = {
      version: source.version, display_label: source.display_label, architecture_key: source.architecture_key,
      base_channels: source.base_channels, preprocessing_pipeline: source.preprocessing_pipeline,
      min_height: 512, min_width: 512, recommended_height: 512, recommended_width: 512, require_exact_shape: true,
      slice_count: 3, hu_windows: source.pipeline_config.hu_windows,
      patch_height: 256, patch_width: 256, stride_height: 128, stride_width: 128,
      default_threshold: 0.5, supports_cpu: true, supports_gpu: false, min_pytorch_version: "", min_worker_version: "",
      ...source.checkpoint,
    };
    const schema = createWindowedVersionSchema("lungseg-unet");
    expect(serializeWindowedVersion(schema.parse(formData))).toEqual(source);
    expect(schema.safeParse({ ...formData, slice_count: 2 }).success).toBe(false);
    expect(schema.safeParse({ ...formData, stride_width: 100 }).success).toBe(false);
    expect(schema.safeParse({ ...formData, architecture_key: "unet3d" }).success).toBe(false);
    expect(schema.safeParse({ ...formData, hu_windows: [{ id: "lung", center: -600, width: 0 }] }).success).toBe(false);
  });

  it("blocks registration against an older backend that does not advertise the v2 profile", async () => {
    const write = vi.fn();
    server.use(http.get("*/ai-models/capabilities", () => error(404, "RESOURCE_NOT_FOUND")), http.post("*/ai-models/:modelId/versions", () => { write(); return error(422, "VALIDATION_ERROR"); }));
    renderAt(modelPath);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar versión" }));
    const dialog = within(screen.getByRole("dialog", { name: "Registrar versión" }));
    expect(await dialog.findByText(/El backend aún no publica el perfil de registro v2/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    expect(write).not.toHaveBeenCalled();
  });

  it("shows the registered v2 pipeline without falling back to a single HU range", async () => {
    server.use(http.get("*/ai-models/:modelId/versions/:versionId", () => HttpResponse.json({ data: {
      ...version, ...exp05Manifest, id: version.id, model_id: model.id,
    } })));
    renderAt(versionPath);
    expect(await screen.findByText(/lung: C -600, A 1500 HU · mediastinum: C 40, A 400 HU/)).toBeInTheDocument();
    expect(screen.getByText(/z-1\/lung · z-1\/mediastinum · z\/lung/)).toBeInTheDocument();
    expect(screen.getByText("256 × 256")).toBeInTheDocument();
    expect(screen.getByText("128 × 128")).toBeInTheDocument();
    expect(screen.getByText("unet2d_ct_windowed_v1")).toBeInTheDocument();
  });

  it("validates each wizard step, preserves edited configuration and registers only after final review", async () => {
    const writes = vi.fn();
    server.use(http.post("*/ai-models/:modelId/versions", async ({ request, params }) => {
      expect(params.modelId).toBe(model.id);
      writes(await request.json());
      if (writes.mock.calls.length === 1) return error(409, "RESOURCE_CONFLICT");
      return HttpResponse.json({ data: { ...version, id: "44444444-4444-4444-8444-444444444444", version: "2.4.1" } }, { status: 201 });
    }));
    renderAt(modelPath);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar versión" }));
    const dialog = screen.getByRole("dialog", { name: "Registrar versión" });
    const wizard = within(dialog);
    const next = () => fireEvent.click(wizard.getByRole("button", { name: "Siguiente" }));
    const fill = (label: string, value: string) => fireEvent.change(wizard.getByLabelText(label, { exact: true }), { target: { value } });
    const progress = wizard.getByRole("list", { name: "Progreso del registro" });
    expect(within(progress).getByText("Identificación y arquitectura").closest("li")).toHaveAttribute("aria-current", "step");
    expect(wizard.getByLabelText("Canales base")).toHaveValue(null);
    expect(wizard.getByLabelText("Canales de entrada")).toHaveValue("6");
    expect(wizard.getByLabelText("Canales de entrada")).toHaveAttribute("readonly");
    expect(wizard.getByLabelText("Canales de salida")).toHaveValue("1");
    expect(wizard.queryByRole("button", { name: "Registrar versión" })).not.toBeInTheDocument();
    await waitFor(() => expect(wizard.getByRole("button", { name: "Siguiente" })).toBeEnabled());
    next();
    expect(wizard.getByLabelText("Versión (MAJOR.MINOR.PATCH)")).toHaveAttribute("aria-invalid", "true");
    expect(wizard.getByLabelText("Versión (MAJOR.MINOR.PATCH)")).toHaveFocus();
    expect(writes).not.toHaveBeenCalled();

    fill("Versión (MAJOR.MINOR.PATCH)", "2.4.0");
    fill("Etiqueta", "Configuración personalizada");
    fill("Canales base", "48");
    next();
    expect(wizard.getByRole("heading", { name: "Configuración e inferencia" })).toHaveFocus();
    expect(wizard.getByLabelText("Altura mínima")).toHaveValue(null);
    expect(wizard.getByLabelText("Altura recomendada")).toHaveValue(null);
    expect(wizard.getByLabelText("Centro HU 1")).toHaveValue(null);
    expect(wizard.getByLabelText("Ancho HU 2")).toHaveValue(null);
    expect(wizard.getByLabelText("Umbral predeterminado")).toHaveValue(null);
    expect(wizard.getByRole("checkbox", { name: "CPU" })).not.toBeChecked();
    expect(wizard.getByRole("checkbox", { name: "GPU" })).not.toBeChecked();
    expect(wizard.getByLabelText("Pipeline de preprocesamiento")).toHaveAttribute("readonly");
    fill("Altura mínima", "32");
    fill("Anchura mínima", "48");
    fill("Altura recomendada", "16");
    fill("Anchura recomendada", "384");
    fill("Centro HU 1", "-850");
    fill("Ancho HU 1", "1100");
    fill("Centro HU 2", "40");
    fill("Ancho HU 2", "400");
    fill("ID ventana 2", "lung");
    fill("Parche alto", "32");
    fill("Parche ancho", "48");
    fill("Stride alto", "16");
    fill("Stride ancho", "16");
    fill("Umbral predeterminado", "0.37");
    next();
    expect(wizard.queryByText("Debe ser igual o mayor que la altura mínima.")).not.toBeInTheDocument();
    expect(wizard.queryByText("Identificador duplicado.")).not.toBeInTheDocument();
    expect(wizard.queryByText("Selecciona al menos un dispositivo compatible.")).not.toBeInTheDocument();
    expect(await screen.findByText(/Debe ser igual o mayor que la altura mínima\./)).toBeInTheDocument();
    expect(screen.getByText(/Identificador duplicado\./)).toBeInTheDocument();
    expect(screen.getByText(/Selecciona al menos un dispositivo compatible\./)).toBeInTheDocument();
    fill("Altura recomendada", "256");
    fill("ID ventana 2", "mediastinum");
    fill("Cortes consecutivos", "5");
    fireEvent.click(wizard.getByRole("button", { name: "Agregar ventana" }));
    fill("ID ventana 3", "bone");
    fill("Centro HU 3", "450");
    fill("Ancho HU 3", "1500");
    expect(wizard.getByLabelText("Canales calculados")).toHaveValue("15");
    fireEvent.click(wizard.getByRole("checkbox", { name: "GPU" }));
    fill("PyTorch mínimo (opcional)", "2.3");
    fill("Worker mínimo (opcional)", "1.4.0");
    fireEvent.click(wizard.getByRole("button", { name: "Anterior" }));
    expect(wizard.getByLabelText("Versión (MAJOR.MINOR.PATCH)")).toHaveValue("2.4.0");
    expect(wizard.getByLabelText("Canales base")).toHaveValue(48);
    fill("Versión (MAJOR.MINOR.PATCH)", "2.4.1");
    fill("Canales base", "64");
    next();
    expect(wizard.getByLabelText("Altura recomendada")).toHaveValue(256);
    expect(wizard.getByLabelText("Centro HU 1")).toHaveValue(-850);
    expect(wizard.getByRole("checkbox", { name: "GPU" })).toBeChecked();
    expect(wizard.getByLabelText("Cortes consecutivos")).toHaveValue(5);
    expect(wizard.getByLabelText("ID ventana 3")).toHaveValue("bone");
    next();

    expect(wizard.getByRole("heading", { name: "Artefacto y revisión" })).toHaveFocus();
    const summary = wizard.getByRole("region", { name: "Resumen de la versión" });
    expect(within(summary).getByText("2.4.1 · Configuración personalizada")).toBeInTheDocument();
    expect(within(summary).getByText("UNet2D · 15 → 1 · base 64")).toBeInTheDocument();
    expect(within(summary).getByText("256 × 384 px")).toBeInTheDocument();
    expect(within(summary).getByText(/lung: C -850, A 1100/)).toBeInTheDocument();
    expect(wizard.getByLabelText("Tamaño exacto en bytes")).toHaveValue(null);
    const digest = "b".repeat(64);
    expect(wizard.getByLabelText("Formato del checkpoint")).toHaveValue("state_dict_pt");
    fill("Tamaño exacto en bytes", "456789");
    fill("SHA-256", digest.toUpperCase());
    fill("Clave privada R2", `models/other-family/2.4.1/checkpoint-${digest.slice(0, 12)}.pth`);
    const register = wizard.getByRole("button", { name: "Registrar versión" });
    fireEvent.click(register);
    expect(wizard.queryByText("La clave debe corresponder al código de esta familia.")).not.toBeInTheDocument();
    expect(await screen.findByText(/La clave debe corresponder al código de esta familia\./)).toBeInTheDocument();
    expect(writes).not.toHaveBeenCalled();
    const key = `models/${model.code}/2.4.1/checkpoint-${digest.slice(0, 12)}.pth`;
    fill("Clave privada R2", key);
    fireEvent.click(wizard.getByRole("button", { name: "Anterior" }));
    next();
    expect(wizard.getByLabelText("Formato del checkpoint")).toHaveValue("state_dict_pt");
    expect(wizard.getByLabelText("Clave privada R2")).toHaveValue(key);
    fireEvent.click(wizard.getByRole("button", { name: "Registrar versión" }));
    expect(await wizard.findByText("Error de prueba")).toBeInTheDocument();
    expect(wizard.getByLabelText("Clave privada R2")).toHaveValue(key);
    expect(writes).toHaveBeenCalledOnce();
    fireEvent.click(wizard.getByRole("button", { name: "Registrar versión" }));
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(2));
    expect(writes).toHaveBeenLastCalledWith({
      version: "2.4.1", display_label: "Configuración personalizada", architecture_key: "unet2d",
      architecture_config: { class: "UNet2D", in_channels: 15, out_channels: 1, base_channels: 64 },
      in_channels: 15, out_channels: 1, base_channels: 64,
      input_dimensions: { ndim: 2, min_height: 32, min_width: 48, recommended_height: 256, recommended_width: 384, divisibility_factor: 16 },
      preprocessing_pipeline: "unet2d_ct_windowed_v2",
      pipeline_config: {
        schema_version: 2, engine_key: "unet2d_ct_windowed_v1", input_space: "native_hu_zyx",
        slice_context: { offsets: [-2,-1,0,1,2], boundary: "replicate_edge" },
        hu_windows: [{ id: "lung", center: -850, width: 1100 }, { id: "mediastinum", center: 40, width: 400 }, { id: "bone", center: 450, width: 1500 }],
        channel_order: [-2,-1,0,1,2].flatMap(slice_offset => ["lung","mediastinum","bone"].map(window_id => ({ slice_offset, window_id }))),
        patch_size: [32,48], stride: [16,16], normalization: "clip_window_min_max_0_1",
        reconstruction: { method: "weighted_probability_mean", weight_map: "hann_outer", minimum_weight: 0.05, coverage: "reject_uncovered" },
        postprocessing: "sigmoid_weighted_mean_gte_threshold", checkpoint_loader: "pytorch_model_state_dict_weights_only",
      },
      default_threshold: 0.37,
      compatibility: { modalities: ["CT"], supports_cpu: false, supports_gpu: true, framework: "pytorch", artifact_format: "state_dict_pt", min_pytorch_version: "2.3", min_worker_version: "1.4.0" },
      checkpoint: { artifact_format: "state_dict_pt", object_key: key, sha256: digest, size_bytes: 456789, content_type: "application/octet-stream" },
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Registrar versión" })).not.toBeInTheDocument());
  });

  it("computes metadata from a selected checkpoint file, requests a presigned URL, uploads to R2 and registers the version", async () => {
    const presignCalls = vi.fn();
    const r2Uploads = vi.fn();
    const versionCalls = vi.fn();
    const fileContent = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const file = new File([fileContent], "best_model.pth", { type: "application/octet-stream" });

    server.use(
      http.post("*/ai-models/:modelId/checkpoints/upload-url", async ({ request, params }) => {
        expect(params.modelId).toBe(model.id);
        const body = await request.json() as { version: string; extension: string; sha256: string; size_bytes: number };
        presignCalls(body);
        const objectKey = `models/${model.code}/${body.version}/checkpoint-${body.sha256.slice(0, 12)}.${body.extension}`;
        return HttpResponse.json({
          data: {
            upload_url: "https://r2.example.test/presigned-put",
            object_key: objectKey,
            expires_in: 900,
            required_headers: { "Content-Type": "application/octet-stream" },
          },
        });
      }),
      http.put("https://r2.example.test/presigned-put", async ({ request }) => {
        r2Uploads(request.headers.get("content-type"));
        return new HttpResponse(null, { status: 200 });
      }),
      http.post("*/ai-models/:modelId/versions", async ({ request }) => {
        versionCalls(await request.json());
        return HttpResponse.json({ data: { ...version, id: "55555555-5555-4555-8555-555555555555", version: "0.5.0" } }, { status: 201 });
      })
    );

    renderAt(modelPath);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar versión" }));
    const wizard = within(screen.getByRole("dialog", { name: "Registrar versión" }));
    const next = () => fireEvent.click(wizard.getByRole("button", { name: "Siguiente" }));
    const fill = (label: string, value: string) => fireEvent.change(wizard.getByLabelText(label, { exact: true }), { target: { value } });

    await waitFor(() => expect(wizard.getByRole("button", { name: "Siguiente" })).toBeEnabled());
    fill("Versión (MAJOR.MINOR.PATCH)", "0.5.0");
    fill("Etiqueta", "Exp05");
    fill("Canales base", "16");
    next();

    fill("Altura mínima", "256");
    fill("Anchura mínima", "256");
    fill("Altura recomendada", "256");
    fill("Anchura recomendada", "256");
    fill("Centro HU 1", "-600");
    fill("Ancho HU 1", "1500");
    fill("Centro HU 2", "40");
    fill("Ancho HU 2", "400");
    fill("Parche alto", "256");
    fill("Parche ancho", "256");
    fill("Stride alto", "128");
    fill("Stride ancho", "128");
    fill("Umbral predeterminado", "0.5");
    fireEvent.click(wizard.getByRole("checkbox", { name: "GPU" }));
    next();

    const fileInput = wizard.getByLabelText("Seleccionar archivo de checkpoint (.pt o .pth)");
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(wizard.getByLabelText("Tamaño exacto en bytes")).toHaveValue(8));
    const sha256 = (wizard.getByLabelText("SHA-256") as HTMLInputElement).value;
    expect(sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(wizard.getByLabelText("Clave privada R2")).toHaveValue(`models/${model.code}/0.5.0/checkpoint-${sha256.slice(0, 12)}.pth`);

    fireEvent.click(wizard.getByRole("button", { name: "Registrar versión" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Registrar versión" })).not.toBeInTheDocument());

    expect(presignCalls).toHaveBeenCalledWith({
      version: "0.5.0",
      artifact_format: "state_dict_pt",
      extension: "pth",
      sha256,
      size_bytes: 8,
    });
    expect(r2Uploads).toHaveBeenCalledWith("application/octet-stream");
    expect(versionCalls).toHaveBeenCalledOnce();
  });

  it("keeps the wizard keyboard focus inside the dialog and resets it on cancellation", async () => {
    const writes = vi.fn();
    server.use(http.post("*/ai-models/:modelId/versions", () => { writes(); return error(422, "VALIDATION_ERROR"); }));
    renderAt(modelPath);
    const opener = await screen.findByRole("button", { name: "Registrar versión" });
    const previousOverflow = document.body.style.overflow;
    opener.focus();
    fireEvent.click(opener);
    const wizard = within(screen.getByRole("dialog", { name: "Registrar versión" }));
    expect(document.body.style.overflow).toBe("hidden");
    expect(wizard.getByRole("heading", { name: "Identificación y arquitectura" })).toHaveFocus();
    const first = wizard.getByLabelText("Versión (MAJOR.MINOR.PATCH)");
    const last = wizard.getByRole("button", { name: "Siguiente" });
    await waitFor(() => expect(last).toBeEnabled());
    fireEvent.keyDown(wizard.getByRole("heading", { name: "Identificación y arquitectura" }), { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.change(first, { target: { value: "3.0.0" } });
    fireEvent.keyDown(last, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Registrar versión" })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe(previousOverflow);
    fireEvent.click(opener);
    const reopened = within(screen.getByRole("dialog", { name: "Registrar versión" }));
    expect(reopened.getByLabelText("Versión (MAJOR.MINOR.PATCH)")).toHaveValue("");
    expect(reopened.getByLabelText("Canales base")).toHaveValue(null);
    expect(reopened.getByRole("heading", { name: "Identificación y arquitectura" })).toHaveFocus();
    expect(writes).not.toHaveBeenCalled();
    fireEvent.click(reopened.getByRole("button", { name: "Cancelar" }));
  });

  it("matches backend version transitions and guards verification, activation and default retirement", () => {
    expect(AI_MODEL_VERSION_TRANSITIONS).toEqual({
      registered: ["verified", "retired"],
      verified: ["available", "retired"],
      available: ["verified", "retired"],
      retired: [],
    });
    expect(canVerifyAIModelVersion({ status: "registered" })).toBe(true);
    expect(canVerifyAIModelVersion({ status: "verified" })).toBe(true);
    expect(canVerifyAIModelVersion({ status: "available" })).toBe(false);
    expect(canActivateAIModelVersion(version)).toBe(false);
    const runtimeVersion = { ...version, verification_status: "runtime_verified" };
    expect(canActivateAIModelVersion(runtimeVersion)).toBe(false);
    expect(canActivateAIModelVersion({ ...runtimeVersion, verification_summary: { storage_verified: true, runtime_verified: true } })).toBe(true);
    const v2 = { ...runtimeVersion, preprocessing_pipeline: "unet2d_ct_windowed_v2" };
    expect(canActivateAIModelVersion({ ...v2, verification_summary: { storage_verified: true, runtime_verified: true, configuration_sha256: "a".repeat(64), runtime_configuration_sha256: "b".repeat(64) } })).toBe(false);
    expect(canActivateAIModelVersion({ ...v2, verification_summary: { storage_verified: true, runtime_verified: true, configuration_sha256: "a".repeat(64), runtime_configuration_sha256: "a".repeat(64) } })).toBe(true);
    expect(canActivateAIModelVersion({ ...runtimeVersion, verification_summary: { storage_verified: true, runtime_verified: true }, artifacts: [{ ...version.artifacts[0], is_primary: false }] })).toBe(false);
    expect(canRetireAIModelVersion(version.id, version.id)).toBe(false);
    expect(canRetireAIModelVersion(version.id, null)).toBe(true);
  });

  it("requires confirmation for checkpoint verification and keeps activation blocked after storage verification", async () => {
    const registered: AIModelVersion = { ...version, status: "registered", verification_status: "pending", verified_at: null };
    let current = registered;
    const verifyRequest = vi.fn();
    server.use(
      http.get("*/ai-models/:modelId/versions/:versionId", () => HttpResponse.json({ data: current })),
      http.post("*/ai-models/:modelId/versions/:versionId/verify", () => {
        verifyRequest();
        current = version;
        return HttpResponse.json({ data: current });
      })
    );
    renderAt(versionPath);
    fireEvent.click(await screen.findByRole("button", { name: "Verificar checkpoint" }));
    expect(verifyRequest).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar verificación" }));
    await waitFor(() => expect(verifyRequest).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("button", { name: "Activar versión" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /No se puede retirar/ })).toBeDisabled();
  });

  it("enables activation and confirms success after runtime verification of a v2 manifest", async () => {
    const digest = "a".repeat(64);
    let current: AIModelVersion = {
      ...version,
      preprocessing_pipeline: "unet2d_ct_windowed_v2",
      verification_summary: { storage_verified: true, runtime_verified: false, configuration_sha256: digest },
    };
    server.use(
      http.get("*/ai-models/:modelId/versions/:versionId", () => HttpResponse.json({ data: current })),
      http.post("*/ai-models/:modelId/versions/:versionId/verify", () => {
        current = {
          ...current,
          verification_status: "runtime_verified",
          verification_summary: {
            storage_verified: true,
            runtime_verified: true,
            configuration_sha256: digest,
            runtime_configuration_sha256: digest,
          },
        };
        return HttpResponse.json({ data: current });
      }),
    );
    renderAt(versionPath);
    expect(await screen.findByRole("button", { name: "Activar versión" })).toBeDisabled();
    fireEvent.click(await screen.findByRole("button", { name: "Verificar checkpoint" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar verificación" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Activar versión" })).toBeEnabled());
    expect(screen.getByText("Checkpoint y ejecución verificados. Ya puedes activar la versión.")).toBeInTheDocument();
  });

  it("blocks administrative mutations without manage permission even when invoked directly", async () => {
    mockAuth(["ADMIN"], ["ai_models:read"]);
    const request = vi.fn();
    server.use(http.post("*/ai-models/:modelId/versions/:versionId/verify", () => {
      request();
      return error(403, "FORBIDDEN");
    }));
    const { result } = renderMutationHook(() => useVerifyAIModelVersionMutation(model.id, version.id));
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toThrow("No tienes permiso");
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("shows the real empty catalog and absence of default with no phantom rows", async () => {
    server.use(
      http.get("*/ai-models", ({ request }) => responsePage([], request)),
      http.get("*/ai-models/default", () => error(404, "RESOURCE_NOT_FOUND"))
    );
    renderAt(directoryPath);
    expect(await screen.findByText("No hay modelos IA registrados.")).toBeInTheDocument();
    expect(
      await screen.findByText("No hay modelo predeterminado configurado.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /ver detalle de/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página siguiente" })).toBeDisabled();
  });

  it("shows loading before rendering the catalog and supports the mobile navigation drawer", async () => {
    server.use(
      http.get("*/ai-models", async ({ request }) => {
        await delay(500);
        return responsePage([model], request);
      })
    );
    renderAt("/admin");
    const sidebar = screen.getByLabelText("Navegación clínica");
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
    expect(sidebar).toHaveClass("translate-x-0");
    fireEvent.click(within(sidebar).getByRole("link", { name: "Modelos IA" }));
    expect(await screen.findByText("Cargando directorio de modelos...")).toBeInTheDocument();
    expect(sidebar).toHaveClass("-translate-x-full");
    expect(await screen.findByRole("row", { name: /Modelo de prueba/ })).toBeInTheDocument();
  });

  it("applies exact API filters, paginates, changes size and resets", async () => {
    const requests = vi.fn();
    server.use(
      http.get("*/ai-models", ({ request }) => {
        const params = Object.fromEntries(new URL(request.url).searchParams);
        requests(params);
        return responsePage(
          params.code === "missing" ? [] : [model],
          request,
          params.code === "missing" ? 0 : 31
        );
      })
    );
    renderAt(directoryPath);
    await screen.findByRole("row", { name: /Modelo de prueba/ });
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() => expect(requests).toHaveBeenLastCalledWith({ page: "2", size: "10" }));
    fireEvent.change(screen.getByLabelText("Tipo de tarea"), {
      target: { value: "lung_nodule_segmentation" },
    });
    fireEvent.change(screen.getByLabelText("Estado del modelo"), { target: { value: "retired" } });
    fireEvent.change(screen.getByLabelText("Código exacto"), { target: { value: "missing" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar", exact: true }));
    expect(
      await screen.findByText("No se encontraron modelos con los filtros aplicados.")
    ).toBeInTheDocument();
    expect(requests).toHaveBeenLastCalledWith({
      page: "1",
      size: "10",
      code: "missing",
      task_type: "lung_nodule_segmentation",
      status: "retired",
    });
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await screen.findByRole("row", { name: /Modelo de prueba/ });
    fireEvent.change(screen.getByLabelText("Filas:"), { target: { value: "20" } });
    await waitFor(() => expect(requests).toHaveBeenLastCalledWith({ page: "1", size: "20" }));
  });

  it("loads versions on a direct route, filters and paginates them", async () => {
    const requests = vi.fn();
    server.use(
      http.get("*/ai-models/:modelId/versions", ({ request }) => {
        const params = Object.fromEntries(new URL(request.url).searchParams);
        requests(params);
        return responsePage([version], request, 21);
      })
    );
    renderAt(modelPath);
    expect(await screen.findByText("Versión de prueba")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() => expect(requests).toHaveBeenLastCalledWith({ page: "2", size: "10" }));
    fireEvent.change(screen.getByLabelText("Estado de versión"), { target: { value: "verified" } });
    fireEvent.change(screen.getByLabelText("Versión exacta"), { target: { value: "1.0.0" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar versión" }));
    await waitFor(() =>
      expect(requests).toHaveBeenLastCalledWith({
        page: "1",
        size: "10",
        status: "verified",
        version: "1.0.0",
      })
    );
  });

  it("shows a model with no versions", async () => {
    server.use(
      http.get("*/ai-models/:modelId/versions", ({ request }) => responsePage([], request))
    );
    renderAt(modelPath);
    expect(
      await screen.findByText("Este modelo todavía no tiene versiones registradas.")
    ).toBeInTheDocument();
  });

  it("keeps list and default errors distinct and allows retry", async () => {
    server.use(
      http.get("*/ai-models", () => error(403, "FORBIDDEN")),
      http.get("*/ai-models/default", () => error(403, "FORBIDDEN"))
    );
    renderAt(directoryPath);
    await waitFor(() =>
      expect(screen.getAllByText(/No tienes permisos suficientes para consultar/)).toHaveLength(2)
    );
    expect(screen.queryByText("No hay modelos IA registrados.")).not.toBeInTheDocument();
    server.use(http.get("*/ai-models", ({ request }) => responsePage([model], request)));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar", exact: true }));
    expect(await screen.findByRole("row", { name: /Modelo de prueba/ })).toBeInTheDocument();
  });

  it("renders a session-expired error after the existing refresh fails", async () => {
    server.use(
      http.get("*/ai-models/:modelId", () => error(401, "UNAUTHORIZED")),
      http.post("*/auth/refresh", () => error(401, "UNAUTHORIZED"))
    );
    renderAt(modelPath);
    expect(
      await screen.findByText("Tu sesión ha expirado. Inicia sesión nuevamente.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Versiones del modelo" })).not.toBeInTheDocument();
  });

  it("handles unavailable version counts without substituting zero", async () => {
    server.use(http.get("*/ai-models/:modelId/versions", () => error(403, "FORBIDDEN")));
    renderAt(directoryPath);
    const row = await screen.findByRole("row", { name: /Modelo de prueba/ });
    expect(await within(row).findByText("No disponible")).toBeInTheDocument();
    server.use(
      http.get("*/ai-models/:modelId/versions", ({ request }) => responsePage([version], request))
    );
    fireEvent.click(screen.getByRole("button", { name: "Actualizar directorio" }));
    await waitFor(() => expect(within(row).getByText("1")).toBeInTheDocument());
  });

  it("shows detail errors instead of displaying fictitious data", async () => {
    server.use(
      http.get("*/ai-models/:modelId/versions/:versionId", () => error(404, "RESOURCE_NOT_FOUND"))
    );
    renderAt(versionPath);
    expect(
      await screen.findByText("No se encontró el recurso de IA solicitado.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Arquitectura y canales" })
    ).not.toBeInTheDocument();
    server.use(
      http.get("*/ai-models/:modelId/versions/:versionId", () =>
        HttpResponse.json({ data: version })
      )
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByRole("heading", { name: "Arquitectura y canales" })
    ).toBeInTheDocument();
  });

  it.each([
    { roles: ["PATIENT"], permissions: undefined, path: directoryPath },
    { roles: ["RADIOLOGIST"], permissions: undefined, path: modelPath },
    { roles: ["ADMIN"], permissions: [], path: versionPath },
  ])("rejects unauthorized users on $path", async ({ roles, permissions, path }) => {
    mockAuth(roles, permissions);
    const request = vi.fn();
    server.use(
      http.get("*/ai-models/*", () => {
        request();
        return error(403, "FORBIDDEN");
      })
    );
    renderAt(path);
    expect(await screen.findByText(/ERROR 403 \/\/ ACCESO DENEGADO/i)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Modelos IA" })).not.toBeInTheDocument();
  });

  it("redirects an administrator without ai_models:manage before exposing catalog actions", async () => {
    mockAuth(["ADMIN"], ["ai_models:read"]);
    const request = vi.fn();
    server.use(http.get("*/ai-models/*", () => {
      request();
      return error(403, "FORBIDDEN");
    }));
    renderAt(directoryPath);
    expect(await screen.findByText(/ERROR 403 \/\/ ACCESO DENEGADO/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar modelo" })).not.toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it("redirects an unauthenticated direct visit to login", async () => {
    mockAuth(null);
    renderAt(versionPath);
    expect(await screen.findByRole("heading", { name: /Iniciar Sesión/i })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Detalle técnico de versión" })
    ).not.toBeInTheDocument();
  });

  describe("UI-IA-04 default model", () => {
    const eligible: AIModelVersion = {
      ...version,
      id: "44444444-4444-4444-8444-444444444444",
      version: "2.0.0",
      display_label: "Versión elegible",
      status: "available",
      verification_status: "runtime_verified",
      verification_summary: { storage_verified: true, runtime_verified: true },
    };
    const selectedDefault: AIDefaultModelConfig = {
      ...defaultModel,
      version: eligible.version,
      display_label: eligible.display_label,
      model_version_id: eligible.id,
    };

    async function openSelection(buttonName = "Cambiar modelo predeterminado") {
      fireEvent.click(await screen.findByRole("button", { name: buttonName }));
      const panel = screen.getByRole("region", { name: "Selección de modelo predeterminado" });
      await within(panel).findByRole("option", { name: /Modelo de prueba/ });
      fireEvent.change(within(panel).getByLabelText("Familia de modelos"), { target: { value: model.id } });
      await within(panel).findByRole("option", { name: /Versión elegible/ });
      return panel;
    }

    async function confirmSelection(panel: HTMLElement) {
      fireEvent.change(within(panel).getByLabelText("Versión disponible"), { target: { value: eligible.id } });
      const select = within(panel).getByRole("button", { name: "Definir como predeterminada" });
      await waitFor(() => expect(select).toBeEnabled());
      fireEvent.click(select);
      return within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar cambio" });
    }

    it("selects eligible available versions, confirms the initial revision and refreshes the registry", async () => {
      let current: AIDefaultModelConfig | null = null;
      const writes = vi.fn();
      const families = vi.fn();
      const versions = vi.fn();
      const readDefault = vi.fn();
      server.use(
        http.get("*/ai-models/default", () => {
          readDefault();
          return current ? HttpResponse.json({ data: current }) : error(404, "RESOURCE_NOT_FOUND");
        }),
        http.get("*/ai-models", ({ request }) => {
          const params = new URL(request.url).searchParams;
          if (params.get("status") === "active") {
            expect(params.get("task_type")).toBe(model.task_type);
            families();
          }
          return responsePage([model], request);
        }),
        http.get("*/ai-models/:modelId/versions", ({ request }) => {
          if (new URL(request.url).searchParams.get("status") === "available") versions();
          return responsePage([
            eligible,
            version,
            { ...eligible, id: "bad-runtime", display_label: "Sin runtime", verification_summary: { storage_verified: true, runtime_verified: false } },
            { ...eligible, id: "bad-checkpoint", display_label: "Sin checkpoint", artifacts: [] },
            { ...eligible, id: "retired", display_label: "Retirada", status: "retired" },
          ], request);
        }),
        http.put("*/ai-models/default", async ({ request }) => {
          expect(request.headers.get("authorization")).toBe("Bearer mock-access");
          writes(await request.json());
          await delay(100);
          current = { ...selectedDefault, revision: 1 };
          return HttpResponse.json({ data: current });
        })
      );
      renderAt(directoryPath);
      expect(await screen.findByText("No hay modelo predeterminado configurado.")).toBeInTheDocument();
      const panel = await openSelection("Configurar modelo predeterminado");
      expect(within(panel).queryByRole("option", { name: /Sin runtime|Sin checkpoint|Retirada|Versión de prueba/ })).not.toBeInTheDocument();
      const confirm = await confirmSelection(panel);
      expect(writes).not.toHaveBeenCalled();
      expect(screen.getByRole("alertdialog")).toHaveTextContent("Revisión esperada: 0");
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
      expect(writes).not.toHaveBeenCalled();
      fireEvent.click(await confirmSelection(panel));
      await waitFor(() => expect(writes).toHaveBeenCalledOnce());
      expect(writes).toHaveBeenCalledWith({ task_type: model.task_type, model_version_id: eligible.id, expected_revision: 0 });
      expect(screen.getByRole("button", { name: "Confirmar cambio" })).toBeDisabled();
      expect(await screen.findByText("Modelo predeterminado actualizado correctamente.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Ver versión predeterminada" })).toHaveAttribute("href", `${modelPath}/versions/${eligible.id}`);
      expect(within(panel).getByRole("option", { name: /Predeterminada actual/ })).toBeDisabled();
      expect(families.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(versions.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(readDefault.mock.calls.length).toBeGreaterThanOrEqual(3);
      expect(confirm).not.toBeInTheDocument();
    });

    it("refreshes after 409 and requires a new selection and confirmation using the latest revision", async () => {
      let current = { ...defaultModel, revision: 7 };
      const writes = vi.fn();
      const refreshed = vi.fn();
      server.use(
        http.get("*/ai-models/default", async () => {
          if (current.revision === 8) {
            await delay(200);
            refreshed();
          }
          return HttpResponse.json({ data: current });
        }),
        http.get("*/ai-models/:modelId/versions", ({ request }) => responsePage([eligible], request)),
        http.put("*/ai-models/default", async ({ request }) => {
          writes(await request.json());
          if (writes.mock.calls.length === 1) {
            current = { ...defaultModel, version: "3.0.0", display_label: "Selección concurrente", revision: 8 };
            return error(409, "RESOURCE_CONFLICT");
          }
          current = { ...selectedDefault, revision: 9 };
          return HttpResponse.json({ data: current });
        })
      );
      renderAt(directoryPath);
      const panel = await openSelection();
      fireEvent.click(await confirmSelection(panel));
      await waitFor(() => expect(writes).toHaveBeenCalledOnce());
      expect(screen.getByRole("button", { name: "Confirmar cambio" })).toBeDisabled();
      expect(await screen.findByText(/Conflicto de configuración \(409\)/)).toBeInTheDocument();
      expect(refreshed).toHaveBeenCalled();
      expect(screen.getByText("Selección concurrente")).toBeInTheDocument();
      expect(within(panel).getByRole("button", { name: "Definir como predeterminada" })).toBeDisabled();
      expect(writes).toHaveBeenCalledWith({ task_type: model.task_type, model_version_id: eligible.id, expected_revision: 7 });
      const confirm = await confirmSelection(panel);
      expect(screen.getByRole("alertdialog")).toHaveTextContent("Revisión esperada: 8");
      expect(writes).toHaveBeenCalledOnce();
      fireEvent.click(confirm);
      expect(await screen.findByText("Modelo predeterminado actualizado correctamente.")).toBeInTheDocument();
      expect(writes).toHaveBeenNthCalledWith(2, { task_type: model.task_type, model_version_id: eligible.id, expected_revision: 8 });
    });

    it("blocks another attempt when the refresh following a conflict fails", async () => {
      let conflict = false;
      let failRefresh = true;
      const writes = vi.fn();
      server.use(
        http.get("*/ai-models/default", () => conflict && failRefresh ? error(503, "SERVICE_UNAVAILABLE") : HttpResponse.json({ data: { ...defaultModel, revision: conflict ? 2 : 1 } })),
        http.get("*/ai-models/:modelId/versions", ({ request }) => responsePage([eligible], request)),
        http.put("*/ai-models/default", () => {
          writes();
          conflict = true;
          return error(409, "RESOURCE_CONFLICT");
        })
      );
      renderAt(directoryPath);
      const panel = await openSelection();
      fireEvent.click(await confirmSelection(panel));
      expect(await screen.findByText(/Conflicto de configuración \(409\)/, {}, { timeout: 5000 })).toBeInTheDocument();
      fireEvent.change(within(panel).getByLabelText("Versión disponible"), { target: { value: eligible.id } });
      expect(within(panel).getByRole("button", { name: "Definir como predeterminada" })).toBeDisabled();
      expect(writes).toHaveBeenCalledOnce();
      failRefresh = false;
      fireEvent.click(screen.getByRole("button", { name: "Reintentar predeterminado" }));
      await waitFor(() => expect(within(panel).getByRole("button", { name: "Definir como predeterminada" })).toBeEnabled());
    });

    it("pages through families and available versions including a page with no technically eligible version", async () => {
      const family = { ...model, id: "55555555-5555-4555-8555-555555555555", name: "Segunda familia", code: "second-family" };
      const nextVersion = { ...eligible, model_id: family.id };
      const familyPages = vi.fn();
      const versionPages = vi.fn();
      let registryChanged = false;
      server.use(
        http.get("*/ai-models", ({ request }) => {
          const params = new URL(request.url).searchParams;
          if (params.get("status") !== "active") return responsePage([model], request);
          const page = Number(params.get("page"));
          familyPages(page);
          if (registryChanged) return responsePage(page === 1 ? [model] : [], request, 1);
          return responsePage(page === 1 ? [model] : [family], request, 21);
        }),
        http.get("*/ai-models/:modelId/versions", ({ params, request }) => {
          if (new URL(request.url).searchParams.get("status") !== "available") return responsePage([version], request);
          expect(params.modelId).toBe(family.id);
          const page = Number(new URL(request.url).searchParams.get("page"));
          versionPages(page);
          return responsePage(page === 1 ? [{ ...nextVersion, verification_summary: null }] : [nextVersion], request, 21);
        }),
        http.put("*/ai-models/default", () => {
          registryChanged = true;
          return error(409, "RESOURCE_CONFLICT");
        })
      );
      renderAt(directoryPath);
      fireEvent.click(await screen.findByRole("button", { name: "Cambiar modelo predeterminado" }));
      const panel = screen.getByRole("region", { name: "Selección de modelo predeterminado" });
      const familyPagination = await within(panel).findByRole("group", { name: "Paginación de familias" });
      fireEvent.click(within(familyPagination).getByRole("button", { name: "Página siguiente" }));
      await within(panel).findByRole("option", { name: /Segunda familia/ });
      fireEvent.change(within(panel).getByLabelText("Familia de modelos"), { target: { value: family.id } });
      expect(await within(panel).findByText("No hay versiones elegibles en esta página.")).toBeInTheDocument();
      expect(within(panel).getByRole("button", { name: "Definir como predeterminada" })).toBeDisabled();
      fireEvent.click(within(within(panel).getByRole("group", { name: "Paginación de versiones" })).getByRole("button", { name: "Página siguiente" }));
      await within(panel).findByRole("option", { name: /Versión elegible/ });
      const confirm = await confirmSelection(panel);
      expect(familyPages.mock.calls).toEqual([[1], [2]]);
      expect(versionPages.mock.calls).toEqual([[1], [2]]);
      fireEvent.click(confirm);
      expect(await screen.findByText(/Conflicto de configuración \(409\)/)).toBeInTheDocument();
      fireEvent.click(within(panel).getByRole("button", { name: "Volver a la primera página de familias" }));
      expect(await within(panel).findByRole("option", { name: /Modelo de prueba/ })).toBeInTheDocument();
    });

    it("rejects missing or invalid expected_revision before issuing a PUT", async () => {
      const writes = vi.fn();
      server.use(http.put("*/ai-models/default", () => { writes(); return error(422, "VALIDATION_ERROR"); }));
      for (const revision of [-1, 1.5, Number.NaN, undefined]) {
        await expect(aiModelsService.setDefaultModel({ task_type: model.task_type, model_version_id: eligible.id, expected_revision: revision as number })).rejects.toThrow("Se requiere una revisión válida");
      }
      expect(writes).not.toHaveBeenCalled();
    });

    it("does not offer selection or request the default when read_default is absent", async () => {
      mockAuth(["ADMIN"], ["ai_models:manage", "ai_models:read"]);
      const read = vi.fn();
      server.use(http.get("*/ai-models/default", () => { read(); return error(403, "FORBIDDEN"); }));
      renderAt(directoryPath);
      expect(await screen.findByText("No tienes permiso para consultar el modelo predeterminado.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Cambiar modelo predeterminado|Configurar modelo predeterminado/ })).not.toBeInTheDocument();
      expect(read).not.toHaveBeenCalled();
    });

    it.each([
      { roles: ["ADMIN"], path: directoryPath },
      { roles: ["RADIOLOGIST"], path: "/radiologist/ai-validation" },
    ])("shows only the default projection for $roles with read_default", async ({ roles, path }) => {
      mockAuth(roles, ["ai_models:read_default"]);
      const catalog = vi.fn();
      const writes = vi.fn();
      server.use(
        http.get("*/ai-models", () => { catalog(); return error(403, "FORBIDDEN"); }),
        http.put("*/ai-models/default", () => { writes(); return error(403, "FORBIDDEN"); })
      );
      renderAt(path);
      expect(await screen.findByText("Versión de prueba", {}, { timeout: 5000 })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Cambiar modelo predeterminado|Configurar modelo predeterminado|Registrar modelo/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Ver versión predeterminada" })).not.toBeInTheDocument();
      expect(catalog).not.toHaveBeenCalled();
      expect(writes).not.toHaveBeenCalled();
    });

    it.each([
      { roles: ["ADMIN"], permissions: ["ai_models:read_default"] },
      { roles: ["RADIOLOGIST"], permissions: ["ai_models:manage", "ai_models:read_default"] },
      { roles: ["PATIENT"], permissions: ["ai_models:manage"] },
    ])("rejects mutation calls for $roles with $permissions", async ({ roles, permissions }) => {
      mockAuth(roles, permissions);
      const writes = vi.fn();
      server.use(http.put("*/ai-models/default", () => { writes(); return error(403, "FORBIDDEN"); }));
      const { result } = renderMutationHook(() => useSetAIDefaultModelMutation());
      await act(async () => {
        await expect(result.current.mutateAsync({ task_type: model.task_type, model_version_id: eligible.id, expected_revision: 0 })).rejects.toThrow("No tienes permiso");
      });
      expect(writes).not.toHaveBeenCalled();
    });
  });
});
