import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { UsersDirectoryPage } from "@/features/admin/pages/UsersDirectoryPage";

vi.mock("@/features/auth/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: "admin-001",
      email: "admin@hcsancarlos.es",
      first_name: "Antonio",
      last_name: "Valero",
      roles: ["ADMIN"],
    },
    isAuthenticated: true,
    isLoading: false,
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

function renderWithProviders(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe("UsersDirectoryPage Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads and renders clinical users from GET /api/v1/users", async () => {
    renderWithProviders(<UsersDirectoryPage />);

    expect(
      screen.getByRole("heading", { name: /Directorio de Usuarios Clínicos/i })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Carlos Mendoza")).toBeInTheDocument();
      expect(screen.getByText("c.mendoza@hcsancarlos.es")).toBeInTheDocument();
      expect(screen.getByText("Marcos Figueroa")).toBeInTheDocument();
    });

    expect(screen.getByText(/2 usuarios/i)).toBeInTheDocument();
  });

  it("filters users by status via GET /api/v1/users?status=suspended", async () => {
    renderWithProviders(<UsersDirectoryPage />);

    await waitFor(() => {
      expect(screen.getByText("Carlos Mendoza")).toBeInTheDocument();
    });

    const statusSelect = screen.getByLabelText(/Filtrar por estado/i);
    fireEvent.change(statusSelect, { target: { value: "suspended" } });

    await waitFor(() => {
      expect(screen.queryByText("Carlos Mendoza")).not.toBeInTheDocument();
      expect(screen.getByText("Marcos Figueroa")).toBeInTheDocument();
    });
  });

  it("opens InviteClinicianDialog when clicking '+ Invitar Facultativo'", async () => {
    renderWithProviders(<UsersDirectoryPage />);

    fireEvent.click(screen.getByRole("button", { name: /\+ Invitar Facultativo/i }));

    expect(
      screen.getByRole("heading", { name: /Invitar Facultativo al Nodo Clínico/i })
    ).toBeInTheDocument();
  });

  it("requires AlertDialog confirmation before suspending an active user and respects cancellation", async () => {
    let statusPatchCalls = 0;
    let patchedBody: { status?: string } | null = null;

    server.use(
      http.patch("*/users/:userId/status", async ({ params, request }) => {
        statusPatchCalls += 1;
        patchedBody = (await request.json()) as { status?: string };
        return HttpResponse.json({
          id: String(params.userId),
          email: "c.mendoza@hcsancarlos.es",
          first_name: "Carlos",
          last_name: "Mendoza",
          status: patchedBody.status || "suspended",
          email_verified_at: "2026-11-20T09:00:00Z",
          last_login_at: "2026-11-25T12:00:00Z",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-25T13:05:00Z",
          roles: ["RADIOLOGIST"],
        });
      })
    );

    renderWithProviders(<UsersDirectoryPage />);

    await waitFor(() => {
      expect(screen.getByText("Carlos Mendoza")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Suspender usuario Carlos Mendoza/i }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText(/Confirmar suspensión de cuenta/i)).toBeInTheDocument();
    expect(within(dialog).getByText("Carlos Mendoza")).toBeInTheDocument();
    expect(within(dialog).getByText(/revocará de inmediato todas sus sesiones activas/i)).toBeInTheDocument();

    // Cancel aborts mutation
    fireEvent.click(within(dialog).getByRole("button", { name: /Cancelar/i }));
    expect(statusPatchCalls).toBe(0);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    // Confirm executes PATCH /status
    fireEvent.click(screen.getByRole("button", { name: /Suspender usuario Carlos Mendoza/i }));
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: /Suspender cuenta/i }));

    await waitFor(() => {
      expect(statusPatchCalls).toBe(1);
      expect(patchedBody).toEqual({ status: "suspended" });
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
  });

  it("displays clear 403 error message and retry button when directory query fails", async () => {
    let attempts = 0;
    server.use(
      http.get("*/users", () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ message: "Forbidden" }, { status: 403 });
        }
        return HttpResponse.json({
          data: [],
          total: 0,
          page: 1,
          size: 10,
        });
      })
    );

    renderWithProviders(<UsersDirectoryPage />);

    await waitFor(() => {
      expect(screen.getByText(/No cuentas con permisos suficientes.*\(403\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Reintentar/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/No se encontraron usuarios con los filtros aplicados/i)
      ).toBeInTheDocument();
    });
  });
});
