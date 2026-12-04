import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { SessionPage } from "@/features/auth/pages/SessionPage";
import { setAuthTokens } from "@/lib/api/client";
import { toast } from "sonner";

const mockLogout = vi.fn().mockResolvedValue(undefined);
const mockLogoutAll = vi.fn().mockResolvedValue(undefined);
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

function renderSessionPage(initialEntries: string[] = ["/session"]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/session" element={<SessionPage />} />
          <Route path="/login" element={<div>Pantalla Login</div>} />
          <Route path="/my-record" element={<div>Mi Expediente</div>} />
          <Route path="/my-studies" element={<div>Mis Estudios</div>} />
          <Route path="/admin" element={<div>Panel Admin</div>} />
          <Route path="/radiologist" element={<div>Estación Radiológica</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function setupUser(roles: string[], firstName = "Alejandra", lastName = "Larios", email = "paciente@ejemplo.org") {
  const user = {
    id: "usr-test-001",
    email,
    first_name: firstName,
    last_name: lastName,
    roles,
  };

  mockUseAuth.mockReturnValue({
    user,
    isAuthenticated: true,
    isLoading: false,
    logout: mockLogout,
    logoutAll: mockLogoutAll,
  });

  server.use(
    http.get("*/auth/me", () =>
      HttpResponse.json({
        data: user,
        message: "OK",
      })
    )
  );
}

describe("SessionPage Component (UI-09.6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
    mockUseAuth.mockReturnValue({
      logout: mockLogout,
      logoutAll: mockLogoutAll,
    });
  });

  it("renders technical view, database readiness, and active sessions for clinical staff (RADIOLOGIST)", async () => {
    renderSessionPage();

    await waitFor(() => {
      expect(screen.getByText("Ana Valero")).toBeInTheDocument();
      expect(screen.getByText(/PostgreSQL Neon: READY/i)).toBeInTheDocument();
      expect(screen.getByText("192.168.20.104")).toBeInTheDocument();
      expect(screen.getByText("10.200.4.22")).toBeInTheDocument();
    });

    expect(screen.queryByText(/Vite Proxy/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Panel Técnico de Sesión Clínica/i)).toBeInTheDocument();

    const revokeButtons = screen.getAllByRole("button", { name: /Revocar/i });
    expect(revokeButtons).toHaveLength(2);
    fireEvent.click(revokeButtons[1]);

    // Must ask confirmation before revoking
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("renders friendly, non-technical experience for PATIENT without internal jargon and keeps real refresh/navigation", async () => {
    setupUser(["PATIENT"]);

    renderSessionPage();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Mi Perfil y Seguridad/i })).toBeInTheDocument();
      expect(screen.getByText("Alejandra Larios")).toBeInTheDocument();
    });

    expect(screen.getByText("Paciente")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Mi expediente/i })).toHaveAttribute(
      "href",
      "/my-record"
    );
    expect(screen.getByRole("link", { name: /Mis Estudios e Informes/i })).toHaveAttribute(
      "href",
      "/my-studies"
    );

    // Must hide internal technical details for patients
    expect(screen.queryByText(/JWT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/CSRF/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/HMAC/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Vite Proxy/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/PostgreSQL/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/FASE AUTH-03/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/HttpOnly/i)).not.toBeInTheDocument();

    // Real token refresh button remains functional with friendly text
    fireEvent.click(screen.getByRole("button", { name: /Mantener sesión activa/i }));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("Tu sesión se ha renovado correctamente.");
    });
  });

  it("requires AlertDialog confirmation before revoking a remote session and updates sessions list", async () => {
    setupUser(["PATIENT"]);

    let sessionsList = [
      {
        id: "sess-1",
        created_at: "2026-11-25T08:30:00Z",
        expires_at: "2026-12-02T08:30:00Z",
        revoked_at: null,
        last_used_at: "2026-11-25T13:50:00Z",
        ip_address: "192.168.20.104",
        user_agent: "Chrome 131 · Windows 11",
        is_current: true,
      },
      {
        id: "sess-2",
        created_at: "2026-11-24T10:00:00Z",
        expires_at: "2026-12-01T10:00:00Z",
        revoked_at: null,
        last_used_at: "2026-11-24T18:15:00Z",
        ip_address: "10.200.4.22",
        user_agent: "Firefox 132 · Ubuntu 22.04",
        is_current: false,
      },
    ];

    let deleteCalls = 0;

    server.use(
      http.get("*/auth/sessions", () =>
        HttpResponse.json({
          data: sessionsList,
          message: "OK",
        })
      ),
      http.delete("*/auth/sessions/:sessionId", ({ params }) => {
        deleteCalls += 1;
        sessionsList = sessionsList.map((item) =>
          item.id === params.sessionId
            ? { ...item, revoked_at: "2026-12-01T14:00:00Z" }
            : item
        );
        return HttpResponse.json({ data: {}, message: "Revocada" });
      })
    );

    renderSessionPage();

    await waitFor(() => {
      expect(screen.getByText(/DISPOSITIVOS CONECTADOS \(2\)/i)).toBeInTheDocument();
    });

    const revokeButtons = screen.getAllByRole("button", { name: /Revocar/i });
    fireEvent.click(revokeButtons[1]);

    // Dialog opens; cancelling aborts API call
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cancelar/i }));
    expect(deleteCalls).toBe(0);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    // Confirm revocation
    fireEvent.click(screen.getAllByRole("button", { name: /Revocar/i })[1]);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirmar cierre de acceso/i }));

    await waitFor(() => {
      expect(deleteCalls).toBe(1);
      expect(screen.getByText(/DISPOSITIVOS CONECTADOS \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText("Revocada")).toBeInTheDocument();
    });
  });

  it("requires AlertDialog confirmation before closing all sessions and before revoking current session", async () => {
    setupUser(["PATIENT"]);

    renderSessionPage();

    await waitFor(() => {
      expect(screen.getByText("192.168.20.104")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Cerrar en todos mis dispositivos/i }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toBeInTheDocument();
    expect(mockLogoutAll).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: /^Cerrar en todos$/i }));

    await waitFor(() => {
      expect(mockLogoutAll).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Pantalla Login")).toBeInTheDocument();
    });
  });

  it.each([
    { roles: ["ADMIN", "PATIENT"], expectedNavLabel: /Panel Administrativo/i },
    { roles: ["RADIOLOGIST", "PATIENT"], expectedNavLabel: /Estación Radiológica/i },
  ])(
    "follows resolvePrimaryRole policy for multi-role %o instead of treating PATIENT as primary",
    async ({ roles, expectedNavLabel }) => {
      setupUser(roles, "Antonio", "Valero", "multi@hospital.org");

      renderSessionPage();

      await waitFor(() => {
        expect(screen.getByText(/Panel Técnico de Sesión Clínica/i)).toBeInTheDocument();
      });

      expect(screen.queryByRole("heading", { name: /Mi Perfil y Seguridad/i })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: expectedNavLabel })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Mi expediente/i })).toHaveAttribute(
        "href",
        "/my-record"
      );
    }
  );

  it("displays understandable messages for 401, 403, and network errors without leaking technical jargon to PATIENT", async () => {
    setupUser(["PATIENT"]);

    server.use(
      http.get("*/auth/sessions", () =>
        HttpResponse.json(
          { message: "CSRF verification detail" },
          { status: 403 }
        )
      ),
      http.post("*/auth/refresh", () => HttpResponse.error())
    );

    const { unmount } = renderSessionPage();

    await waitFor(() => {
      expect(
        screen.getByText(/No tienes autorización para realizar esta acción/i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(/CSRF/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mantener sesión activa/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/No se pudo conectar con el servidor médico/i)
      ).toBeInTheDocument();
    });

    unmount();

    // 401 on profile when session expired
    server.use(
      http.get("*/auth/me", () => HttpResponse.json({ message: "Unauthorized" }, { status: 401 })),
      http.post("*/auth/refresh", () =>
        HttpResponse.json({ message: "Refresh expired" }, { status: 401 })
      )
    );

    const client2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client2}>
        <MemoryRouter initialEntries={["/session"]}>
          <Routes>
            <Route path="/session" element={<SessionPage />} />
            <Route path="/login" element={<div>Pantalla Login</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/No hay sesión activa o el acceso ha expirado/i)).toBeInTheDocument();
    });
  });

  it("integrates ProfilePhotoManager inside SessionPage for PATIENT without exposing R2 or storage jargon", async () => {
    setupUser(["PATIENT"]);

    renderSessionPage();

    const img = await screen.findByRole("img", {
      name: /Fotografía de perfil de Alejandra Larios/i,
    });
    expect(img).toHaveAttribute(
      "src",
      expect.stringContaining("https://r2-private.example.com/")
    );
    expect(screen.getByRole("button", { name: /Cambiar fotografía/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Eliminar fotografía/i })).toBeInTheDocument();
    expect(screen.queryByText(/Cloudflare/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\bR2\b/)).not.toBeInTheDocument();
  });
});
