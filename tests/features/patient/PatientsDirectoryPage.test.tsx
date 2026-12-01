import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { PatientsDirectoryPage } from "@/features/patient/pages/PatientsDirectoryPage";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";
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

function renderWithProviders(
  ui: React.ReactElement,
  initialEntries: string[] = ["/admin/patients"]
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe("PatientsDirectoryPage Component", () => {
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

  it("loads and renders patients using PatientPublicResponse without sensitive fields", async () => {
    renderWithProviders(<PatientsDirectoryPage />);

    expect(
      screen.getByRole("heading", { name: /Directorio de Pacientes/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Cargando directorio de pacientes/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("PAT-000001")).toBeInTheDocument();
      expect(screen.getByText("Alejandra Larios")).toBeInTheDocument();
      expect(screen.getByText("PAT-000002")).toBeInTheDocument();
      expect(screen.getByText("Roberto Navarro")).toBeInTheDocument();
    });

    expect(screen.getByText(/2 pacientes/i)).toBeInTheDocument();
    // Must never render identification_number or research_code in the directory
    expect(screen.queryByText("12345678A")).not.toBeInTheDocument();
    expect(screen.queryByText(/RES-/i)).not.toBeInTheDocument();
  });

  it("filters by status (active, inactive, archived) and searches via backend query params", async () => {
    const requestedParams: Array<{ status: string | null; search: string | null }> = [];
    server.use(
      http.get("*/patients", ({ request }) => {
        const url = new URL(request.url);
        const status = url.searchParams.get("status");
        const search = url.searchParams.get("search");
        requestedParams.push({ status, search });

        const rows = [
          {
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
          },
          {
            id: "pat-2222-2222-2222-222222222222",
            patient_code: "PAT-000002",
            first_name: "Roberto",
            last_name: "Navarro",
            birth_date: "1964-09-03",
            sex: "male",
            status: "inactive",
            created_at: "2026-11-19T09:30:00Z",
            updated_at: "2026-11-21T14:15:00Z",
            user_id: null,
          },
          {
            id: "pat-3333-3333-3333-333333333333",
            patient_code: "PAT-000003",
            first_name: "Marta",
            last_name: "Gómez",
            birth_date: "1955-02-01",
            sex: "female",
            status: "archived",
            created_at: "2026-11-10T08:00:00Z",
            updated_at: "2026-11-15T11:00:00Z",
            user_id: null,
          },
        ];

        const filtered = rows.filter((p) => {
          const matchesStatus = !status || p.status === status;
          const matchesSearch =
            !search ||
            p.patient_code.toLowerCase().includes(search.toLowerCase()) ||
            `${p.first_name} ${p.last_name}`.toLowerCase().includes(search.toLowerCase());
          return matchesStatus && matchesSearch;
        });

        return HttpResponse.json({
          data: filtered,
          total: filtered.length,
          page: 1,
          size: 20,
        });
      })
    );

    renderWithProviders(<PatientsDirectoryPage />);

    await waitFor(() => {
      expect(screen.getByText("PAT-000001")).toBeInTheDocument();
      expect(screen.getByText("PAT-000003")).toBeInTheDocument();
    });

    const statusSelect = screen.getByLabelText(/Filtrar por estado/i);
    fireEvent.change(statusSelect, { target: { value: "archived" } });

    await waitFor(() => {
      expect(screen.queryByText("PAT-000001")).not.toBeInTheDocument();
      expect(screen.getByText("PAT-000003")).toBeInTheDocument();
    });

    fireEvent.change(statusSelect, { target: { value: "" } });
    const searchInput = screen.getByLabelText(/Buscar pacientes por código o nombre/i);
    fireEvent.change(searchInput, { target: { value: "PAT-000002" } });

    await waitFor(() => {
      expect(screen.getByText("Roberto Navarro")).toBeInTheDocument();
      expect(screen.queryByText("Alejandra Larios")).not.toBeInTheDocument();
    });

    expect(requestedParams).toContainEqual({ status: "archived", search: null });
    expect(requestedParams).toContainEqual({ status: null, search: "PAT-000002" });
  });

  it("performs server-side pagination using PaginatedPatientsResponse", async () => {
    const requestedPages: Array<{ page: string | null; size: string | null }> = [];
    server.use(
      http.get("*/patients", ({ request }) => {
        const url = new URL(request.url);
        const page = url.searchParams.get("page");
        const size = url.searchParams.get("size");
        requestedPages.push({ page, size });
        const pageNum = Number(page || "1");
        const sizeNum = Number(size || "20");

        return HttpResponse.json({
          data: [
            {
              id: `pat-page-${pageNum}`,
              patient_code: pageNum === 1 ? "PAT-000010" : "PAT-000020",
              first_name: pageNum === 1 ? "Elena" : "Carlos",
              last_name: "Pérez",
              birth_date: "1970-01-01",
              sex: "female",
              status: "active",
              created_at: "2026-11-20T10:00:00Z",
              updated_at: "2026-11-20T10:00:00Z",
              user_id: null,
            },
          ],
          total: 25,
          page: pageNum,
          size: sizeNum,
        });
      })
    );

    renderWithProviders(<PatientsDirectoryPage />);

    await waitFor(() => {
      expect(screen.getByText("PAT-000010")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Siguiente/i }));

    await waitFor(() => {
      expect(screen.getByText("PAT-000020")).toBeInTheDocument();
    });

    expect(requestedPages).toContainEqual({ page: "2", size: "20" });
  });

  it("renders empty state and resets filters when clicking Limpiar filtros", async () => {
    renderWithProviders(<PatientsDirectoryPage />);

    await waitFor(() => {
      expect(screen.getByText("PAT-000001")).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText(/Buscar pacientes por código o nombre/i);
    fireEvent.change(searchInput, { target: { value: "NoExistePaciente999" } });

    await waitFor(() => {
      expect(
        screen.getByText(/No se encontraron pacientes con los filtros aplicados/i)
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Limpiar filtros/i }));

    await waitFor(() => {
      expect(screen.getByText("PAT-000001")).toBeInTheDocument();
    });
  });

  it("renders HTTP error state and retries fetching on Reintentar", async () => {
    let shouldFail = true;
    server.use(
      http.get("*/patients", () => {
        if (shouldFail) {
          return HttpResponse.json(
            {
              error: {
                code: "SERVICE_UNAVAILABLE",
                message: "Servicio de pacientes temporalmente no disponible.",
              },
            },
            { status: 503 }
          );
        }
        return HttpResponse.json({
          data: [
            {
              id: "pat-1111-1111-1111-111111111111",
              patient_code: "PAT-000001",
              first_name: "Alejandra",
              last_name: "Larios",
              birth_date: "1978-04-12",
              sex: "female",
              status: "active",
              created_at: "2026-11-18T10:00:00Z",
              updated_at: "2026-11-20T12:00:00Z",
              user_id: null,
            },
          ],
          total: 1,
          page: 1,
          size: 20,
        });
      })
    );

    renderWithProviders(<PatientsDirectoryPage />);

    await waitFor(() => {
      expect(
        screen.getByText(/Servicio de pacientes temporalmente no disponible\./i)
      ).toBeInTheDocument();
    });

    shouldFail = false;
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/i }));

    await waitFor(() => {
      expect(screen.getByText("PAT-000001")).toBeInTheDocument();
    });
  });

  it("restricts visual access and skips API query for non-ADMIN users", () => {
    const fetchSpy = vi.fn();
    server.use(
      http.get("*/patients", () => {
        fetchSpy();
        return HttpResponse.json({ data: [], total: 0, page: 1, size: 20 });
      })
    );

    mockUseAuth.mockReturnValue({
      user: {
        id: "rad-001",
        email: "radiologist@hcsancarlos.es",
        first_name: "Carlos",
        last_name: "Mendoza",
        roles: ["RADIOLOGIST"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderWithProviders(<PatientsDirectoryPage />);
    expect(screen.getByText(/Acceso restringido/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("redirects non-ADMIN users to /forbidden via ProtectedRoute", () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "rad-001",
        email: "radiologist@hcsancarlos.es",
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
          path="/admin/patients"
          element={
            <ProtectedRoute requiredRoles={["ADMIN"]}>
              <PatientsDirectoryPage />
            </ProtectedRoute>
          }
        />
        <Route path="/forbidden" element={<div>Acceso Denegado 403</div>} />
      </Routes>,
      ["/admin/patients"]
    );

    expect(screen.getByText("Acceso Denegado 403")).toBeInTheDocument();
  });

  it("navigates to patient creation and detail routes", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/patients" element={<PatientsDirectoryPage />} />
        <Route path="/admin/patients/new" element={<div>Destino Nuevo Paciente</div>} />
        <Route
          path="/admin/patients/:patientId"
          element={<div>Destino Detalle Paciente</div>}
        />
      </Routes>
    );

    await waitFor(() => {
      expect(screen.getByText("PAT-000001")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Nuevo paciente/i }));
    expect(screen.getByText("Destino Nuevo Paciente")).toBeInTheDocument();
  });

  it("navigates to patient detail route from row action", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/patients" element={<PatientsDirectoryPage />} />
        <Route
          path="/admin/patients/:patientId"
          element={<div>Destino Detalle Paciente</div>}
        />
      </Routes>
    );

    await waitFor(() => {
      expect(screen.getByText("PAT-000001")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Ver detalle de Alejandra Larios/i }));
    expect(screen.getByText("Destino Detalle Paciente")).toBeInTheDocument();
  });
});
