import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { UserDetailPage } from "@/features/admin/pages/UserDetailPage";
import { toast } from "sonner";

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

function renderUserDetail(userId = "11111111-1111-1111-1111-111111111111") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/admin/users/${userId}`]}>
        <Routes>
          <Route path="/admin/users/:userId" element={<UserDetailPage />} />
          <Route path="/admin/audit" element={<div>Visor Auditoría</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("UserDetailPage Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders user dossier, editable fields, and assigned roles", async () => {
    renderUserDetail();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Carlos Mendoza/i })).toBeInTheDocument();
    });

    expect(screen.getByLabelText(/^Nombre$/i)).toHaveValue("Carlos");
    expect(screen.getByLabelText(/^Apellidos$/i)).toHaveValue("Mendoza");
    expect(screen.getByLabelText(/Correo Electrónico Institucional/i)).toHaveValue(
      "c.mendoza@hcsancarlos.es"
    );
    expect(screen.getByText("RADIOLOGIST")).toBeInTheDocument();
  });

  it("submits profile update via PATCH /api/v1/users/{user_id}", async () => {
    renderUserDetail();

    await waitFor(() => {
      expect(screen.getByLabelText(/^Nombre$/i)).toHaveValue("Carlos");
    });

    fireEvent.change(screen.getByLabelText(/^Nombre$/i), {
      target: { value: "Carlos Alberto" },
    });

    const saveBtn = screen.getByRole("button", { name: /Actualizar Datos/i });
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Carlos Alberto Mendoza/i })
      ).toBeInTheDocument();
    });
  });

  it("displays user audit events when switching to Auditoría tab and supports ARIA tablist keyboard navigation", async () => {
    renderUserDetail();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Carlos Mendoza/i })).toBeInTheDocument();
    });

    const tablist = screen.getByRole("tablist", { name: /Secciones del expediente de usuario/i });
    const overviewTab = within(tablist).getByRole("tab", { name: /Información General/i });
    const rbacTab = within(tablist).getByRole("tab", { name: /Roles & Permisos/i });
    const auditTab = within(tablist).getByRole("tab", { name: /Auditoría del Usuario/i });

    expect(overviewTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", overviewTab.id);

    // Navigate with ArrowRight from overview -> rbac -> audit
    overviewTab.focus();
    fireEvent.keyDown(overviewTab, { key: "ArrowRight" });
    expect(rbacTab).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(rbacTab);

    fireEvent.keyDown(rbacTab, { key: "ArrowRight" });
    expect(auditTab).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(auditTab);

    await waitFor(() => {
      expect(screen.getByText("ROLE_ASSIGNED")).toBeInTheDocument();
      expect(screen.getByText("account.login")).toBeInTheDocument();
    });
  });

  it("provides accessible ARIA status menu with Escape/outside click closing and AlertDialog confirmation for suspend/disable", async () => {
    let statusPatchCalls = 0;
    let lastStatus = "";

    server.use(
      http.patch("*/users/:userId/status", async ({ params, request }) => {
        statusPatchCalls += 1;
        const body = (await request.json()) as { status: string };
        lastStatus = body.status;
        return HttpResponse.json({
          id: String(params.userId),
          email: "c.mendoza@hcsancarlos.es",
          first_name: "Carlos",
          last_name: "Mendoza",
          status: body.status,
          email_verified_at: "2026-11-20T09:00:00Z",
          last_login_at: "2026-11-25T12:00:00Z",
          created_at: "2026-11-18T10:00:00Z",
          updated_at: "2026-11-25T13:05:00Z",
          roles: ["RADIOLOGIST"],
        });
      })
    );

    renderUserDetail();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Carlos Mendoza/i })).toBeInTheDocument();
    });

    const menuTrigger = screen.getByRole("button", { name: /Cambiar estado de usuario/i });
    expect(menuTrigger).toHaveAttribute("aria-haspopup", "menu");
    expect(menuTrigger).toHaveAttribute("aria-expanded", "false");

    // Open menu & close via Escape (focus returns to trigger)
    fireEvent.click(menuTrigger);
    expect(menuTrigger).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: /Opciones de estado de cuenta/i });
    expect(menu).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(menuTrigger).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(menuTrigger);

    // Open menu & close via outside click
    fireEvent.click(menuTrigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Selecting "Suspendido" opens AlertDialog; cancel does not mutate
    fireEvent.click(menuTrigger);
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Suspendido/i }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/Confirmar suspensión de cuenta/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Cancelar/i }));
    expect(statusPatchCalls).toBe(0);

    // Confirm "Deshabilitar Cuenta" via right-column button
    fireEvent.click(screen.getByRole("button", { name: /Deshabilitar Cuenta/i }));
    const disableDialog = screen.getByRole("alertdialog");
    expect(within(disableDialog).getByText(/Confirmar deshabilitación de cuenta/i)).toBeInTheDocument();
    fireEvent.click(within(disableDialog).getByRole("button", { name: /Deshabilitar cuenta/i }));

    await waitFor(() => {
      expect(statusPatchCalls).toBe(1);
      expect(lastStatus).toBe("disabled");
    });
  });

  it("requires AlertDialog confirmation before revoking a role and aborts when cancelled", async () => {
    let deleteRoleCalls = 0;

    server.use(
      http.delete("*/users/:userId/roles/:roleCode", ({ params }) => {
        deleteRoleCalls += 1;
        return HttpResponse.json({
          data: { user_id: params.userId, role_code: params.roleCode },
          message: "Rol revocado",
        });
      })
    );

    renderUserDetail();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Revocar rol RADIOLOGIST/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Revocar rol RADIOLOGIST/i }));
    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByText(/Confirmar revocación del rol RADIOLOGIST/i)
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Carlos Mendoza")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Cancelar/i }));
    expect(deleteRoleCalls).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: /Revocar rol RADIOLOGIST/i }));
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: /Revocar rol/i }));

    await waitFor(() => {
      expect(deleteRoleCalls).toBe(1);
      expect(screen.getByText(/Rol RADIOLOGIST revocado correctamente/i)).toBeInTheDocument();
    });
  });

  it("shows understandable 403 error state and retry option when user dossier fails to load", async () => {
    server.use(
      http.get("*/users/:userId", () =>
        HttpResponse.json({ message: "Forbidden" }, { status: 403 })
      )
    );

    renderUserDetail();

    await waitFor(() => {
      expect(screen.getByText(/No cuentas con permisos suficientes.*\(403\)/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Reintentar/i })).toBeInTheDocument();
  });

  it("handles clipboard copy rejection gracefully without throwing in UserDetailPage", async () => {
    const writeTextMock = vi.fn().mockRejectedValue(new Error("Permission denied"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    renderUserDetail();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Copiar ID de usuario/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Copiar ID de usuario/i }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("11111111-1111-1111-1111-111111111111");
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/No se pudo copiar automáticamente el ID/i)
      );
    });
  });
});
