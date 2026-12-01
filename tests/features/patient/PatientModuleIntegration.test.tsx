import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { getAccessToken, getCsrfToken, setAuthTokens } from "@/lib/api/client";
import { patientsService } from "@/features/patient/services/patients.service";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";
import { PatientsDirectoryPage } from "@/features/patient/pages/PatientsDirectoryPage";
import { PatientCreatePage } from "@/features/patient/pages/PatientCreatePage";
import { PatientEditPage } from "@/features/patient/pages/PatientEditPage";
import { MyPatientRecordPage } from "@/features/patient/pages/MyPatientRecordPage";
import * as AuthContextModule from "@/features/auth/context/AuthContext";

function renderRouteWithRole(initialPath: string, roles: string[] | null) {
  vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
    user: roles
      ? {
          id: "usr-test-001",
          email: "usuario@ejemplo.org",
          first_name: "Usuario",
          last_name: "Prueba",
          roles,
        }
      : null,
    isAuthenticated: Boolean(roles),
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    refreshToken: vi.fn(),
    refetchUser: vi.fn(),
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<div>Pantalla Login</div>} />
          <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
          <Route
            path="/admin/patients"
            element={
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <PatientsDirectoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/patients/new"
            element={
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <PatientCreatePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/patients/:patientId"
            element={
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <PatientEditPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-record"
            element={
              <ProtectedRoute requiredRoles={["PATIENT"]}>
                <MyPatientRecordPage />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Patient Module Integration, Silent Refresh & RBAC Matrix (UI-07.7)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    setAuthTokens("expired-access-token", "valid-csrf-token");
  });

  it("performs transparent 401 silent refresh with CSRF header and retries GET /patients/me", async () => {
    let refreshCsrfHeader: string | null = null;
    let meAttempts = 0;

    server.use(
      http.post("*/auth/refresh", ({ request }) => {
        refreshCsrfHeader = request.headers.get("X-CSRF-Token");
        return HttpResponse.json({
          access_token: "refreshed-access-token-123",
          token_type: "bearer",
          expires_in: 900,
          csrf_token: "refreshed-csrf-token-456",
        });
      }),
      http.get("*/patients/me", ({ request }) => {
        meAttempts += 1;
        const auth = request.headers.get("Authorization");
        if (auth === "Bearer expired-access-token") {
          return HttpResponse.json(
            { error: { code: "TOKEN_EXPIRED", message: "Token expirado." } },
            { status: 401 }
          );
        }
        if (auth === "Bearer refreshed-access-token-123") {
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
        }
        return HttpResponse.json({}, { status: 401 });
      })
    );

    const record = await patientsService.getMyPatient();

    expect(meAttempts).toBe(2);
    expect(refreshCsrfHeader).toBe("valid-csrf-token");
    expect(getAccessToken()).toBe("refreshed-access-token-123");
    expect(getCsrfToken()).toBe("refreshed-csrf-token-456");
    expect(record.patient_code).toBe("PAT-000001");
  });

  it("clears tokens and renders session expired alert on /my-record when silent refresh fails", async () => {
    server.use(
      http.get("*/patients/me", () =>
        HttpResponse.json(
          { error: { code: "TOKEN_EXPIRED", message: "Token expirado." } },
          { status: 401 }
        )
      ),
      http.post("*/auth/refresh", () =>
        HttpResponse.json(
          { error: { code: "SESSION_REVOKED", message: "Sesión expirada." } },
          { status: 401 }
        )
      )
    );

    renderRouteWithRole("/my-record", ["PATIENT"]);

    await waitFor(() => {
      expect(screen.getByText(/Tu sesión ha expirado/i)).toBeInTheDocument();
    });

    expect(getAccessToken()).toBeNull();
    expect(getCsrfToken()).toBeNull();
  });

  it.each([
    { path: "/admin/patients", roles: null, expected: "Pantalla Login" },
    { path: "/my-record", roles: null, expected: "Pantalla Login" },
    { path: "/admin/patients", roles: ["PATIENT"], expected: "Acceso Denegado 403" },
    { path: "/admin/patients/new", roles: ["PATIENT"], expected: "Acceso Denegado 403" },
    {
      path: "/admin/patients/pat-1111-1111-1111-111111111111",
      roles: ["PATIENT"],
      expected: "Acceso Denegado 403",
    },
    { path: "/admin/patients", roles: ["RADIOLOGIST"], expected: "Acceso Denegado 403" },
    { path: "/admin/patients/new", roles: ["RADIOLOGIST"], expected: "Acceso Denegado 403" },
    {
      path: "/admin/patients/pat-1111-1111-1111-111111111111",
      roles: ["RADIOLOGIST"],
      expected: "Acceso Denegado 403",
    },
    { path: "/my-record", roles: ["ADMIN"], expected: "Acceso Denegado 403" },
    { path: "/my-record", roles: ["RADIOLOGIST"], expected: "Acceso Denegado 403" },
  ])("enforces route protection for $path with roles $roles", ({ path, roles, expected }) => {
    renderRouteWithRole(path, roles);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});
