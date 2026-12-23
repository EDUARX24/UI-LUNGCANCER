import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";
import { PublicOnlyRoute } from "@/features/auth/components/PublicOnlyRoute";
import { RootRedirect } from "@/app/router/RootRedirect";
import { RadiologistWelcomePage } from "@/features/radiology/pages/RadiologistWelcomePage";
import * as AuthContextModule from "@/features/auth/context/AuthContext";

function mockAuth(roles: string[] | null, isLoading = false) {
  vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
    user: roles
      ? {
          id: "usr-1",
          email: "usuario@hospital.org",
          first_name: "Ana",
          last_name: "Valero",
          roles,
        }
      : null,
    isLoading,
    isAuthenticated: Boolean(roles),
    login: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    refreshToken: vi.fn(),
    refetchUser: vi.fn(),
  });
}

describe("Route Guards, RootRedirect, PublicOnlyRoute & RadiologistWelcomePage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("redirects unauthenticated users to /login when accessing ProtectedRoute", () => {
    mockAuth(null);

    render(
      <MemoryRouter initialEntries={["/session"]}>
        <Routes>
          <Route
            path="/session"
            element={
              <ProtectedRoute>
                <div>Contenido Privado</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<div>Pantalla Login</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Pantalla Login")).toBeInTheDocument();
    expect(screen.queryByText("Contenido Privado")).not.toBeInTheDocument();
  });

  it("renders private content when authenticated in ProtectedRoute", () => {
    mockAuth(["RADIOLOGIST"]);

    render(
      <MemoryRouter initialEntries={["/session"]}>
        <Routes>
          <Route
            path="/session"
            element={
              <ProtectedRoute>
                <div>Contenido Privado</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Contenido Privado")).toBeInTheDocument();
  });

  it("blocks RADIOLOGIST from /admin and ADMIN-only routes via ProtectedRoute", () => {
    mockAuth(["RADIOLOGIST"]);

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            path="/admin"
            element={
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <div>Panel Admin</div>
              </ProtectedRoute>
            }
          />
          <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
    expect(screen.queryByText("Panel Admin")).not.toBeInTheDocument();
  });

  it("blocks pure ADMIN from /radiologist unless RADIOLOGIST role is present", () => {
    mockAuth(["ADMIN"]);

    render(
      <MemoryRouter initialEntries={["/radiologist"]}>
        <Routes>
          <Route
            path="/radiologist"
            element={
              <ProtectedRoute requiredRoles={["RADIOLOGIST"]}>
                <div>Estación Radiológica</div>
              </ProtectedRoute>
            }
          />
          <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
  });

  it("blocks ADMIN and RADIOLOGIST from /my-studies while allowing PATIENT via ProtectedRoute", () => {
    for (const role of ["ADMIN", "RADIOLOGIST"]) {
      mockAuth([role]);
      const { unmount } = render(
        <MemoryRouter initialEntries={["/my-studies"]}>
          <Routes>
            <Route
              path="/my-studies"
              element={
                <ProtectedRoute requiredRoles={["PATIENT"]}>
                  <div>Estudios del Paciente</div>
                </ProtectedRoute>
              }
            />
            <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
      expect(screen.queryByText("Estudios del Paciente")).not.toBeInTheDocument();
      unmount();
    }

    mockAuth(["PATIENT"]);
    render(
      <MemoryRouter initialEntries={["/my-studies"]}>
        <Routes>
          <Route
            path="/my-studies"
            element={
              <ProtectedRoute requiredRoles={["PATIENT"]}>
                <div>Estudios del Paciente</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Estudios del Paciente")).toBeInTheDocument();
  });

  it("redirects authenticated users from PublicOnlyRoute to their role-specific home", () => {
    mockAuth(["RADIOLOGIST"]);

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <div>Formulario Login</div>
              </PublicOnlyRoute>
            }
          />
          <Route path="/radiologist" element={<div>Estación Radiológica</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Estación Radiológica")).toBeInTheDocument();
    expect(screen.queryByText("Formulario Login")).not.toBeInTheDocument();
  });

  it("routes RootRedirect accurately for unauthenticated, ADMIN, RADIOLOGIST, PATIENT, and multi-role users", () => {
    const scenarios: Array<{ roles: string[] | null; expectedText: string }> = [
      { roles: null, expectedText: "Login Dest" },
      { roles: ["ADMIN"], expectedText: "Admin Dest" },
      { roles: ["RADIOLOGIST"], expectedText: "Radiologist Dest" },
      { roles: ["PATIENT"], expectedText: "Patient Dest" },
      { roles: ["ADMIN", "RADIOLOGIST"], expectedText: "Admin Dest" },
      { roles: ["RADIOLOGIST", "PATIENT"], expectedText: "Radiologist Dest" },
    ];

    for (const scenario of scenarios) {
      mockAuth(scenario.roles);
      const { unmount } = render(
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<div>Login Dest</div>} />
            <Route path="/admin" element={<div>Admin Dest</div>} />
            <Route path="/radiologist" element={<div>Radiologist Dest</div>} />
            <Route path="/my-record" element={<div>Patient Dest</div>} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText(scenario.expectedText)).toBeInTheDocument();
      unmount();
    }
  });

  it("renders RadiologistWelcomePage without simulated KPIs and shows real health/ready status", async () => {
    mockAuth(["RADIOLOGIST"]);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <RadiologistWelcomePage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByRole("heading", { name: /Estación Radiológica/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Herramientas clínicas" })).toBeInTheDocument();
    expect(screen.getByText("CONSULTA DISPONIBLE")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Mi Sesión y Seguridad/i })).toHaveAttribute("href", "/session");

    await waitFor(() => {
      expect(screen.getByText("HEALTHY")).toBeInTheDocument();
      expect(screen.getByText("READY")).toBeInTheDocument();
    });
  });
});
