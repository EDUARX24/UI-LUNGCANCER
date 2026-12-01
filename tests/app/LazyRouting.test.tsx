import React, { lazy } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  MemoryRouter,
  Route,
  Routes,
  useRoutes,
} from "react-router-dom";
import { router } from "@/app/router";
import { RouteSuspense } from "@/components/shared/RouteSuspenseFallback";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";
import * as AuthContextModule from "@/features/auth/context/AuthContext";

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

function ConfiguredAppRoutes() {
  return useRoutes(router.routes[0].children ?? []);
}

function renderConfiguredRoute(initialEntry: string) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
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
          id: "usr-1",
          email: "clinico@hospital.org",
          first_name: "Ana",
          last_name: "Valero",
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

describe("Route-level lazy loading & Suspense regression suite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders accessible Dark-Field Suspense fallback before resolving a lazy route", async () => {
    let resolveChunk!: (mod: { default: React.ComponentType }) => void;
    const DeferredPage = lazy(
      () =>
        new Promise<{ default: React.ComponentType }>((resolve) => {
          resolveChunk = resolve;
        })
    );

    render(
      <RouteSuspense label="Cargando módulo de prueba...">
        <DeferredPage />
      </RouteSuspense>
    );

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Cargando módulo de prueba...")).toBeInTheDocument();

    resolveChunk({
      default: () => <div>Contenido diferido listo</div>,
    });

    await waitFor(() => {
      expect(screen.getByText("Contenido diferido listo")).toBeInTheDocument();
    });
  });

  it("does not invoke restricted lazy loader when ProtectedRoute redirects an unauthorized role", async () => {
    mockAuth(["PATIENT"]);
    const restrictedLoader = vi.fn(() =>
      Promise.resolve({
        default: () => <div>Admin Privado</div>,
      })
    );
    const RestrictedLazyPage = lazy(restrictedLoader);

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            path="/admin"
            element={
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando admin...">
                  <RestrictedLazyPage />
                </RouteSuspense>
              </ProtectedRoute>
            }
          />
          <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
    });
    expect(restrictedLoader).not.toHaveBeenCalled();
    expect(screen.queryByText("Admin Privado")).not.toBeInTheDocument();
  });

  it("resolves RADIOLOGIST lazy portal route inside ClinicalLayout", async () => {
    mockAuth(["RADIOLOGIST"]);
    renderConfiguredRoute("/radiologist");

    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", { name: /estación radiológica/i })
        ).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
  });

  it("resolves PATIENT lazy portal route inside ClinicalLayout", async () => {
    mockAuth(["PATIENT"]);
    renderConfiguredRoute("/my-studies");

    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", { name: /mis estudios tc e informes clínicos/i })
        ).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
  });

  it("resolves nested ADMIN lazy route on direct URL load (/admin/users/:userId)", async () => {
    mockAuth(["ADMIN"]);
    renderConfiguredRoute("/admin/users/11111111-1111-1111-1111-111111111111");

    await waitFor(
      () => {
        expect(screen.getByText(/volver al directorio/i)).toBeInTheDocument();
      },
      { timeout: 5000 }
    );
  });

  it("redirects PATIENT from /admin to lazy ForbiddenPage (403)", async () => {
    mockAuth(["PATIENT"]);
    renderConfiguredRoute("/admin");

    await waitFor(
      () => {
        expect(screen.getByText(/acceso denegado/i)).toBeInTheDocument();
      },
      { timeout: 10000 }
    );
  }, 15000);

  it("resolves unknown paths to lazy NotFoundPage (404)", async () => {
    mockAuth(["PATIENT"]);
    renderConfiguredRoute("/ruta-inexistente");

    await waitFor(
      () => {
        expect(
          screen.getByRole("heading", { name: /página no disponible/i })
        ).toBeInTheDocument();
      },
      { timeout: 10000 }
    );
  }, 15000);

  it("resolves lazy LoginPage on /login for unauthenticated visitors inside AuthLayout", async () => {
    mockAuth(null);
    renderConfiguredRoute("/login");

    await waitFor(
      () => {
        expect(screen.getByRole("button", { name: /iniciar sesión/i })).toBeInTheDocument();
      },
      { timeout: 10000 }
    );
  }, 15000);
});
