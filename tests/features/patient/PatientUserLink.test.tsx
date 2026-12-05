import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { setAuthTokens } from "@/lib/api/client";
import { PatientEditPage } from "@/features/patient/pages/PatientEditPage";
import { patientQueryKeys } from "@/features/patient/hooks/usePatients";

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

function renderEditPage(patientId: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/admin/patients/${patientId}`]}>
          <Routes>
            <Route path="/admin/patients/:patientId" element={<PatientEditPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

describe("Patient Account Linking and Unlinking (UI-07.5)", () => {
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

  it("queries active PATIENT users with server-side filters, links account, and invalidates caches", async () => {
    const patientId = "pat-2222-2222-2222-222222222222";
    let linkedUserId: string | null = null;
    const requestedQueries: Array<{
      status: string | null;
      role: string | null;
      search: string | null;
      page: string | null;
      size: string | null;
    }> = [];

    server.use(
      http.get("*/patients/:id", ({ params }) =>
        HttpResponse.json({
          id: String(params.id),
          patient_code: "PAT-000002",
          first_name: "Roberto",
          last_name: "Navarro",
          birth_date: "1964-09-03",
          sex: "male",
          status: "active",
          created_at: "2026-11-19T09:30:00Z",
          updated_at: "2026-11-21T14:15:00Z",
          user_id: linkedUserId,
        })
      ),
      http.get("*/users", ({ request }) => {
        const url = new URL(request.url);
        const status = url.searchParams.get("status");
        const role = url.searchParams.get("role");
        const search = url.searchParams.get("search");
        const page = url.searchParams.get("page");
        const size = url.searchParams.get("size");
        requestedQueries.push({ status, role, search, page, size });

        const candidates = [
          {
            id: "aaaa1111-1111-1111-1111-111111111111",
            email: "roberto.paciente@ejemplo.org",
            first_name: "Roberto",
            last_name: "Navarro",
            status: "active",
            email_verified_at: "2026-11-20T09:00:00Z",
            last_login_at: null,
            created_at: "2026-11-18T10:00:00Z",
            updated_at: "2026-11-20T09:00:00Z",
            roles: ["PATIENT"],
          },
        ].filter((u) => {
          if (status && u.status !== status) return false;
          if (role && !u.roles.includes(role)) return false;
          if (search && !`${u.first_name} ${u.last_name} ${u.email}`.toLowerCase().includes(search.toLowerCase())) {
            return false;
          }
          return true;
        });

        return HttpResponse.json({
          data: candidates,
          total: candidates.length,
          page: Number(page || "1"),
          size: Number(size || "10"),
        });
      }),
      http.get("*/users/:userId", ({ params }) =>
        HttpResponse.json({
          id: String(params.userId),
          email: "roberto.paciente@ejemplo.org",
          first_name: "Roberto",
          last_name: "Navarro",
          status: "active",
          email_verified_at: "2026-11-20T09:00:00Z",
          last_login_at: null,
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-20T09:00:00Z",
          roles: ["PATIENT"],
        })
      ),
      http.put("*/patients/:id/user", async ({ params, request }) => {
        const body = (await request.json()) as { user_id: string };
        await new Promise((resolve) => setTimeout(resolve, 40));
        linkedUserId = body.user_id;
        return HttpResponse.json({
          id: String(params.id),
          patient_code: "PAT-000002",
          first_name: "Roberto",
          last_name: "Navarro",
          birth_date: "1964-09-03",
          sex: "male",
          status: "active",
          created_at: "2026-11-19T09:30:00Z",
          updated_at: "2026-12-01T00:10:00Z",
          user_id: linkedUserId,
        });
      })
    );

    const { queryClient } = renderEditPage(patientId);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Vincular cuenta/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Vincular cuenta/i }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/no informa si una cuenta ya está asociada/i);

    await waitFor(() => {
      expect(within(dialog).getByText("roberto.paciente@ejemplo.org")).toBeInTheDocument();
    });

    expect(requestedQueries[0]).toEqual({
      status: "active",
      role: "PATIENT",
      search: null,
      page: "1",
      size: "10",
    });

    // Search filter calls GET /users with search param
    fireEvent.change(
      within(dialog).getByLabelText(/Buscar cuenta de paciente/i),
      { target: { value: "roberto" } }
    );

    await waitFor(() => {
      expect(requestedQueries).toContainEqual({
        status: "active",
        role: "PATIENT",
        search: "roberto",
        page: "1",
        size: "10",
      });
    });

    fireEvent.click(within(dialog).getByRole("option"));
    const confirmBtn = within(dialog).getByRole("button", { name: /Confirmar vinculación/i });
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(confirmBtn).toBeDisabled();
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(
        screen.getByText(/Cuenta portal vinculada al expediente correctamente\./i)
      ).toBeInTheDocument();
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: patientQueryKeys.detail(patientId),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.lists() });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.me() });

    await waitFor(() => {
      expect(screen.getByText("roberto.paciente@ejemplo.org")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Desvincular cuenta/i })).toBeInTheDocument();
    });
  });

  it("cancels link dialog and unlink confirmation dialog without triggering HTTP mutations", async () => {
    const patientId = "pat-1111-1111-1111-111111111111";
    let putCalls = 0;
    let deleteCalls = 0;

    server.use(
      http.get("*/users/:userId", ({ params }) =>
        HttpResponse.json({
          id: String(params.userId),
          email: "alejandra.portal@ejemplo.org",
          first_name: "Alejandra",
          last_name: "Larios",
          status: "active",
          email_verified_at: null,
          last_login_at: null,
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-18T10:00:00Z",
          roles: ["PATIENT"],
        })
      ),
      http.put("*/patients/:id/user", () => {
        putCalls += 1;
        return HttpResponse.json({});
      }),
      http.delete("*/patients/:id/user", () => {
        deleteCalls += 1;
        return HttpResponse.json({});
      })
    );

    renderEditPage(patientId);

    await waitFor(() => {
      expect(screen.getByText("alejandra.portal@ejemplo.org")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Desvincular cuenta/i }));
    const alertDialog = screen.getByRole("alertdialog");
    expect(alertDialog).toHaveTextContent(/Confirmar desvinculación de cuenta/i);
    fireEvent.click(within(alertDialog).getByRole("button", { name: /^Cancelar$/i }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(deleteCalls).toBe(0);
    expect(putCalls).toBe(0);
  });

  it("confirms unlinking via DELETE /patients/{id}/user and updates UI", async () => {
    const patientId = "pat-1111-1111-1111-111111111111";
    let linkedUserId: string | null = "22222222-2222-2222-2222-222222222222";
    let deleteCalls = 0;

    server.use(
      http.get("*/patients/:id", ({ params }) =>
        HttpResponse.json({
          id: String(params.id),
          patient_code: "PAT-000001",
          first_name: "Alejandra",
          last_name: "Larios",
          birth_date: "1978-04-12",
          sex: "female",
          status: "active",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-20T12:00:00Z",
          user_id: linkedUserId,
        })
      ),
      http.get("*/users/:userId", ({ params }) =>
        HttpResponse.json({
          id: String(params.userId),
          email: "alejandra.portal@ejemplo.org",
          first_name: "Alejandra",
          last_name: "Larios",
          status: "active",
          email_verified_at: null,
          last_login_at: null,
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-18T10:00:00Z",
          roles: ["PATIENT"],
        })
      ),
      http.delete("*/patients/:id/user", ({ params }) => {
        deleteCalls += 1;
        linkedUserId = null;
        return HttpResponse.json({
          id: String(params.id),
          patient_code: "PAT-000001",
          first_name: "Alejandra",
          last_name: "Larios",
          birth_date: "1978-04-12",
          sex: "female",
          status: "active",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-12-01T00:12:00Z",
          user_id: null,
        });
      })
    );

    const { queryClient } = renderEditPage(patientId);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Desvincular cuenta/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Desvincular cuenta/i }));
    const alertDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(alertDialog).getByRole("button", { name: /Confirmar desvinculación/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Cuenta portal desvinculada del expediente correctamente\./i)
      ).toBeInTheDocument();
    });

    expect(deleteCalls).toBe(1);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: patientQueryKeys.detail(patientId),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.lists() });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.me() });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Vincular cuenta/i })).toBeInTheDocument();
    });
  });

  it("blocks selecting inactive accounts or accounts without PATIENT role in candidate list", async () => {
    const patientId = "pat-2222-2222-2222-222222222222";
    server.use(
      http.get("*/patients/:id", ({ params }) =>
        HttpResponse.json({
          id: String(params.id),
          patient_code: "PAT-000002",
          first_name: "Roberto",
          last_name: "Navarro",
          birth_date: null,
          sex: null,
          status: "active",
          created_at: "2026-11-19T09:30:00Z",
          updated_at: "2026-11-21T14:15:00Z",
          user_id: null,
        })
      ),
      http.get("*/users", () =>
        HttpResponse.json({
          data: [
            {
              id: "usr-suspended",
              email: "inactiva@ejemplo.org",
              first_name: "Cuenta",
              last_name: "Suspendida",
              status: "suspended",
              email_verified_at: null,
              last_login_at: null,
              created_at: "2026-11-18T10:00:00Z",
              updated_at: "2026-11-18T10:00:00Z",
              roles: ["PATIENT"],
            },
            {
              id: "usr-radiologist",
              email: "medico@ejemplo.org",
              first_name: "Médico",
              last_name: "SinPaciente",
              status: "active",
              email_verified_at: null,
              last_login_at: null,
              created_at: "2026-11-18T10:00:00Z",
              updated_at: "2026-11-18T10:00:00Z",
              roles: ["RADIOLOGIST"],
            },
          ],
          total: 2,
          page: 1,
          size: 10,
        })
      )
    );

    renderEditPage(patientId);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Vincular cuenta/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Vincular cuenta/i }));

    const dialog = screen.getByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByText("inactiva@ejemplo.org")).toBeInTheDocument();
      expect(within(dialog).getByText("medico@ejemplo.org")).toBeInTheDocument();
    });

    const options = within(dialog).getAllByRole("option");
    expect(options[0]).toBeDisabled();
    expect(options[1]).toBeDisabled();
    expect(within(dialog).getByText(/Sin rol PATIENT/i)).toBeInTheDocument();
  });

  it.each([
    {
      label: "inactive account (403 ACCOUNT_INACTIVE)",
      status: 403,
      code: "ACCOUNT_INACTIVE",
      expected: /no está activa y no puede vincularse/i,
    },
    {
      label: "missing PATIENT role or permission (403 FORBIDDEN)",
      status: 403,
      code: "FORBIDDEN",
      expected: /no cuenta con el rol PATIENT/i,
    },
    {
      label: "duplicate link (409 RESOURCE_CONFLICT)",
      status: 409,
      code: "RESOURCE_CONFLICT",
      expected: /ya pertenece a otro paciente/i,
    },
    {
      label: "bad request (400)",
      status: 400,
      code: "VALIDATION_ERROR",
      expected: /Solicitud inválida/i,
    },
    {
      label: "unauthorized (401)",
      status: 401,
      code: "UNAUTHORIZED",
      expected: /sesión ha expirado/i,
    },
    {
      label: "not found (404)",
      status: 404,
      code: "RESOURCE_NOT_FOUND",
      expected: /No se encontró el expediente/i,
    },
    {
      label: "validation error (422)",
      status: 422,
      code: "VALIDATION_ERROR",
      expected: /validaciones requeridas/i,
    },
  ])("handles backend error for $label", async ({ status, code, expected }) => {
    const patientId = "pat-2222-2222-2222-222222222222";
    server.use(
      http.get("*/patients/:id", ({ params }) =>
        HttpResponse.json({
          id: String(params.id),
          patient_code: "PAT-000002",
          first_name: "Roberto",
          last_name: "Navarro",
          birth_date: null,
          sex: null,
          status: "active",
          created_at: "2026-11-19T09:30:00Z",
          updated_at: "2026-11-21T14:15:00Z",
          user_id: null,
        })
      ),
      http.get("*/users", () =>
        HttpResponse.json({
          data: [
            {
              id: "aaaa1111-1111-1111-1111-111111111111",
              email: "candidato@ejemplo.org",
              first_name: "Candidato",
              last_name: "Prueba",
              status: "active",
              email_verified_at: null,
              last_login_at: null,
              created_at: "2026-11-18T10:00:00Z",
              updated_at: "2026-11-18T10:00:00Z",
              roles: ["PATIENT"],
            },
          ],
          total: 1,
          page: 1,
          size: 10,
        })
      ),
      http.put("*/patients/:id/user", () =>
        HttpResponse.json(
          {
            error: {
              code,
              message: status === 400 ? "Solicitud inválida de prueba." : "Error de prueba.",
            },
          },
          { status }
        )
      )
    );

    renderEditPage(patientId);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Vincular cuenta/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Vincular cuenta/i }));
    const dialog = screen.getByRole("dialog");

    await waitFor(() => {
      expect(within(dialog).getByRole("option")).toBeInTheDocument();
    });

    fireEvent.click(within(dialog).getByRole("option"));
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar vinculación/i }));

    await waitFor(() => {
      expect(within(dialog).getByText(expected)).toBeInTheDocument();
    });
  });

  it("hides link/unlink buttons when patients:link is absent and hides user details without users:read", async () => {
    const userGetSpy = vi.fn();
    server.use(
      http.get("*/users/:userId", () => {
        userGetSpy();
        return HttpResponse.json({});
      })
    );

    mockUseAuth.mockReturnValue({
      user: {
        id: "admin-001",
        email: "admin@hcsancarlos.es",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN"],
        permissions: ["patients:read"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderEditPage("pat-1111-1111-1111-111111111111");

    await waitFor(() => {
      expect(screen.getByText(/patients:link/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: /Vincular cuenta/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desvincular cuenta/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Cuenta de usuario asociada \(detalles no disponibles/i)
    ).toBeInTheDocument();
    expect(userGetSpy).not.toHaveBeenCalled();
  });

  it("links to the linked user dossier /admin/users/:userId when users:read is available", async () => {
    renderEditPage("pat-1111-1111-1111-111111111111");

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Ver usuario/i })).toHaveAttribute(
        "href",
        "/admin/users/22222222-2222-2222-2222-222222222222"
      );
    });
  });
});
