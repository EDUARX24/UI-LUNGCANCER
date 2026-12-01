import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PatientStudiesPage } from "@/features/patient/pages/PatientStudiesPage";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";

const mockUseAuth = vi.fn();

vi.mock("@/features/auth/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

describe("PatientStudiesPage Component (UI-09.6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: {
        id: "u-2",
        email: "alejandra@paciente.es",
        first_name: "Alejandra",
        last_name: "Larios",
        roles: ["PATIENT"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it("indicates studies are not yet available, removes simulated downloads, hides JWT jargon, and links to /my-record and /session", () => {
    render(
      <MemoryRouter>
        <PatientStudiesPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /Mis Estudios TC e Informes Clínicos/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Alejandra Larios/i)).toBeInTheDocument();
    expect(screen.getByText(/MÓDULO EN PREPARACIÓN/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Los estudios e informes clínicos todavía no están disponibles/i)
    ).toBeInTheDocument();

    // Must not show fake studies, fake PDF downloads, or technical JWT wording
    expect(screen.queryByText("TC-2024-8898")).not.toBeInTheDocument();
    expect(screen.queryByText("TC-2024-7102")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Descargar Informe/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/JWT|CSRF|HMAC|PostgreSQL|Vite Proxy/i)).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Consultar mi expediente/i })).toHaveAttribute(
      "href",
      "/my-record"
    );
    expect(screen.getByRole("link", { name: /Mi Perfil y Seguridad/i })).toHaveAttribute(
      "href",
      "/session"
    );
  });

  it.each(["ADMIN", "RADIOLOGIST"])(
    "restricts /my-studies route exclusively to PATIENT, blocking %s via ProtectedRoute",
    (role) => {
      mockUseAuth.mockReturnValue({
        user: {
          id: "staff-001",
          email: "staff@hospital.org",
          first_name: "Personal",
          last_name: "Clínico",
          roles: [role],
        },
        logout: vi.fn(),
        isAuthenticated: true,
        isLoading: false,
      });

      render(
        <MemoryRouter initialEntries={["/my-studies"]}>
          <Routes>
            <Route
              path="/my-studies"
              element={
                <ProtectedRoute requiredRoles={["PATIENT"]}>
                  <PatientStudiesPage />
                </ProtectedRoute>
              }
            />
            <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: /Mis Estudios TC e Informes Clínicos/i })
      ).not.toBeInTheDocument();
    }
  );

  it("shows internal defensive role restriction alert when rendered directly without PATIENT role", () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "rad-001",
        email: "radiologo@hospital.org",
        first_name: "Marta",
        last_name: "Soria",
        roles: ["RADIOLOGIST"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter>
        <PatientStudiesPage />
      </MemoryRouter>
    );

    expect(
      screen.getByText(/Acceso restringido: esta sección es exclusiva para usuarios autenticados con el rol/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver detalles de acceso/i })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Mis Estudios TC e Informes Clínicos/i })
    ).not.toBeInTheDocument();
  });
});
