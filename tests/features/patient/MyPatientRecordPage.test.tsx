import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { setAuthTokens } from "@/lib/api/client";
import { MyPatientRecordPage } from "@/features/patient/pages/MyPatientRecordPage";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";

const mockUseAuth = vi.fn();

vi.mock("@/features/auth/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

function renderMyRecord(initialEntries: string[] = ["/my-record"]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route
            path="/my-record"
            element={
              <ProtectedRoute requiredRoles={["PATIENT"]}>
                <MyPatientRecordPage />
              </ProtectedRoute>
            }
          />
          <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("MyPatientRecordPage Component (UI-07.6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
    mockUseAuth.mockReturnValue({
      user: {
        id: "22222222-2222-2222-2222-222222222222",
        email: "paciente.demo@ejemplo.org",
        first_name: "Alejandra",
        last_name: "Larios",
        roles: ["PATIENT"],
      },
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it("loads own record exclusively from GET /patients/me without sensitive or edit fields", async () => {
    let meCalls = 0;
    let byIdCalls = 0;

    server.use(
      http.get("*/patients/me", () => {
        meCalls += 1;
        return HttpResponse.json({
          id: "pat-1111-1111-1111-111111111111",
          patient_code: "PAT-000001",
          first_name: "Alejandra",
          last_name: "Larios",
          birth_date: "1978-04-12",
          sex: "female",
          status: "active",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-20T12:00:00Z",
          user_id: "22222222-2222-2222-2222-222222222222",
        });
      }),
      http.get("*/patients/:patientId", () => {
        byIdCalls += 1;
        return HttpResponse.json({});
      })
    );

    renderMyRecord();

    expect(screen.getByText(/Cargando tu expediente administrativo/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Alejandra Larios" })).toBeInTheDocument();
    });

    expect(meCalls).toBe(1);
    expect(byIdCalls).toBe(0);
    expect(screen.getAllByText("PAT-000001").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/12 abr 1978/i)).toBeInTheDocument();
    expect(screen.getByText("Femenino")).toBeInTheDocument();
    expect(screen.getAllByText("Activo").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/paciente\.demo@ejemplo\.org/i)).toBeInTheDocument();
    expect(screen.getByText(/Fecha de registro/i)).toBeInTheDocument();
    expect(screen.getByText(/Última actualización/i)).toBeInTheDocument();

    // Quick navigation between /my-record, /my-studies, and /session
    expect(screen.getByRole("link", { name: /Mis Estudios/i })).toHaveAttribute(
      "href",
      "/my-studies"
    );
    expect(screen.getByRole("link", { name: /Mi Perfil y Seguridad/i })).toHaveAttribute(
      "href",
      "/session"
    );

    // Must not allow edits or show sensitive/internal fields
    expect(screen.queryByRole("button", { name: /Guardar/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/identification_number/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/identification_type/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/research_code/i)).not.toBeInTheDocument();
  });

  it("renders unlinked state on 404 from /patients/me and allows retrying", async () => {
    let shouldReturn404 = true;
    server.use(
      http.get("*/patients/me", () => {
        if (shouldReturn404) {
          return HttpResponse.json(
            {
              error: {
                code: "RESOURCE_NOT_FOUND",
                message: "El recurso solicitado no existe.",
              },
            },
            { status: 404 }
          );
        }
        return HttpResponse.json({
          id: "pat-1111-1111-1111-111111111111",
          patient_code: "PAT-000001",
          first_name: "Alejandra",
          last_name: "Larios",
          birth_date: "1978-04-12",
          sex: "female",
          status: "active",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-20T12:00:00Z",
          user_id: "22222222-2222-2222-2222-222222222222",
        });
      })
    );

    renderMyRecord();

    await waitFor(() => {
      expect(
        screen.getByText(/Expediente aún no vinculado o no disponible/i)
      ).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: /Mi Perfil y Seguridad/i })).toHaveAttribute(
      "href",
      "/session"
    );

    shouldReturn404 = false;
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Alejandra Larios" })).toBeInTheDocument();
    });
  });

  it.each([
    { status: 401, code: "UNAUTHORIZED", expected: /sesión ha expirado/i },
    { status: 403, code: "FORBIDDEN", expected: /No tienes permisos suficientes/i },
    { status: 500, code: "INTERNAL_ERROR", expected: /error interno en el servidor/i },
  ])("handles HTTP $status error on /patients/me with retry option", async ({ status, code, expected }) => {
    server.use(
      http.get("*/patients/me", () =>
        HttpResponse.json(
          {
            error: {
              code,
              message: "Error simulado.",
            },
          },
          { status }
        )
      )
    );

    renderMyRecord();

    await waitFor(() => {
      expect(screen.getByText(expected)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Reintentar/i })).toBeInTheDocument();
  });

  it.each(["ADMIN", "RADIOLOGIST"])(
    "blocks %s users from accessing /my-record route without PATIENT role",
    (role) => {
      const meSpy = vi.fn();
      server.use(
        http.get("*/patients/me", () => {
          meSpy();
          return HttpResponse.json({});
        })
      );

      mockUseAuth.mockReturnValue({
        user: {
          id: "staff-001",
          email: "staff@hcsancarlos.es",
          first_name: "Personal",
          last_name: "Clínico",
          roles: [role],
        },
        isAuthenticated: true,
        isLoading: false,
      });

      renderMyRecord();
      expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
      expect(meSpy).not.toHaveBeenCalled();
    }
  );
});
