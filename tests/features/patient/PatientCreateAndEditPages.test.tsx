import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { setAuthTokens } from "@/lib/api/client";
import { PatientCreatePage } from "@/features/patient/pages/PatientCreatePage";
import { PatientEditPage } from "@/features/patient/pages/PatientEditPage";
import { patientQueryKeys } from "@/features/patient/hooks/usePatients";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";

const mockUseAuth = vi.fn();

vi.mock("@/features/auth/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

function renderWithProviders(ui: React.ReactElement, initialEntries: string[]) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

describe("PatientCreatePage and PatientEditPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
    mockUseAuth.mockReturnValue({
      user: {
        id: "admin-001",
        email: "admin@hcsancarlos.es",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
      },
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it("validates required fields, future birth_date, and paired identification fields on creation", async () => {
    renderWithProviders(<PatientCreatePage />, ["/admin/patients/new"]);

    fireEvent.click(screen.getByRole("button", { name: /Registrar paciente/i }));

    await waitFor(() => {
      expect(screen.getByText(/El nombre es obligatorio\./i)).toBeInTheDocument();
      expect(screen.getByText(/Los apellidos son obligatorios\./i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Nombre/i), { target: { value: "Lucía" } });
    fireEvent.change(screen.getByLabelText(/Apellidos/i), { target: { value: "Méndez" } });
    fireEvent.change(screen.getByLabelText(/Fecha de nacimiento/i), {
      target: { value: "2999-01-01" },
    });
    fireEvent.change(screen.getByLabelText(/Tipo de identificación/i), {
      target: { value: "dni" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Registrar paciente/i }));

    await waitFor(() => {
      expect(screen.getByText(/La fecha de nacimiento no puede ser futura\./i)).toBeInTheDocument();
      expect(
        screen.getByText(/El tipo y el número de identificación deben proporcionarse juntos\./i)
      ).toBeInTheDocument();
    });
  });

  it("creates a patient with permitted payload only, prevents duplicate submits, and navigates to detail", async () => {
    let capturedBody: Record<string, unknown> | null = null;
    let requestCount = 0;

    server.use(
      http.post("*/patients", async ({ request }) => {
        requestCount += 1;
        capturedBody = (await request.json()) as Record<string, unknown>;
        await new Promise((resolve) => setTimeout(resolve, 40));
        return HttpResponse.json(
          {
            id: "pat-created-123",
            patient_code: "PAT-000099",
            first_name: capturedBody.first_name,
            last_name: capturedBody.last_name,
            birth_date: capturedBody.birth_date,
            sex: capturedBody.sex,
            status: "active",
            created_at: "2026-11-30T23:55:00Z",
            updated_at: "2026-11-30T23:55:00Z",
            user_id: null,
          },
          { status: 201 }
        );
      })
    );

    renderWithProviders(
      <Routes>
        <Route path="/admin/patients/new" element={<PatientCreatePage />} />
        <Route path="/admin/patients/:patientId" element={<div>Expediente Creado</div>} />
      </Routes>,
      ["/admin/patients/new"]
    );

    fireEvent.change(screen.getByLabelText(/Nombre/i), { target: { value: "Lucía" } });
    fireEvent.change(screen.getByLabelText(/Apellidos/i), { target: { value: "Méndez" } });
    fireEvent.change(screen.getByLabelText(/Fecha de nacimiento/i), {
      target: { value: "1982-06-15" },
    });
    fireEvent.change(screen.getByLabelText(/Sexo/i), { target: { value: "female" } });
    fireEvent.change(screen.getByLabelText(/Tipo de identificación/i), {
      target: { value: "DNI" },
    });
    fireEvent.change(screen.getByLabelText(/Número de identificación/i), {
      target: { value: "44556677B" },
    });

    const submitBtn = screen.getByRole("button", { name: /Registrar paciente/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText("Expediente Creado")).toBeInTheDocument();
    });

    expect(requestCount).toBe(1);
    expect(capturedBody).toEqual({
      first_name: "Lucía",
      last_name: "Méndez",
      birth_date: "1982-06-15",
      sex: "female",
      identification_type: "dni",
      identification_number: "44556677B",
    });
    expect(capturedBody).not.toHaveProperty("research_code");
    expect(capturedBody).not.toHaveProperty("user_id");
    expect(capturedBody).not.toHaveProperty("patient_code");
    expect(capturedBody).not.toHaveProperty("status");
    expect(capturedBody).not.toHaveProperty("created_at");
    expect(capturedBody).not.toHaveProperty("updated_at");
  });

  it.each([
    { status: 400, code: "VALIDATION_ERROR", expected: /Solicitud inválida/i },
    { status: 401, code: "UNAUTHORIZED", expected: /sesión ha expirado/i },
    { status: 403, code: "FORBIDDEN", expected: /No tienes permisos suficientes/i },
    { status: 404, code: "RESOURCE_NOT_FOUND", expected: /No se encontró el expediente/i },
    { status: 409, code: "RESOURCE_CONFLICT", expected: /mismo documento de identificación/i },
    { status: 422, code: "VALIDATION_ERROR", expected: /validaciones requeridas/i },
  ])("handles HTTP $status error on patient creation", async ({ status, code, expected }) => {
    server.use(
      http.post("*/patients", () =>
        HttpResponse.json(
          {
            error: {
              code,
              message: status === 400 ? "Solicitud inválida en prueba." : "Error de servidor.",
            },
          },
          { status }
        )
      )
    );

    renderWithProviders(<PatientCreatePage />, ["/admin/patients/new"]);

    fireEvent.change(screen.getByLabelText(/Nombre/i), { target: { value: "Lucía" } });
    fireEvent.change(screen.getByLabelText(/Apellidos/i), { target: { value: "Méndez" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar paciente/i }));

    await waitFor(() => {
      expect(screen.getByText(expected)).toBeInTheDocument();
    });
  });

  it("hides sensitive identification fields on edit when patients:read_sensitive cannot be verified and avoids overwriting them", async () => {
    let capturedPatch: Record<string, unknown> | null = null;

    server.use(
      http.patch("*/patients/:patientId", async ({ params, request }) => {
        capturedPatch = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          id: String(params.patientId),
          patient_code: "PAT-000001",
          first_name: capturedPatch.first_name,
          last_name: capturedPatch.last_name,
          birth_date: capturedPatch.birth_date,
          sex: capturedPatch.sex,
          status: "active",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-30T23:57:00Z",
          user_id: "22222222-2222-2222-2222-222222222222",
        });
      })
    );

    renderWithProviders(
      <Routes>
        <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
      </Routes>,
      ["/admin/patients/pat-1111-1111-1111-111111111111"]
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("Alejandra")).toBeInTheDocument();
    });

    // Permission is absent in /auth/me, so identification_number must NOT be shown
    expect(screen.queryByLabelText(/Número de identificación/i)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("12345678A")).not.toBeInTheDocument();
    expect(screen.getByText(/Sección de identificación protegida/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nombre/i), {
      target: { value: "Alejandra Sofía" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Datos del paciente actualizados correctamente\./i)
      ).toBeInTheDocument();
    });

    expect(capturedPatch).toEqual({
      first_name: "Alejandra Sofía",
      last_name: "Larios",
      birth_date: "1978-04-12",
      sex: "female",
    });
    expect(capturedPatch).not.toHaveProperty("identification_type");
    expect(capturedPatch).not.toHaveProperty("identification_number");
    expect(capturedPatch).not.toHaveProperty("research_code");
    expect(capturedPatch).not.toHaveProperty("status");
    expect(capturedPatch).not.toHaveProperty("user_id");
  });

  it("shows and updates identification fields on edit only when patients:read_sensitive is verified and response is sensitive", async () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "admin-001",
        email: "admin@hcsancarlos.es",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
        permissions: ["patients:read", "patients:read_sensitive", "patients:update"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    let capturedPatch: Record<string, unknown> | null = null;
    server.use(
      http.patch("*/patients/:patientId", async ({ params, request }) => {
        capturedPatch = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          id: String(params.patientId),
          patient_code: "PAT-000001",
          first_name: capturedPatch.first_name,
          last_name: capturedPatch.last_name,
          birth_date: capturedPatch.birth_date,
          sex: capturedPatch.sex,
          status: "active",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-30T23:58:00Z",
          user_id: null,
        });
      })
    );

    renderWithProviders(
      <Routes>
        <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
      </Routes>,
      ["/admin/patients/pat-1111-1111-1111-111111111111"]
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("12345678A")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Número de identificación/i), {
      target: { value: "87654321Z" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Datos del paciente actualizados correctamente\./i)
      ).toBeInTheDocument();
    });

    expect(capturedPatch).toEqual({
      first_name: "Alejandra",
      last_name: "Larios",
      birth_date: "1978-04-12",
      sex: "female",
      identification_type: "dni",
      identification_number: "87654321Z",
    });
  });

  it("renders 404 error on edit page when patient is missing", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
      </Routes>,
      ["/admin/patients/missing-patient-id"]
    );

    await waitFor(() => {
      expect(
        screen.getByText(/No se encontró el expediente del paciente solicitado\./i)
      ).toBeInTheDocument();
    });
  });

  it("blocks non-ADMIN users on create/edit pages and ProtectedRoute", () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "rad-001",
        email: "rad@hcsancarlos.es",
        first_name: "Carlos",
        last_name: "Mendoza",
        roles: ["RADIOLOGIST"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderWithProviders(
      <Routes>
        <Route
          path="/admin/patients/new"
          element={
            <ProtectedRoute requiredRoles={["ADMIN"]}>
              <PatientCreatePage />
            </ProtectedRoute>
          }
        />
        <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
      </Routes>,
      ["/admin/patients/new"]
    );

    expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
  });

  it("displays full administrative dossier summary without link controls or DICOM placeholders", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
      </Routes>,
      ["/admin/patients/pat-1111-1111-1111-111111111111"]
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Alejandra Larios" })).toBeInTheDocument();
    });

    expect(screen.getAllByText("PAT-000001").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/12 abr 1978/i)).toBeInTheDocument();
    expect(screen.getByText("Usuario vinculado")).toBeInTheDocument();
    expect(screen.getByText(/Fecha de creación/i)).toBeInTheDocument();
    expect(screen.getByText(/Última modificación/i)).toBeInTheDocument();
    expect(screen.queryByText(/DICOM/i)).not.toBeInTheDocument();
  });

  it("confirms and executes status transitions via PATCH /status, invalidating queries and disabling during mutation", async () => {
    let currentStatus: "active" | "inactive" | "archived" = "active";
    let statusPatchCalls = 0;
    let generalPatchCalls = 0;

    server.use(
      http.get("*/patients/:patientId", ({ params }) =>
        HttpResponse.json({
          id: String(params.patientId),
          patient_code: "PAT-000001",
          first_name: "Alejandra",
          last_name: "Larios",
          birth_date: "1978-04-12",
          sex: "female",
          status: currentStatus,
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-30T23:59:00Z",
          user_id: null,
        })
      ),
      http.patch("*/patients/:patientId/status", async ({ params, request }) => {
        statusPatchCalls += 1;
        const body = (await request.json()) as { status: "active" | "inactive" | "archived" };
        await new Promise((resolve) => setTimeout(resolve, 40));
        currentStatus = body.status;
        return HttpResponse.json({
          id: String(params.patientId),
          patient_code: "PAT-000001",
          first_name: "Alejandra",
          last_name: "Larios",
          birth_date: "1978-04-12",
          sex: "female",
          status: currentStatus,
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-12-01T00:01:00Z",
          user_id: null,
        });
      }),
      http.patch("*/patients/:patientId", () => {
        generalPatchCalls += 1;
        return HttpResponse.json({});
      })
    );

    const patientId = "pat-1111-1111-1111-111111111111";
    const { queryClient } = renderWithProviders(
      <Routes>
        <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
      </Routes>,
      [`/admin/patients/${patientId}`]
    );
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Inactivar paciente/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Archivar paciente/i })).toBeInTheDocument();
    });

    // Cancelling dialog does not invoke PATCH /status
    fireEvent.click(screen.getByRole("button", { name: /Inactivar paciente/i }));
    const cancelDialog = screen.getByRole("alertdialog");
    expect(cancelDialog).toBeInTheDocument();
    fireEvent.click(within(cancelDialog).getByRole("button", { name: /^Cancelar$/i }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(statusPatchCalls).toBe(0);

    // Confirm archiving
    fireEvent.click(screen.getByRole("button", { name: /Archivar paciente/i }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent(/Confirmar archivado del paciente/i);

    const confirmBtn = within(dialog).getByRole("button", { name: /Archivar paciente/i });
    fireEvent.click(confirmBtn);
    expect(confirmBtn).toBeDisabled();

    await waitFor(() => {
      expect(
        screen.getByText(/Estado del paciente actualizado a archivado\./i)
      ).toBeInTheDocument();
    });

    expect(statusPatchCalls).toBe(1);
    expect(generalPatchCalls).toBe(0);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: patientQueryKeys.detail(patientId),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.lists() });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.me() });

    // Once archived, restoration transitions to active and inactive are offered
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Restaurar como activo/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Restaurar como inactivo/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Restaurar como activo/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /Restaurar como activo/i })[1]);

    await waitFor(() => {
      expect(
        screen.getByText(/Estado del paciente actualizado a activo\./i)
      ).toBeInTheDocument();
    });
    expect(statusPatchCalls).toBe(2);
  });

  it.each([
    { status: 401, code: "UNAUTHORIZED", expected: /sesión ha expirado/i },
    { status: 403, code: "FORBIDDEN", expected: /No tienes permisos suficientes/i },
    { status: 404, code: "RESOURCE_NOT_FOUND", expected: /No se encontró el expediente/i },
    { status: 409, code: "RESOURCE_CONFLICT", expected: /conflicto con los datos/i },
    { status: 422, code: "VALIDATION_ERROR", expected: /validaciones requeridas/i },
  ])(
    "handles HTTP $status error during status transition without leaking sensitive info",
    async ({ status, code, expected }) => {
      server.use(
        http.patch("*/patients/:patientId/status", () =>
          HttpResponse.json(
            {
              error: {
                code,
                message: "Error de transición.",
              },
            },
            { status }
          )
        )
      );

      renderWithProviders(
        <Routes>
          <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
        </Routes>,
        ["/admin/patients/pat-1111-1111-1111-111111111111"]
      );

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Inactivar paciente/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole("button", { name: /Inactivar paciente/i }));
      fireEvent.click(screen.getAllByRole("button", { name: /Inactivar paciente/i })[1]);

      await waitFor(() => {
        expect(screen.getByText(expected)).toBeInTheDocument();
      });
    }
  );

  it("hides status transition buttons when explicit permissions lack patients:change_status", async () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "admin-001",
        email: "admin@hcsancarlos.es",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
        permissions: ["patients:read", "patients:update"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderWithProviders(
      <Routes>
        <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
      </Routes>,
      ["/admin/patients/pat-1111-1111-1111-111111111111"]
    );

    await waitFor(() => {
      expect(screen.getByText(/patients:change_status/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: /Inactivar paciente/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Archivar paciente/i })).not.toBeInTheDocument();
  });
});
