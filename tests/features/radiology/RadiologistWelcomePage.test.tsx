import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { RadiologistWelcomePage } from "@/features/radiology/pages/RadiologistWelcomePage";

const mockUseAuth = vi.fn();

vi.mock("@/features/auth/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

function renderRadiologyPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RadiologistWelcomePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("RadiologistWelcomePage Portal (UI-09.5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: {
        id: "usr-rad-test-001",
        email: "radiologo.prueba@ejemplo.org",
        first_name: "Marta",
        last_name: "Soria",
        roles: ["RADIOLOGIST"],
      },
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it("renders personalized welcome, /auth/me summary, /session links, and pending clinical modules without simulated data", async () => {
    renderRadiologyPage();

    expect(screen.getByRole("heading", { name: /Estación Radiológica/i })).toBeInTheDocument();
    expect(screen.getAllByText("Marta Soria").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("radiologo.prueba@ejemplo.org").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("usr-rad-test-001")).toBeInTheDocument();

    // Links to /session without duplicating SessionPage token/revoke controls
    expect(screen.getByRole("link", { name: /Mi Sesión y Seguridad/i })).toHaveAttribute(
      "href",
      "/session"
    );
    expect(
      screen.getByRole("link", { name: /Gestionar perfil, seguridad y sesiones activas/i })
    ).toHaveAttribute("href", "/session");
    expect(screen.queryByText(/Probar Renovación de Token/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Cerrar en Todos/i)).not.toBeInTheDocument();

    // Future clinical modules clearly marked as unavailable + portal section links
    expect(screen.getByText(/Estudios Tomográficos \(TC\) y DICOM/i)).toBeInTheDocument();
    expect(screen.getByText("NO DISPONIBLE")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Segmentación de nódulos pulmonares mediante IA/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/U-Net 3D/i)).not.toBeInTheDocument();
    expect(screen.getByText("MODELO NO HABILITADO")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver sección Estudios/i })).toHaveAttribute(
      "href",
      "/radiologist/studies"
    );
    expect(screen.getByRole("link", { name: /Visor DICOM \(Reservado\)/i })).toHaveAttribute(
      "href",
      "/radiologist/dicom-viewer"
    );
    expect(screen.getByRole("link", { name: /Ver sección Evaluaciones/i })).toHaveAttribute(
      "href",
      "/radiologist/evaluations"
    );
    expect(screen.getByRole("link", { name: /Validación IA \(Reservado\)/i })).toHaveAttribute(
      "href",
      "/radiologist/ai-validation"
    );

    // No simulated CT data or unauthorized links
    expect(screen.queryByText(/TC-2024-/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Consola Administrativa/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Mi Expediente/i })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("HEALTHY")).toBeInTheDocument();
      expect(screen.getByText("READY")).toBeInTheDocument();
    });
  });

  it("handles independent error and retry for /health and /ready", async () => {
    let readyAttempts = 0;

    server.use(
      http.get("*/ready", () => {
        readyAttempts += 1;
        if (readyAttempts === 1) {
          return HttpResponse.json({ message: "DB connection timeout" }, { status: 503 });
        }
        return HttpResponse.json({ status: "ready", service: "lungseg-api" });
      })
    );

    renderRadiologyPage();

    await waitFor(() => {
      expect(screen.getByText("HEALTHY")).toBeInTheDocument();
      expect(screen.getAllByText("NO DISPONIBLE").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/DB connection timeout/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Reintentar \/ready/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Reintentar \/ready/i }));

    await waitFor(() => {
      expect(screen.getByText("READY")).toBeInTheDocument();
    });
  });

  it("blocks access when user lacks RADIOLOGIST role", () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "usr-pat-test-001",
        email: "paciente.prueba@ejemplo.org",
        first_name: "Elena",
        last_name: "Ruiz",
        roles: ["PATIENT"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderRadiologyPage();

    expect(
      screen.getByText(/Acceso restringido: se requiere el rol clínico RADIOLOGIST/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Resumen de Cuenta Clínica/i)).not.toBeInTheDocument();
  });

  it("supports multi-role ADMIN + RADIOLOGIST without showing PATIENT links", () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "usr-multi-001",
        email: "admin.rad@ejemplo.org",
        first_name: "Antonio",
        last_name: "Valero",
        roles: ["ADMIN", "RADIOLOGIST"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderRadiologyPage();

    expect(screen.getByRole("link", { name: /Ir a Consola Administrativa/i })).toHaveAttribute(
      "href",
      "/admin"
    );
    expect(screen.queryByRole("link", { name: /Ir a Mi Expediente/i })).not.toBeInTheDocument();
  });

  it("supports multi-role RADIOLOGIST + PATIENT without showing ADMIN links", () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: "usr-multi-002",
        email: "rad.pat@ejemplo.org",
        first_name: "Lucía",
        last_name: "Pérez",
        roles: ["RADIOLOGIST", "PATIENT"],
      },
      isAuthenticated: true,
      isLoading: false,
    });

    renderRadiologyPage();

    expect(screen.getByRole("link", { name: /Ir a Mi Expediente/i })).toHaveAttribute(
      "href",
      "/my-record"
    );
    expect(
      screen.queryByRole("link", { name: /Ir a Consola Administrativa/i })
    ).not.toBeInTheDocument();
  });
});
