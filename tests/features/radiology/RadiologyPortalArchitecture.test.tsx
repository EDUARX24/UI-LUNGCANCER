import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useRoutes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { router } from "@/app/router";
import * as AuthContextModule from "@/features/auth/context/AuthContext";
import { RadiologyLayout } from "@/features/radiology/layouts/RadiologyLayout";
import { RadiologySectionShellPage } from "@/features/radiology/pages/RadiologySectionShellPage";
import { server } from "../../mocks/server";

function ConfiguredAppRoutes() {
  return useRoutes(router.routes[0].children ?? []);
}

function renderPortalAt(initialEntry: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ConfiguredAppRoutes />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function mockAuth(roles: string[] | null) {
  vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
    user: roles
      ? {
          id: "usr-rad-001",
          email: "dra.soria@hospital.es",
          first_name: "Marta",
          last_name: "Soria",
          roles,
        }
      : null,
    isLoading: false,
    isAuthenticated: Boolean(roles),
    login: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    refreshToken: vi.fn(),
    refetchUser: vi.fn(),
  });
}

describe("Radiology Portal Visual Architecture (UI-RAD-01)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    server.use(http.get("*/ai-models/default", () => HttpResponse.json({ error: { code: "RESOURCE_NOT_FOUND", message: "Sin configuración" } }, { status: 404 })));
    server.use(http.get("*/studies", () => HttpResponse.json({ data: [], total: 0, page: 1, size: 20 })));
  });

  it("renders sidebar navigation, mobile drawer toggle, and navigates across all RADIOLOGIST base & reserved routes", async () => {
    mockAuth(["RADIOLOGIST"]);
    renderPortalAt("/radiologist");

    await waitFor(
      () => {
        expect(screen.getByRole("heading", { name: /Estación Radiológica/i })).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    const sidebar = screen.getByLabelText(/Navegación clínica/i);
    expect(within(sidebar).getByRole("link", { name: /^Dashboard$/i })).toHaveAttribute(
      "href",
      "/radiologist"
    );
    expect(within(sidebar).getByRole("link", { name: /^Estudios$/i })).toHaveAttribute(
      "href",
      "/radiologist/studies"
    );
    expect(within(sidebar).getByRole("link", { name: /^Evaluaciones$/i })).toHaveAttribute(
      "href",
      "/radiologist/evaluations"
    );
    expect(within(sidebar).getByRole("link", { name: /^Historial$/i })).toHaveAttribute(
      "href",
      "/radiologist/history"
    );
    expect(within(sidebar).getByRole("link", { name: /^Mi perfil$/i })).toHaveAttribute(
      "href",
      "/session"
    );
    expect(within(sidebar).getByRole("link", { name: /Visor DICOM/i })).toHaveAttribute(
      "href",
      "/radiologist/dicom-viewer"
    );
    expect(within(sidebar).getByRole("link", { name: /Validación IA/i })).toHaveAttribute(
      "href",
      "/radiologist/ai-validation"
    );

    // Mobile drawer opens, navigates to Estudios, and auto-closes
    const openMenuBtn = screen.getByRole("button", { name: /Abrir menú de navegación/i });
    expect(sidebar).toHaveClass("-translate-x-full");
    fireEvent.click(openMenuBtn);
    expect(sidebar).toHaveClass("translate-x-0");

    fireEvent.click(within(sidebar).getByRole("link", { name: /^Estudios$/i }));

    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", { name: /Estudios Radiológicos/i })
        ).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
    expect(sidebar).toHaveClass("-translate-x-full");
    expect(await screen.findByText(/No hay estudios asignados/i)).toBeInTheDocument();
    expect(screen.queryByText(/MOCK \/\/ SIN DATOS CLÍNICOS/i)).not.toBeInTheDocument();

    // Navigate via responsive sub-nav strip to Evaluaciones, Historial, Visor DICOM, Validación IA
    const subNav = screen.getByRole("navigation", {
      name: /Secciones del portal radiológico/i,
    });

    fireEvent.click(within(subNav).getByRole("link", { name: /^Evaluaciones$/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Evaluaciones Radiológicas/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(within(subNav).getByRole("link", { name: /^Historial$/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Historial de Evaluaciones/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(within(subNav).getByRole("link", { name: /Visor DICOM/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Visor DICOM \(Reservado\)/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(within(subNav).getByRole("link", { name: /Validación IA/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Validación IA \(Reservado\)/i })
      ).toBeInTheDocument();
    });
    expect(await screen.findByText("No hay modelo predeterminado configurado.")).toBeInTheDocument();
  }, 15000);

  it.each([
    "/radiologist/studies",
    "/radiologist/studies/10000000-0000-0000-0000-000000000001",
    "/radiologist/evaluations",
    "/radiologist/history",
    "/radiologist/dicom-viewer",
    "/radiologist/ai-validation",
  ])("blocks unauthorized roles (%s) via ProtectedRoute -> /forbidden (403)", async (path) => {
    for (const role of ["PATIENT", "ADMIN"]) {
      mockAuth([role]);
      const { unmount } = renderPortalAt(path);

      await waitFor(
        () => {
          expect(screen.getByText(/ERROR 403 \/\/ ACCESO DENEGADO/i)).toBeInTheDocument();
        },
        { timeout: 5000 }
      );
      unmount();
    }
  }, 15000);

  it("redirects unauthenticated visitors on /radiologist/studies to /login", async () => {
    mockAuth(null);
    renderPortalAt("/radiologist/studies");

    await waitFor(
      () => {
        expect(screen.getByRole("button", { name: /iniciar sesión/i })).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
  });

  it("renders 404 NotFoundPage with safe return to /radiologist on unknown radiology subroute", async () => {
    mockAuth(["RADIOLOGIST"]);
    renderPortalAt("/radiologist/ruta-inexistente");

    await waitFor(
      () => {
        expect(screen.getByText(/ERROR 404 \/\/ RUTA NO ENCONTRADA/i)).toBeInTheDocument();
      },
      { timeout: 5000 }
    );

    expect(screen.getByText("/radiologist/ruta-inexistente")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ir a Estación Radiológica/i })).toHaveAttribute(
      "href",
      "/radiologist"
    );
  });

  it("renders defensive RBAC alerts in RadiologyLayout and RadiologySectionShellPage if role is missing", () => {
    mockAuth(["PATIENT"]);

    const { unmount } = render(
      <MemoryRouter>
        <RadiologyLayout />
      </MemoryRouter>
    );
    expect(
      screen.getByText(/Acceso restringido: se requiere el rol clínico RADIOLOGIST/i)
    ).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <RadiologySectionShellPage sectionId="evaluations" />
      </MemoryRouter>
    );
    expect(
      screen.getByText(/Acceso restringido: se requiere el rol clínico RADIOLOGIST/i)
    ).toBeInTheDocument();
  });
});
