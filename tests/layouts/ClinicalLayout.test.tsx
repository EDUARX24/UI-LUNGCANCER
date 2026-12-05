import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../mocks/server";
import { ClinicalLayout } from "@/app/layouts/ClinicalLayout";
import { setAuthTokens } from "@/lib/api/client";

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

function renderLayout(initialPath: string, routePath: string, element: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<ClinicalLayout />}>
            <Route path={routePath} element={element} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("ClinicalLayout Component (UI-09.3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders admin navigation, real API/DB status, and hides simulated telemetry/dead controls for ADMIN", async () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "u-1",
        email: "dr.valero@hospital.es",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });

    renderLayout("/admin", "/admin", <div>Contenido Admin</div>);

    expect(screen.getAllByText(/PulmoScan/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Consola Administrativa/i).length).toBeGreaterThanOrEqual(1);

    // Real admin navigation
    expect(screen.getByRole("link", { name: /Panel Administrativo/i })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("link", { name: /Usuarios & Roles Clínicos/i })).toHaveAttribute("href", "/admin/users");
    expect(screen.getByRole("link", { name: /Directorio de Pacientes/i })).toHaveAttribute("href", "/admin/patients");
    expect(screen.getByRole("link", { name: /Catálogo RBAC/i })).toHaveAttribute("href", "/admin/roles");
    expect(screen.getByRole("link", { name: /Auditoría & Seguridad/i })).toHaveAttribute("href", "/admin/audit");
    expect(screen.getByRole("link", { name: /Sesión y Seguridad/i })).toHaveAttribute("href", "/session");

    // Must not expose other role portals
    expect(screen.queryByRole("link", { name: /Estación Radiológica/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Dashboard$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Estudios$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Evaluaciones$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Historial$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Visor DICOM/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Validación IA/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Mi expediente/i })).not.toBeInTheDocument();

    // Removed fake/dead controls
    expect(screen.queryByText(/Gestión de Estudios TC/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Segmentación IA & Modelos/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nodos PACS \/ DICOM/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Telemetría Nodo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/A100 ON/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/CPU EPYC/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/VRAM GPU/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/PACS ONLINE/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver notificaciones clínicas/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Buscar$/i })).not.toBeInTheDocument();

    // Real API & DB status from /health and /ready
    await waitFor(() => {
      expect(screen.getByText(/API: HEALTHY · BD: READY/i)).toBeInTheDocument();
    });

    // User profile link to /session
    expect(screen.getByRole("link", { name: /Ir a perfil y sesión/i })).toHaveAttribute("href", "/session");
    expect(screen.getByText("Antonio Valero")).toBeInTheDocument();
    expect(screen.getByText("ADMIN")).toBeInTheDocument();
    expect(screen.getByText("Contenido Admin")).toBeInTheDocument();

    const skipLink = screen.getByRole("link", { name: /Saltar al contenido/i });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  });

  it("renders dedicated radiology navigation without admin or patient items for RADIOLOGIST", async () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "u-rad",
        email: "dra.soria@hospital.es",
        first_name: "Marta",
        last_name: "Soria",
        roles: ["RADIOLOGIST"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });

    renderLayout("/radiologist", "/radiologist", <div>Estación Lista</div>);

    expect(screen.getAllByText(/Estación Radiológica/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toHaveAttribute("href", "/radiologist");
    expect(screen.getByRole("link", { name: /^Estudios$/i })).toHaveAttribute("href", "/radiologist/studies");
    expect(screen.getByRole("link", { name: /^Evaluaciones$/i })).toHaveAttribute("href", "/radiologist/evaluations");
    expect(screen.getByRole("link", { name: /^Historial$/i })).toHaveAttribute("href", "/radiologist/history");
    expect(screen.getByRole("link", { name: /^Mi perfil$/i })).toHaveAttribute("href", "/session");
    expect(screen.getByRole("link", { name: /Visor DICOM/i })).toHaveAttribute("href", "/radiologist/dicom-viewer");
    expect(screen.getByRole("link", { name: /Validación IA/i })).toHaveAttribute("href", "/radiologist/ai-validation");
    expect(screen.getByRole("link", { name: /Sesión y Seguridad/i })).toHaveAttribute("href", "/session");

    // Admin and patient routes must not appear
    expect(screen.queryByRole("link", { name: /Panel Administrativo/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Usuarios & Roles Clínicos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Directorio de Pacientes/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Mi expediente/i })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API: HEALTHY · BD: READY/i)).toBeInTheDocument();
    });
  });

  it("renders patient portal navigation and hides admin/radiology/backend telemetry for PATIENT", async () => {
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

    renderLayout("/my-record", "/my-record", <div>Mi Expediente</div>);

    expect(screen.getAllByText(/Portal del Paciente/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("link", { name: /Mi expediente/i })).toHaveAttribute("href", "/my-record");
    expect(screen.getByRole("link", { name: /Mis Estudios e Informes/i })).toHaveAttribute("href", "/my-studies");
    expect(screen.getByRole("link", { name: /Mi Perfil & Seguridad/i })).toHaveAttribute("href", "/session");

    expect(screen.queryByRole("link", { name: /Panel Administrativo/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Estación Radiológica/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Estado Backend/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Sesión verificada · API HEALTHY/i)).toBeInTheDocument();
    });
  });

  it("handles multi-role accounts deterministically without granting unheld permissions", () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "u-multi",
        email: "multi@hospital.es",
        first_name: "Lucía",
        last_name: "Pérez",
        roles: ["RADIOLOGIST", "PATIENT"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });

    renderLayout("/radiologist", "/radiologist", <div>Contenido Multirol</div>);

    // Primary priority: RADIOLOGIST > PATIENT
    expect(screen.getByText(/PulmoScan AI · Estación Radiológica/i)).toBeInTheDocument();
    expect(screen.getByText("RADIOLOGIST")).toBeInTheDocument();

    // Sees both held roles, never ADMIN
    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toHaveAttribute("href", "/radiologist");
    expect(screen.getByRole("link", { name: /^Estudios$/i })).toHaveAttribute("href", "/radiologist/studies");
    expect(screen.getByRole("link", { name: /Mi expediente/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Panel Administrativo/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Directorio de Pacientes/i })).not.toBeInTheDocument();
  });

  it("renders error indicators when /health or /ready fail and toggles mobile drawer cleanly", async () => {
    server.use(
      http.get("*/health", () => HttpResponse.json({ message: "Down" }, { status: 503 })),
      http.get("*/ready", () => HttpResponse.json({ message: "Unavailable" }, { status: 503 }))
    );

    mockUseAuth.mockReturnValue({
      user: {
        id: "u-1",
        email: "dr.valero@hospital.es",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });

    renderLayout("/admin", "/admin", <div>Contenido del Panel</div>);

    await waitFor(() => {
      expect(screen.getByText(/CON INCIDENCIA/i)).toBeInTheDocument();
      expect(screen.getByText(/API: No disponible · BD: No disponible/i)).toBeInTheDocument();
    });

    const openMenuBtn = screen.getByRole("button", { name: /Abrir menú de navegación/i });
    const closeMenuBtn = screen.getByRole("button", { name: /Cerrar menú de navegación/i });
    const sidebar = screen.getByLabelText(/Navegación clínica/i);

    expect(openMenuBtn).toHaveAttribute("aria-expanded", "false");
    expect(sidebar).toHaveClass("-translate-x-full");

    fireEvent.click(openMenuBtn);
    expect(openMenuBtn).toHaveAttribute("aria-expanded", "true");
    expect(sidebar).toHaveClass("translate-x-0");

    fireEvent.click(closeMenuBtn);
    expect(sidebar).toHaveClass("-translate-x-full");

    fireEvent.click(openMenuBtn);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(sidebar).toHaveClass("-translate-x-full");
  });

  it("renders signed profile photo in topbar chip and falls back to initials on 404", async () => {
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
    mockUseAuth.mockReturnValue({
      user: {
        id: "u-avatar-1",
        email: "dr.valero@hospital.es",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });

    const { unmount } = renderLayout("/admin", "/admin", <div>Contenido Admin</div>);

    const avatarImg = await screen.findByRole("img", {
      name: /Fotografía de perfil de Antonio Valero/i,
    });
    expect(avatarImg).toHaveAttribute(
      "src",
      expect.stringContaining("https://r2-private.example.com/")
    );

    unmount();

    server.use(
      http.get("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Sin foto." }, { status: 404 })
      )
    );

    mockUseAuth.mockReturnValue({
      user: {
        id: "u-avatar-2",
        email: "paciente@hospital.es",
        first_name: "Marcos",
        last_name: "Figueroa",
        roles: ["PATIENT"],
      },
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
    });

    renderLayout("/my-record", "/my-record", <div>Mi Expediente</div>);

    await waitFor(() => {
      expect(screen.getByText("MF")).toBeInTheDocument();
    });
    expect(screen.queryByRole("img", { name: /Fotografía de perfil/i })).not.toBeInTheDocument();
  });
});
