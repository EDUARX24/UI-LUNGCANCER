import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { AdminDashboardPage } from "@/features/admin/pages/AdminDashboardPage";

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

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("AdminDashboardPage Component (UI-09.4 Real Data)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it("renders real server-side totals for users, patients, RBAC, audit, and health/ready without simulated CT metrics", async () => {
    const patientStatusQueries: Array<string | null> = [];

    server.use(
      http.get("*/patients", ({ request }) => {
        const url = new URL(request.url);
        const status = url.searchParams.get("status");
        patientStatusQueries.push(status);

        const totalsByStatus: Record<string, number> = {
          "": 25,
          active: 18,
          inactive: 4,
          archived: 3,
        };
        const total = totalsByStatus[status ?? ""] ?? 0;

        return HttpResponse.json({
          data: [],
          total,
          page: 1,
          size: 1,
        });
      })
    );

    renderDashboard();

    expect(
      screen.getByRole("heading", { name: /Panel de Control de Administración/i })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API HEALTHY · BD READY/i)).toBeInTheDocument();
      // Patients server totals (never inferred from partial page)
      const patientsCard = screen.getByText(/Pacientes Registrados/i).closest("div")!
        .parentElement!.parentElement!;
      expect(within(patientsCard).getByText("25")).toBeInTheDocument();
      expect(within(patientsCard).getByText("18")).toBeInTheDocument();
      expect(within(patientsCard).getByText("4")).toBeInTheDocument();
      expect(within(patientsCard).getByText("3")).toBeInTheDocument();
      // Users & RBAC & Audit totals from MSW defaults
      expect(screen.getByText("ROLE_ASSIGNED")).toBeInTheDocument();
      expect(screen.getByText("account.login")).toBeInTheDocument();
    });

    expect(patientStatusQueries).toEqual(expect.arrayContaining([null, "active", "inactive", "archived"]));

    // Simulated elements must NOT exist
    expect(screen.queryByText(/Estudios TC Procesados Hoy/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Reiniciar Inferencia/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/TC-2024-8901/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/PACS Central Hospitalario/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/C-ECHO Diagnostic Sweep/i)).not.toBeInTheDocument();

    // Honest pending notice and navigation links
    expect(screen.getByText(/Módulos de Imagenología TC e Inferencia IA/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Segmentación de nódulos pulmonares mediante IA/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/U-Net/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        /no implica disponibilidad de nodos PACS, DICOM, GPU ni módulos de inferencia IA/i
      )
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Abrir directorio de usuarios/i })).toHaveAttribute(
      "href",
      "/admin/users"
    );
    expect(screen.getByRole("link", { name: /Abrir directorio de pacientes/i })).toHaveAttribute(
      "href",
      "/admin/patients"
    );
    expect(screen.getByRole("link", { name: /Consultar catálogo RBAC/i })).toHaveAttribute(
      "href",
      "/admin/roles"
    );
    expect(screen.getByRole("link", { name: /Ver Log Completo de Auditoría/i })).toHaveAttribute(
      "href",
      "/admin/audit"
    );
  });

  it("paginates real audit events in AuditStreamCard and opens InviteClinicianDialog", async () => {
    const requestedAuditPages: number[] = [];

    server.use(
      http.get("*/audit/events", ({ request }) => {
        const url = new URL(request.url);
        const page = Number(url.searchParams.get("page") || "1");
        requestedAuditPages.push(page);

        const pageEvents =
          page === 1
            ? [
                {
                  id: "evt-1",
                  actor_user_id: "adm-1",
                  target_user_id: "11111111-1111-1111-1111-111111111111",
                  event_type: "USER_STATUS_UPDATED",
                  outcome: "success",
                  ip_address: "10.0.0.1",
                  user_agent: "Chrome",
                  request_id: "req-1",
                  occurred_at: "2026-12-01T10:00:00Z",
                },
              ]
            : [
                {
                  id: "evt-6",
                  actor_user_id: null,
                  target_user_id: null,
                  event_type: "PASSWORD_RESET_REQUESTED",
                  outcome: "blocked",
                  ip_address: "10.0.0.9",
                  user_agent: "Firefox",
                  request_id: "req-6",
                  occurred_at: "2026-12-01T09:00:00Z",
                },
              ];

        return HttpResponse.json({
          data: pageEvents,
          total: 7,
          page,
          size: 5,
        });
      })
    );

    renderDashboard();

    const auditSection = screen.getByRole("region", { name: /^Eventos recientes de auditoría$/i });

    await waitFor(() => {
      expect(within(auditSection).getByText("USER_STATUS_UPDATED")).toBeInTheDocument();
      expect(within(auditSection).getByText(/Pág\. 1\/2 · 7 eventos/i)).toBeInTheDocument();
    });

    fireEvent.click(within(auditSection).getByRole("button", { name: /Siguientes eventos/i }));

    await waitFor(() => {
      expect(within(auditSection).getByText("PASSWORD_RESET_REQUESTED")).toBeInTheDocument();
      expect(within(auditSection).getByText(/Pág\. 2\/2 · 7 eventos/i)).toBeInTheDocument();
    });

    expect(requestedAuditPages).toEqual([1, 2]);

    fireEvent.click(screen.getByRole("button", { name: /\+ Invitar Facultativo/i }));
    expect(
      screen.getByRole("heading", { name: /Invitar Facultativo al Nodo Clínico/i })
    ).toBeInTheDocument();
  });

  it("handles independent error and retry states for /ready and /audit/events without breaking other KPIs", async () => {
    let readyAttempts = 0;

    server.use(
      http.get("*/ready", () => {
        readyAttempts += 1;
        if (readyAttempts === 1) {
          return HttpResponse.json({ message: "Database unavailable" }, { status: 503 });
        }
        return HttpResponse.json({ status: "ready", service: "lungseg-api" });
      }),
      http.get("*/audit/events", () => {
        return HttpResponse.json(
          { error: { code: "INTERNAL_ERROR", message: "Fallo temporal de auditoría." } },
          { status: 500 }
        );
      })
    );

    renderDashboard();

    const infraSection = screen.getByLabelText(/Estado de API y dependencias/i);

    await waitFor(() => {
      expect(within(infraSection).getByText("HEALTHY")).toBeInTheDocument();
      expect(within(infraSection).getByText("NO DISPONIBLE")).toBeInTheDocument();
      expect(screen.getAllByText(/Fallo temporal de auditoría\./i).length).toBeGreaterThanOrEqual(1);
      // Other KPIs still load cleanly
      expect(screen.getByRole("link", { name: /Abrir directorio de usuarios/i })).toBeInTheDocument();
    });

    fireEvent.click(within(infraSection).getByRole("button", { name: /Reintentar/i }));

    await waitFor(() => {
      expect(within(infraSection).getByText("READY")).toBeInTheDocument();
    });
  });

  it("blocks unauthorized users from rendering dashboard or firing admin API requests", () => {
    let adminRequests = 0;
    server.use(
      http.get("*/users", () => {
        adminRequests += 1;
        return HttpResponse.json({ data: [], total: 0, page: 1, size: 1 });
      }),
      http.get("*/patients", () => {
        adminRequests += 1;
        return HttpResponse.json({ data: [], total: 0, page: 1, size: 1 });
      }),
      http.get("*/audit/events", () => {
        adminRequests += 1;
        return HttpResponse.json({ data: [], total: 0, page: 1, size: 5 });
      })
    );

    mockUseAuth.mockReturnValue({
      user: {
        id: "rad-001",
        email: "rad@hcsancarlos.es",
        first_name: "Marta",
        last_name: "Soria",
        roles: ["RADIOLOGIST"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderDashboard();

    expect(screen.getByText(/Acceso restringido: se requiere el rol administrativo/i)).toBeInTheDocument();
    expect(adminRequests).toBe(0);
  });

  it("skips queries for specific missing permissions when /auth/me provides granular permissions", async () => {
    let patientRequests = 0;
    let auditRequests = 0;

    server.use(
      http.get("*/patients", () => {
        patientRequests += 1;
        return HttpResponse.json({ data: [], total: 0, page: 1, size: 1 });
      }),
      http.get("*/audit/events", () => {
        auditRequests += 1;
        return HttpResponse.json({ data: [], total: 0, page: 1, size: 5 });
      })
    );

    mockUseAuth.mockReturnValue({
      user: {
        id: "admin-limited",
        email: "limited@hcsancarlos.es",
        first_name: "Admin",
        last_name: "Limitado",
        roles: ["ADMIN"],
        permissions: ["users:read"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText(/Sin permiso patients:read/i)).toBeInTheDocument();
      expect(screen.getByText(/Sin permiso audit:read/i)).toBeInTheDocument();
    });

    expect(patientRequests).toBe(0);
    expect(auditRequests).toBe(0);
  });
});
