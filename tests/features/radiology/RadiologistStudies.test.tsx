import React from "react";
import { webcrypto } from "node:crypto";
import { transferableAbortController } from "node:util";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, MemoryRouter, RouterProvider, useRoutes } from "react-router-dom";
import { delay, http, HttpResponse } from "msw";
import { router } from "@/app/router";
import * as AuthContext from "@/features/auth/context/AuthContext";
import { useMyStudiesQuery, useMyStudyQuery } from "@/features/studies/hooks/useStudies";
import { studiesService } from "@/features/studies/services/studies.service";
import { studyCreateSchema, studyUpdateSchema } from "@/features/studies/schemas/study.schemas";
import { getTodayLocalIsoDate } from "@/features/patient/schemas/patient.schemas";
import { apiClient, setAuthTokens } from "@/lib/api/client";
import type { StudyView, SeriesListView } from "@/features/studies/types";
import { server } from "../../mocks/server";

const radiologistId = "10000000-0000-0000-0000-000000000001";
const studyId = "20000000-0000-0000-0000-000000000001";
const patientId = "30000000-0000-0000-0000-000000000001";
const study: StudyView = {
  id: studyId,
  title: "Estudio de prueba",
  patient_id: patientId,
  patient: { id: patientId, patient_code: "TEST-001", first_name: "Paciente", last_name: "Prueba" },
  assigned_radiologist_id: radiologistId,
  assigned_radiologist: { id: radiologistId, first_name: "Radiólogo", last_name: "Prueba" },
  study_date: "2026-12-20",
  status: "active",
  archived_at: null,
  study_instance_uid: null,
  archive_reason: null,
  created_by: radiologistId,
  updated_by: radiologistId,
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-20T10:00:00Z",
};
const series: SeriesListView = {
  id: "40000000-0000-0000-0000-000000000001",
  study_id: studyId,
  modality: "CT",
  label: "Serie de prueba",
  series_number: 1,
  ingestion_status: "registered",
  instance_count: 0,
  rows: null,
  columns: null,
  verified_at: null,
  created_at: study.created_at,
  updated_at: study.updated_at,
};

function setUser(roles = ["RADIOLOGIST"], permissions?: string[]) {
  vi.spyOn(AuthContext, "useAuth").mockReturnValue({
    user: { id: radiologistId, first_name: "Radiólogo", last_name: "Prueba", email: "test@example.org", roles, permissions },
    isAuthenticated: true, isLoading: false,
    login: vi.fn(), logout: vi.fn(), logoutAll: vi.fn(), refreshToken: vi.fn(), refetchUser: vi.fn(),
  });
}

function createClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function ConfiguredRoutes() {
  return useRoutes(router.routes[0].children ?? []);
}

function renderPortal(path = "/radiologist/studies", client = createClient()) {
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><ConfiguredRoutes /></MemoryRouter></QueryClientProvider>);
}

function page<T>(data: T[], total = data.length, currentPage = 1, size = 20) {
  return { data, total, page: currentPage, size };
}

