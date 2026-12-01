import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { RolesPermissionsPage } from "@/features/admin/pages/RolesPermissionsPage";

describe("RolesPermissionsPage Component", () => {
  it("loads and renders roles and permissions catalogs from API with read-only notice", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <RolesPermissionsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(
      screen.getByRole("heading", { name: /Catálogo de Roles y Permisos RBAC/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Catálogo de solo lectura/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Directorio de Usuarios Clínicos/i })
    ).toHaveAttribute("href", "/admin/users");

    await waitFor(() => {
      expect(screen.getByText("ADMIN")).toBeInTheDocument();
      expect(screen.getByText("RADIOLOGIST")).toBeInTheDocument();
      expect(screen.getByText("PATIENT")).toBeInTheDocument();
      expect(screen.getByText("users:read")).toBeInTheDocument();
      expect(screen.getByText("audit:read")).toBeInTheDocument();
    });
  });

  it("displays clear 403 error message and retry button when RBAC catalogs fail", async () => {
    server.use(
      http.get("*/roles", () => HttpResponse.json({ message: "Forbidden" }, { status: 403 })),
      http.get("*/permissions", () => HttpResponse.json({ message: "Forbidden" }, { status: 403 }))
    );

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <RolesPermissionsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/No cuentas con permisos suficientes.*\(403\)/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Reintentar/i })).toBeInTheDocument();
  });
});
