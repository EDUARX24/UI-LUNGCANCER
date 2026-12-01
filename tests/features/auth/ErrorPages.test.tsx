import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ForbiddenPage } from "@/features/auth/pages/ForbiddenPage";
import { NotFoundPage } from "@/features/auth/pages/NotFoundPage";
import * as AuthContextModule from "@/features/auth/context/AuthContext";

function mockAuthState(overrides: {
  user?: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    roles: string[];
  } | null;
  isAuthenticated?: boolean;
  isLoading?: boolean;
}) {
  vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
    user: overrides.user ?? null,
    isLoading: overrides.isLoading ?? false,
    isAuthenticated: overrides.isAuthenticated ?? Boolean(overrides.user),
    login: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    refreshToken: vi.fn(),
    refetchUser: vi.fn(),
  });
}

describe("ForbiddenPage and NotFoundPage (UI-09.2)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders 403 explanation and safe /login link when unauthenticated without auto-redirect", () => {
    mockAuthState({ user: null, isAuthenticated: false });

    render(
      <MemoryRouter initialEntries={["/forbidden"]}>
        <Routes>
          <Route path="/forbidden" element={<ForbiddenPage />} />
          <Route path="/login" element={<div>Pantalla Login</div>} />
          <Route path="/admin" element={<div>Admin Panel</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/ERROR 403 \/\/ ACCESO DENEGADO/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Permisos Clínicos Insuficientes/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ir a Iniciar Sesión/i })).toHaveAttribute("href", "/login");
    expect(screen.queryByText("Pantalla Login")).not.toBeInTheDocument();
    expect(screen.queryByText("Admin Panel")).not.toBeInTheDocument();
  });

  it("directs PATIENT on 403 to /my-record and /session, never to /admin", () => {
    mockAuthState({
      user: {
        id: "pat-1",
        email: "paciente@hospital.org",
        first_name: "Elena",
        last_name: "Ruiz",
        roles: ["PATIENT"],
      },
      isAuthenticated: true,
    });

    render(
      <MemoryRouter initialEntries={["/forbidden"]}>
        <Routes>
          <Route path="/forbidden" element={<ForbiddenPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("PATIENT")).toBeInTheDocument();
    const primaryLink = screen.getByRole("link", { name: /Ir a Mi Expediente/i });
    expect(primaryLink).toHaveAttribute("href", "/my-record");
    expect(screen.getByRole("link", { name: /Mi Sesión/i })).toHaveAttribute("href", "/session");
    expect(screen.queryByRole("link", { name: /Admin/i })).not.toBeInTheDocument();
  });

  it("directs ADMIN on 403 to /admin and /session", () => {
    mockAuthState({
      user: {
        id: "adm-1",
        email: "admin@hospital.org",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
      },
      isAuthenticated: true,
    });

    render(
      <MemoryRouter initialEntries={["/forbidden"]}>
        <Routes>
          <Route path="/forbidden" element={<ForbiddenPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /Ir al Panel Administrativo/i })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("link", { name: /Mi Sesión/i })).toHaveAttribute("href", "/session");
  });

  it("directs RADIOLOGIST on 403 and 404 to /radiologist and /session, never to /admin", () => {
    mockAuthState({
      user: {
        id: "rad-1",
        email: "radiologo@hospital.org",
        first_name: "Marta",
        last_name: "Soria",
        roles: ["RADIOLOGIST"],
      },
      isAuthenticated: true,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/forbidden"]}>
        <Routes>
          <Route path="/forbidden" element={<ForbiddenPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /Ir a Estación Radiológica/i })).toHaveAttribute(
      "href",
      "/radiologist"
    );
    expect(screen.getByRole("link", { name: /Mi Sesión/i })).toHaveAttribute("href", "/session");
    expect(screen.queryByRole("link", { name: /Admin/i })).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={["/no-existe"]}>
        <Routes>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /Ir a Estación Radiológica/i })).toHaveAttribute(
      "href",
      "/radiologist"
    );
  });

  it("renders 404 NotFoundPage on catch-all route with attempted path and safe role link", () => {
    mockAuthState({
      user: {
        id: "pat-1",
        email: "paciente@hospital.org",
        first_name: "Elena",
        last_name: "Ruiz",
        roles: ["PATIENT"],
      },
      isAuthenticated: true,
    });

    render(
      <MemoryRouter initialEntries={["/ruta-inexistente-clinica"]}>
        <Routes>
          <Route path="/my-record" element={<div>Mi Expediente</div>} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/ERROR 404 \/\/ RUTA NO ENCONTRADA/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Página No Disponible/i })).toBeInTheDocument();
    expect(screen.getByText("/ruta-inexistente-clinica")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ir a Mi Expediente/i })).toHaveAttribute("href", "/my-record");
    expect(screen.queryByText("Mi Expediente")).not.toBeInTheDocument();
  });

  it("directs unauthenticated visitor on 404 to /login without auto-redirecting", () => {
    mockAuthState({ user: null, isAuthenticated: false });

    render(
      <MemoryRouter initialEntries={["/desconocida"]}>
        <Routes>
          <Route path="/login" element={<div>Pantalla Login</div>} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /Ir a Iniciar Sesión/i })).toHaveAttribute("href", "/login");
    expect(screen.queryByText("Pantalla Login")).not.toBeInTheDocument();
  });
});