describe("UI-RAD-03.2C edición de estudios", () => {
  const detailPath = `/radiologist/studies/${studyId}`;
  const editPath = `${detailPath}/edit`;
  let persisted: StudyView;
  let requests: unknown[];

  beforeEach(() => {
    vi.restoreAllMocks();
    // Data routers create native Requests, which require Node's AbortSignal in jsdom.
    vi.stubGlobal("AbortController", transferableAbortController().constructor);
    vi.stubGlobal("AbortSignal", transferableAbortController().signal.constructor);
    setAuthTokens("test-access", "test-csrf");
    setUser(["RADIOLOGIST"], ["studies:read", "studies:update"]);
    persisted = { ...study };
    requests = [];
    server.use(
      http.get("*/studies", () => HttpResponse.json(page([persisted]))),
      http.get("*/studies/:studyId", () => HttpResponse.json({ data: persisted })),
      http.get("*/studies/:studyId/series", () => HttpResponse.json(page([]))),
      http.patch("*/studies/:studyId", async ({ request, params }) => {
        expect(params.studyId).toBe(studyId);
        expect(request.headers.get("Authorization")).toBe("Bearer test-access");
        const payload = await request.json() as Partial<StudyView>;
        requests.push(payload);
        persisted = { ...persisted, ...payload };
        return HttpResponse.json({ data: persisted });
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  function renderEditor(path = editPath, client = createClient()) {
    const memoryRouter = createMemoryRouter(router.routes[0].children ?? [], { initialEntries: [path] });
    render(<QueryClientProvider client={client}><RouterProvider router={memoryRouter} /></QueryClientProvider>);
    return memoryRouter;
  }

  const title = () => screen.getByLabelText("Título *");
  const date = () => screen.getByLabelText("Fecha del estudio (opcional)");
  const save = () => screen.getByRole("button", { name: "Guardar cambios" });

  it("opens the editor, preloads only metadata, patches changed fields and refreshes detail and list", async () => {
    const client = createClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const navigation = renderEditor(`${detailPath}?page=2`, client);
    fireEvent.click(await screen.findByRole("link", { name: "Editar estudio" }, { timeout: 5000 }));
    await screen.findByRole("heading", { name: "Editar estudio" }, { timeout: 5000 });
    expect(title()).toHaveValue(study.title);
    expect(date()).toHaveValue(study.study_date);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(save()).toBeDisabled();
    fireEvent.change(title(), { target: { value: "  TC actualizado  " } });
    fireEvent.click(save());
    expect(await screen.findByRole("heading", { name: "TC actualizado" })).toBeInTheDocument();
    expect(screen.getByText("Estudio actualizado correctamente.")).toBeInTheDocument();
    expect(requests).toEqual([{ title: "TC actualizado" }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["studies", "RADIOLOGIST", radiologistId] });
    expect(navigation.state.location.pathname).toBe(detailPath);
    expect(navigation.state.location.search).toBe("?page=2");
    fireEvent.click(screen.getByRole("link", { name: "Volver a Estudios" }));
    expect(await screen.findByText("TC actualizado")).toBeInTheDocument();
  }, 10000);

  it("accepts a nullable date and sends only the cleared field", async () => {
    renderEditor();
    await screen.findByLabelText("Fecha del estudio (opcional)");
    fireEvent.change(date(), { target: { value: "" } });
    fireEvent.click(save());
    await screen.findByText("Estudio actualizado correctamente.");
    expect(requests).toEqual([{ study_date: null }]);
  });

  it("validates titles and calendar dates without an unnecessary PATCH", async () => {
    renderEditor();
    await screen.findByLabelText("Título *");
    fireEvent.change(title(), { target: { value: "   " } });
    fireEvent.click(save());
    expect(await screen.findByText("Ingresa un título.")).toBeInTheDocument();
    expect(studyUpdateSchema.safeParse({ title: "a".repeat(121), study_date: "" }).success).toBe(false);
    expect(studyUpdateSchema.safeParse({ title: "TC", study_date: "2026-02-30" }).success).toBe(false);
    fireEvent.change(title(), { target: { value: ` ${study.title} ` } });
    fireEvent.click(save());
    await waitFor(() => expect(save()).toBeDisabled());
    expect(requests).toEqual([]);
  });

  it("locks the date for studies with a DICOM UID and allows title changes", async () => {
    persisted.study_instance_uid = "1.2.3";
    renderEditor();
    await screen.findByLabelText("Título *");
    expect(date()).toHaveAttribute("readonly");
    fireEvent.change(title(), { target: { value: "Nuevo título" } });
    fireEvent.click(save());
    await screen.findByText("Estudio actualizado correctamente.");
    expect(requests).toEqual([{ title: "Nuevo título" }]);
  });

  it.each(["permission", "archived", "unassigned"])("denies editing for %s", async (reason) => {
    if (reason === "permission") setUser(["RADIOLOGIST"], ["studies:read"]);
    if (reason === "archived") persisted.status = "archived";
    if (reason === "unassigned") persisted.assigned_radiologist_id = patientId;
    const navigation = renderEditor(detailPath);
    if (reason === "unassigned") await screen.findByText("El recurso no está disponible para tu cuenta.");
    else await screen.findByRole("heading", { name: study.title });
    expect(screen.queryByRole("link", { name: "Editar estudio" })).not.toBeInTheDocument();
    await act(async () => { await navigation.navigate(editPath); });
    await screen.findByText(reason === "unassigned" ? "El recurso no está disponible para tu cuenta." : /No tienes autorización para editar/);
    expect(screen.queryByLabelText("Título *")).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it("allows the published roles-only profile to request editing and cancels cleanly", async () => {
    setUser();
    renderEditor();
    await screen.findByLabelText("Título *");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await screen.findByRole("heading", { name: study.title });
    expect(requests).toEqual([]);
  });

  it("warns about unsaved edits on cancel, navigation and browser unload", async () => {
    const navigation = renderEditor();
    await screen.findByLabelText("Título *");
    fireEvent.change(title(), { target: { value: "Borrador" } });
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(title()).toHaveValue("Borrador");
    await act(async () => { await navigation.navigate("/radiologist/studies"); });
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descartar cambios" }));
    await screen.findByRole("heading", { name: "Estudios Radiológicos" });
    expect(requests).toEqual([]);
  });

  it.each([400, 401, 403, 404, 409, 422, 503])("handles HTTP %s without displaying a false success", async (status) => {
    server.use(
      http.patch("*/studies/:studyId", () => HttpResponse.json({ error: { code: "TEST", message: "Error de prueba" } }, { status })),
      http.post("*/auth/refresh", () => HttpResponse.json({}, { status: 401 })),
    );
    renderEditor();
    await screen.findByLabelText("Título *");
    fireEvent.change(title(), { target: { value: "Borrador" } });
    fireEvent.click(save());
    if (status === 401) await screen.findByText(/Tu sesión ha expirado/);
    else if ([403, 404].includes(status)) await screen.findByText(/Ya no tienes autorización/);
    else {
      await screen.findByText(/Error de prueba/);
      expect(title()).toHaveValue("Borrador");
    }
    expect(screen.queryByText("Estudio actualizado correctamente.")).not.toBeInTheDocument();
  });

  it("recovers an uncertain network result by reading the persisted values before retrying", async () => {
    const patch = vi.fn();
    server.use(http.patch("*/studies/:studyId", async ({ request }) => {
      patch();
      persisted = { ...persisted, ...await request.json() as Partial<StudyView> };
      return HttpResponse.error();
    }));
    renderEditor();
    await screen.findByLabelText("Título *");
    fireEvent.change(title(), { target: { value: "Guardado en servidor" } });
    fireEvent.click(save());
    await screen.findByText(/Conservamos tus cambios/);
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await screen.findByText("Estudio actualizado correctamente.");
    expect(patch).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("heading", { name: "Guardado en servidor" })).toBeInTheDocument();
  });

  it("detects concurrent metadata changes before sending a PATCH", async () => {
    renderEditor();
    await screen.findByLabelText("Título *");
    fireEvent.change(title(), { target: { value: "Mi cambio" } });
    persisted = { ...persisted, title: "Otro cambio" };
    fireEvent.click(save());
    await screen.findByText(/Los metadatos cambiaron/);
    expect(requests).toEqual([]);
  });

  it("prevents saving after reassignment or new DICOM UID", async () => {
    renderEditor();
    await screen.findByLabelText("Título *");
    fireEvent.change(date(), { target: { value: "2026-12-19" } });
    persisted = { ...persisted, study_instance_uid: "1.2.3" };
    fireEvent.click(save());
    await screen.findByText(/ya no permite estos cambios/);
    expect(requests).toEqual([]);
    persisted = { ...persisted, assigned_radiologist_id: patientId };
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    await screen.findByText(/Ya no tienes autorización/);
    expect(requests).toEqual([]);
  });

  it("preloads an absent date and prevents double submission of both changes", async () => {
    persisted.study_date = null;
    renderEditor();
    await screen.findByLabelText("Título *");
    expect(date()).toHaveValue("");
    fireEvent.change(title(), { target: { value: "Otro título" } });
    fireEvent.change(date(), { target: { value: "2026-12-19" } });
    const button = save();
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText("Estudio actualizado correctamente.");
    expect(requests).toEqual([{ title: "Otro título", study_date: "2026-12-19" }]);
  });
});

describe("UI-RAD-03.2A creación de estudios", () => {
  const creationPath = "/radiologist/studies/new";
  const createButton = () => screen.getByRole("button", { name: "Crear estudio" });

  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
    sessionStorage.clear();
    setAuthTokens("test-access", "test-csrf");
    setUser(["RADIOLOGIST"], ["studies:read", "studies:create"]);
    server.use(
      http.get("*/studies/eligible-patients", () => HttpResponse.json(page([study.patient]))),
      http.get("*/studies", () => HttpResponse.json(page([]))),
      http.get("*/studies/:studyId", () => HttpResponse.json({ data: study })),
      http.get("*/studies/:studyId/series", () => HttpResponse.json(page([])))
    );
  });

  async function fillForm() {
    await screen.findByRole("option", { name: /Paciente Prueba/ });
    fireEvent.change(screen.getByLabelText("Paciente autorizado *"), { target: { value: patientId } });
    fireEvent.change(screen.getByLabelText("Título *"), { target: { value: study.title } });
    fireEvent.change(screen.getByLabelText("Fecha del estudio (opcional)"), { target: { value: study.study_date } });
  }

  it("opens the form, validates required fields, posts only allowed fields and navigates to detail", async () => {
    const requests: unknown[] = [];
    server.use(http.post("*/studies", async ({ request }) => {
      expect(request.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/i);
      requests.push(await request.json());
      await delay(100);
      return HttpResponse.json({ data: study }, { status: 201 });
    }));
    const client = createClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderPortal("/radiologist/studies", client);
    fireEvent.click(await screen.findByRole("link", { name: "Nuevo estudio" }, { timeout: 5000 }));
    await screen.findByRole("option", { name: /Paciente Prueba/ });
    fireEvent.click(createButton());
    expect(await screen.findByText("Selecciona un paciente autorizado.")).toBeInTheDocument();
    expect(await screen.findByText("Ingresa un título.")).toBeInTheDocument();
    expect(requests).toHaveLength(0);
    await fillForm();
    const button = createButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole("heading", { name: study.title })).toBeInTheDocument();
    expect(requests).toEqual([{ patient_id: patientId, title: study.title, study_date: study.study_date }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["studies"] });
  }, 10000);

  it("validates UUID, trimmed title length and calendar date, with optional date", () => {
    const valid = { patient_id: patientId, title: "TC de tórax", study_date: "" };
    expect(studyCreateSchema.safeParse(valid).success).toBe(true);
    expect(studyCreateSchema.safeParse({ ...valid, patient_id: "invalid" }).success).toBe(false);
    expect(studyCreateSchema.safeParse({ ...valid, title: " " }).success).toBe(false);
    expect(studyCreateSchema.safeParse({ ...valid, title: "a".repeat(121) }).success).toBe(false);
    expect(studyCreateSchema.safeParse({ ...valid, study_date: "2026-02-30" }).success).toBe(false);
  });

  it("defaults to today's local date and prevents submitting a future date", async () => {
    const submit = vi.fn();
    server.use(http.post("*/studies", () => { submit(); return HttpResponse.json({ data: study }, { status: 201 }); }));
    renderPortal(creationPath);
    await screen.findByRole("option", { name: /Paciente Prueba/ });
    const date = screen.getByLabelText("Fecha del estudio (opcional)");
    expect(date).toHaveValue(getTodayLocalIsoDate());
    expect(date).toHaveAttribute("max", getTodayLocalIsoDate());
    await fillForm();
    fireEvent.change(date, { target: { value: "2099-12-31" } });
    fireEvent.click(createButton());
    expect(await screen.findByText("La fecha del estudio no puede ser futura.")).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
    fireEvent.change(date, { target: { value: getTodayLocalIsoDate() } });
    fireEvent.click(createButton());
    expect(await screen.findByRole("heading", { name: study.title })).toBeInTheDocument();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("keeps the native selector mounted and usable while authorized patients are refreshed", async () => {
    const patientRequests = vi.fn();
    const requests: unknown[] = [];
    server.use(
      http.get("*/studies/eligible-patients", async () => {
        patientRequests();
        if (patientRequests.mock.calls.length > 1) await delay(250);
        return HttpResponse.json(page([study.patient]));
      }),
      http.post("*/studies", async ({ request }) => {
        requests.push(await request.json());
        return HttpResponse.json({ data: study }, { status: 201 });
      })
    );
    renderPortal(creationPath);
    await screen.findByRole("option", { name: /Paciente Prueba/ });
    const select = screen.getByLabelText("Paciente autorizado *");
    fireEvent.click(screen.getByRole("button", { name: "Actualizar pacientes" }));
    await screen.findByText("Actualizando pacientes autorizados…");
    expect(screen.getByLabelText("Paciente autorizado *")).toBe(select);
    expect(select).toBeEnabled();
    fireEvent.change(select, { target: { value: patientId } });
    expect(select).toHaveValue(patientId);
    fireEvent.change(screen.getByLabelText("Título *"), { target: { value: study.title } });
    await waitFor(() => expect(createButton()).toBeEnabled());
    expect(select).toHaveValue(patientId);
    fireEvent.click(createButton());
    expect(await screen.findByRole("heading", { name: study.title })).toBeInTheDocument();
    expect(requests).toEqual([{ patient_id: patientId, title: study.title, study_date: getTodayLocalIsoDate() }]);
  });

  it("handles an eligible-patient error, retry and empty list", async () => {
    let count = 0;
    server.use(http.get("*/studies/eligible-patients", () => ++count === 1 ? HttpResponse.json({}, { status: 503 }) : HttpResponse.json(page([]))));
    renderPortal(creationPath);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar pacientes" }));
    expect(await screen.findByText(/No hay pacientes autorizados/)).toBeInTheDocument();
    expect(createButton()).toBeDisabled();
  });

  it("does not expose the create action or query eligible patients without permission", async () => {
    setUser(["RADIOLOGIST"], ["studies:read"]);
    const eligible = vi.fn();
    server.use(http.get("*/studies/eligible-patients", () => { eligible(); return HttpResponse.json(page([])); }));
    const { unmount } = renderPortal();
    await screen.findByText(/No hay estudios asignados/);
    expect(screen.queryByRole("link", { name: "Nuevo estudio" })).not.toBeInTheDocument();
    unmount();
    renderPortal(creationPath);
    expect(await screen.findByText(/permiso de creación/)).toBeInTheDocument();
    expect(eligible).not.toHaveBeenCalled();
  });

  it.each(["PATIENT", "ADMIN"])("protects the creation route from %s accounts", async (role) => {
    setUser([role], ["studies:create"]);
    const eligible = vi.fn();
    server.use(http.get("*/studies/eligible-patients", () => { eligible(); return HttpResponse.json(page([])); }));
    renderPortal(creationPath);
    expect(await screen.findByText(/Acceso denegado/i)).toBeInTheDocument();
    expect(eligible).not.toHaveBeenCalled();
  });

  it("allows selection only from the current authorized patient page", async () => {
    const second = { ...study.patient, id: "30000000-0000-0000-0000-000000000002", first_name: "Segundo" };
    server.use(http.get("*/studies/eligible-patients", ({ request }) => {
      const current = Number(new URL(request.url).searchParams.get("page"));
      return HttpResponse.json(page([current === 1 ? study.patient : second], 21, current));
    }));
    renderPortal(creationPath);
    await fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(await screen.findByRole("option", { name: /Segundo Prueba/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Paciente Prueba/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Paciente autorizado *")).toHaveValue("");
  });

  it("reports an expired session after refresh is rejected", async () => {
    server.use(
      http.post("*/studies", () => HttpResponse.json({}, { status: 401 })),
      http.post("*/auth/refresh", () => HttpResponse.json({}, { status: 401 }))
    );
    renderPortal(creationPath);
    await fillForm();
    fireEvent.click(createButton());
    expect(await screen.findByText(/Tu sesión ha expirado/)).toBeInTheDocument();
  });

  it("reuses the same creation key after a simulated timeout following server creation", async () => {
    const keys: (string | null)[] = [];
    server.use(http.post("*/studies", async ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      return HttpResponse.json({ data: study }, { status: 201 });
    }));
    const interceptor = apiClient.interceptors.response.use((response) => {
      if (response.config.method === "post" && response.config.url === "/studies" && keys.length === 1) {
        throw new AxiosError("timeout of 20000ms exceeded", "ECONNABORTED", response.config);
      }
      return response;
    });
    try {
      renderPortal(creationPath);
      await fillForm();
      fireEvent.click(createButton());
      const retry = await screen.findByRole("button", { name: "Reintentar creación" });
      fireEvent.click(retry);
      expect(await screen.findByRole("heading", { name: study.title })).toBeInTheDocument();
      expect(keys).toHaveLength(2);
      expect(keys[0]).toBe(keys[1]);
    } finally {
      apiClient.interceptors.response.eject(interceptor);
    }
  });

  it.each(["network", "503", "409", "429"])("reuses the exact key and payload after an uncertain %s response", async (failure) => {
    const requests: { key: string | null; payload: unknown }[] = [];
    server.use(http.post("*/studies", async ({ request }) => {
      requests.push({ key: request.headers.get("Idempotency-Key"), payload: await request.json() });
      if (requests.length === 1) {
        if (failure === "network") return HttpResponse.error();
        return HttpResponse.json({ error: { code: "IDEMPOTENCY_IN_PROGRESS", message: "Pending" } }, { status: Number(failure) });
      }
      return HttpResponse.json({ data: study }, { status: 201, headers: { "Idempotency-Replayed": "true" } });
    }));
    const { unmount } = renderPortal(creationPath);
    await fillForm();
    fireEvent.click(createButton());
    await screen.findByRole("button", { name: "Reintentar creación" });
    const saved = sessionStorage.getItem(`study-creation:${radiologistId}`);
    expect(saved).not.toContain(study.title);
    expect(saved).not.toContain(patientId);
    unmount();
    renderPortal(creationPath);
    await fillForm();
    fireEvent.change(screen.getByLabelText("Título *"), { target: { value: "Otro título" } });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar creación" }));
    expect(await screen.findByText(/Introduce exactamente los datos de la creación pendiente/)).toBeInTheDocument();
    expect(requests).toHaveLength(1);
    await fillForm();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar creación" }));
    expect(await screen.findByRole("heading", { name: study.title })).toBeInTheDocument();
    expect(requests).toHaveLength(2);
    expect(requests[0]).toEqual(requests[1]);
  });

  it.each([400, 403, 404, 409, 422])("allows a new logical creation after definitive HTTP %s", async (status) => {
    const keys: (string | null)[] = [];
    server.use(http.post("*/studies", ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      if (keys.length === 1) return HttpResponse.json(status === 422
        ? { detail: [{ loc: ["body", "title"], msg: "Invalid title", type: "value_error" }] }
        : { error: { code: status === 409 ? "IDEMPOTENCY_CONFLICT" : "REJECTED", message: "Rejected" } }, { status });
      return HttpResponse.json({ data: study }, { status: 201 });
    }));
    renderPortal(creationPath);
    await fillForm();
    fireEvent.click(createButton());
    await screen.findByRole("alert");
    await fillForm();
    fireEvent.click(createButton());
    expect(await screen.findByRole("heading", { name: study.title })).toBeInTheDocument();
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toEqual(keys[1]);
  });
});

describe("UI-RAD-03.1 lectura de estudios y series", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setAuthTokens("test-access", "test-csrf");
    setUser();
    server.use(
      http.get("*/studies/me", () => HttpResponse.json({}, { status: 403 })),
      http.get("*/studies/me/:studyId", () => HttpResponse.json({}, { status: 403 })),
      http.get("*/studies", () => HttpResponse.json(page([study]))),
      http.get("*/studies/:studyId", () => HttpResponse.json({ data: study, message: "OK" })),
      http.get("*/studies/:studyId/series", () => HttpResponse.json(page([series])))
    );
  });

  it("lists assigned studies, uses only supported filters, paginates, and resets page on status/size change", async () => {
    const requests: URLSearchParams[] = [];
    server.use(http.get("*/studies", ({ request }) => {
      expect(request.headers.get("Authorization")).toBe("Bearer test-access");
      const params = new URL(request.url).searchParams;
      requests.push(params);
      const archived = params.get("status") === "archived";
      return HttpResponse.json(page([{ ...study, title: archived ? "Estudio archivado de prueba" : study.title, status: archived ? "archived" : "active" }], 51, Number(params.get("page")), Number(params.get("size"))));
    }));
    renderPortal();
    expect(await screen.findByText("Estudio de prueba")).toBeInTheDocument();
    expect(requests[0].toString()).toBe("page=1&size=20");
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() => expect(requests.at(-1)?.get("page")).toBe("2"));
    await screen.findByText("Estudio de prueba");
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "archived" } });
    expect(await screen.findByText("Estudio archivado de prueba")).toBeInTheDocument();
    expect(requests.at(-1)?.toString()).toBe("page=1&size=20&status=archived");
    fireEvent.change(screen.getByLabelText("Filas:"), { target: { value: "50" } });
    await waitFor(() => expect(requests.at(-1)?.toString()).toBe("page=1&size=50&status=archived"));
  });

  it("opens a study and requests only its authorized series after the detail succeeds", async () => {
    const calls: string[] = [];
    server.use(
      http.get("*/studies/:studyId", ({ params }) => {
        calls.push(`detail:${params.studyId}`);
        return HttpResponse.json({ data: study, message: "OK" });
      }),
      http.get("*/studies/:studyId/series", ({ params, request }) => {
        calls.push(`series:${params.studyId}`);
        const query = new URL(request.url).searchParams;
        return HttpResponse.json(page([series], 25, Number(query.get("page")), Number(query.get("size"))));
      })
    );
    renderPortal("/radiologist/studies?status=active&page=1&size=20");
    fireEvent.click(await screen.findByRole("link", { name: "Ver estudio Estudio de prueba" }));
    expect(await screen.findByRole("heading", { name: study.title })).toBeInTheDocument();
    const seriesList = await screen.findByRole("list", { name: "Series CT asociadas" });
    expect(within(seriesList).getByText("Serie de prueba")).toBeInTheDocument();
    expect(within(seriesList).getByText("Registrada")).toBeInTheDocument();
    expect(calls).toEqual([`detail:${studyId}`, `series:${studyId}`]);
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() => expect(calls.filter((call) => call.startsWith("series:")).length).toBe(2));
    fireEvent.click(screen.getByRole("link", { name: "Volver a Estudios" }));
    expect(await screen.findByLabelText("Estado")).toHaveValue("active");
    expect(await screen.findByText(study.title)).toBeInTheDocument();
  });

  it("handles a failed list request and retry with an empty state", async () => {
    let attempts = 0;
    server.use(http.get("*/studies", () => ++attempts === 1 ? HttpResponse.json({}, { status: 503 }) : HttpResponse.json(page([]))));
    renderPortal();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar estudios" }));
    expect(await screen.findByText(/No hay estudios asignados/i)).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it.each([403, 404])("does not request series after detail access is denied (%s)", async (status) => {
    const seriesRequests = vi.fn();
    server.use(
      http.get("*/studies/:studyId", () => HttpResponse.json({}, { status })),
      http.get("*/studies/:studyId/series", () => { seriesRequests(); return HttpResponse.json(page([])); })
    );
    renderPortal(`/radiologist/studies/${studyId}`);
    expect(await screen.findByRole("button", { name: "Reintentar detalle" })).toBeInTheDocument();
    expect(screen.queryByText(study.title)).not.toBeInTheDocument();
    expect(seriesRequests).not.toHaveBeenCalled();
  });

  it("blocks an explicitly missing read permission without making a study request", async () => {
    setUser(["RADIOLOGIST"], []);
    const requests = vi.fn();
    server.use(http.get("*/studies", () => { requests(); return HttpResponse.json(page([study])); }));
    renderPortal();
    expect(await screen.findByText(/Se requiere el rol RADIOLOGIST y permiso de lectura/i)).toBeInTheDocument();
    expect(requests).not.toHaveBeenCalled();
  });

  it("scopes ADMIN + RADIOLOGIST list to the authenticated assignment", async () => {
    setUser(["ADMIN", "RADIOLOGIST"]);
    const requests = vi.fn();
    server.use(http.get("*/studies", ({ request }) => {
      requests(new URL(request.url).searchParams.get("assigned_radiologist_id"));
      return HttpResponse.json(page([study]));
    }));
    renderPortal();
    expect(await screen.findByText(study.title)).toBeInTheDocument();
    expect(requests).toHaveBeenCalledWith(radiologistId);
  });

  it("does not display a different assignment or request its series even with ADMIN role", async () => {
    setUser(["ADMIN", "RADIOLOGIST"]);
    const requests = vi.fn();
    server.use(
      http.get("*/studies/:studyId", () => HttpResponse.json({ data: { ...study, assigned_radiologist_id: patientId }, message: "OK" })),
      http.get("*/studies/:studyId/series", () => { requests(); return HttpResponse.json(page([series])); })
    );
    renderPortal(`/radiologist/studies/${studyId}`);
    expect(await screen.findByRole("button", { name: "Reintentar detalle" })).toBeInTheDocument();
    expect(screen.queryByText(study.title)).not.toBeInTheDocument();
    expect(requests).not.toHaveBeenCalled();
  });

  it("handles series failure and retries after revalidating the detail", async () => {
    let attempts = 0;
    server.use(http.get("*/studies/:studyId/series", () => ++attempts === 1 ? HttpResponse.json({}, { status: 503 }) : HttpResponse.json(page([]))));
    renderPortal(`/radiologist/studies/${studyId}`);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar series" }));
    expect(await screen.findByText(/no tiene series registradas/i)).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it("hides cached study and series data when a refreshed detail loses its assignment", async () => {
    let detailAttempts = 0;
    const seriesRequests = vi.fn();
    server.use(
      http.get("*/studies/:studyId", () => ++detailAttempts === 1
        ? HttpResponse.json({ data: study, message: "OK" })
        : HttpResponse.json({}, { status: 404 })),
      http.get("*/studies/:studyId/series", () => {
        seriesRequests();
        return HttpResponse.json(page([series]));
      })
    );
    renderPortal(`/radiologist/studies/${studyId}`);
    expect(await screen.findByText(series.label!)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actualizar detalle" }));
    expect(await screen.findByText(/El recurso no está disponible para tu cuenta/i)).toBeInTheDocument();
    expect(screen.queryByText(study.title)).not.toBeInTheDocument();
    expect(screen.queryByText(series.label!)).not.toBeInTheDocument();
    expect(seriesRequests).toHaveBeenCalledTimes(1);
  });

  it("does not display series or study metadata after a series access denial", async () => {
    server.use(http.get("*/studies/:studyId/series", () => HttpResponse.json({}, { status: 403 })));
    renderPortal(`/radiologist/studies/${studyId}`);
    expect(await screen.findByRole("button", { name: "Reintentar acceso al estudio" })).toBeInTheDocument();
    expect(screen.queryByText(study.title)).not.toBeInTheDocument();
    expect(screen.queryByText(series.label!)).not.toBeInTheDocument();
  });

  it("rejects a series response linked to a different study", async () => {
    server.use(http.get("*/studies/:studyId/series", () => HttpResponse.json(page([{ ...series, study_id: patientId }]))));
    renderPortal(`/radiologist/studies/${studyId}`);
    expect(await screen.findByRole("button", { name: "Reintentar acceso al estudio" })).toBeInTheDocument();
    expect(screen.queryByText(series.label!)).not.toBeInTheDocument();
  });

  it("does not request a series after an invalid study identifier", async () => {
    const requests = vi.fn();
    server.use(http.get("*/studies/:studyId", () => { requests(); return HttpResponse.json({ data: study }); }));
    renderPortal("/radiologist/studies/not-a-uuid");
    expect(await screen.findByText(/identificador del estudio no es válido/i)).toBeInTheDocument();
    expect(requests).not.toHaveBeenCalled();
  });

  it("exposes the /me projection hooks exclusively to PATIENT", async () => {
    const own = { id: studyId, title: study.title, study_date: null, availability_status: "available" };
    const requests = vi.fn();
    server.use(
      http.get("*/studies/me", () => { requests("list"); return HttpResponse.json(page([own])); }),
      http.get("*/studies/me/:studyId", () => { requests("detail"); return HttpResponse.json({ data: own, message: "OK" }); })
    );
    const client = createClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(() => ({ list: useMyStudiesQuery(), detail: useMyStudyQuery(studyId) }), { wrapper });
    expect(result.current.list.fetchStatus).toBe("idle");
    expect(result.current.detail.fetchStatus).toBe("idle");
    expect(requests).not.toHaveBeenCalled();
    setUser(["PATIENT"]);
    rerender();
    await waitFor(() => expect(result.current.list.data?.data).toEqual([own]));
    await waitFor(() => expect(result.current.detail.data).toEqual(own));
    expect(requests).toHaveBeenCalledTimes(2);
  });

  it("reuses the existing refresh flow on a 401 during read", async () => {
    let attempts = 0;
    server.use(
      http.get("*/studies", ({ request }) => {
        attempts++;
        if (request.headers.get("Authorization") === "Bearer test-access") return HttpResponse.json({}, { status: 401 });
        expect(request.headers.get("Authorization")).toBe("Bearer renewed");
        return HttpResponse.json(page([study]));
      }),
      http.post("*/auth/refresh", ({ request }) => {
        expect(request.headers.get("X-CSRF-Token")).toBe("test-csrf");
        return HttpResponse.json({ access_token: "renewed", csrf_token: "renewed-csrf" });
      })
    );
    expect((await studiesService.listStudies()).data).toEqual([study]);
    expect(attempts).toBe(2);
  });
});
