import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { AuditEventsPage } from "@/features/admin/pages/AuditEventsPage";

describe("AuditEventsPage Component", () => {
  it("renders audit events, filters by event_type, and links actor and target users to /admin/users/:userId", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AuditEventsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("ROLE_ASSIGNED")).toBeInTheDocument();
      expect(screen.getByText("account.login")).toBeInTheDocument();
    });

    const actorLink = screen.getByRole("link", {
      name: /Ver expediente del actor 3fa85f64-5717-4562-b3fc-2c963f66afa6/i,
    });
    expect(actorLink).toHaveAttribute(
      "href",
      "/admin/users/3fa85f64-5717-4562-b3fc-2c963f66afa6"
    );

    const targetLinks = screen.getAllByRole("link", {
      name: /Ver expediente del objetivo 11111111-1111-1111-1111-111111111111/i,
    });
    expect(targetLinks[0]).toHaveAttribute(
      "href",
      "/admin/users/11111111-1111-1111-1111-111111111111"
    );

    fireEvent.change(screen.getByLabelText(/Filtrar por tipo de evento/i), {
      target: { value: "ROLE_ASSIGNED" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Filtrar$/i }));

    await waitFor(() => {
      expect(screen.getByText("ROLE_ASSIGNED")).toBeInTheDocument();
      expect(screen.queryByText("account.login")).not.toBeInTheDocument();
    });
  });

  it("displays clear 403 error message and retry button on audit query failure", async () => {
    server.use(
      http.get("*/audit/events", () =>
        HttpResponse.json({ message: "Forbidden" }, { status: 403 })
      )
    );

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AuditEventsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/No cuentas con permisos suficientes.*\(403\)/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Reintentar/i })).toBeInTheDocument();
  });

  it("renders extensive audit metadata inside an expandable details control to prevent overflow", async () => {
    server.use(
      http.get("*/audit/events", () =>
        HttpResponse.json({
          data: [
            {
              id: "evt-long",
              actor_user_id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
              target_user_id: "11111111-1111-1111-1111-111111111111",
              event_type: "USER_ROLE_UPDATED",
              outcome: "success",
              ip_address: "192.168.1.10",
              user_agent: "Chrome",
              request_id: "req-999",
              occurred_at: "2026-12-01T10:00:00Z",
              metadata: {
                role_code: "RADIOLOGIST",
                previous_status: "pending",
                updated_by: "admin@hcsancarlos.es",
                audit_channel: "admin_panel_v2",
              },
            },
          ],
          total: 1,
          page: 1,
          size: 20,
        })
      )
    );

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AuditEventsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Ver metadatos \(4\)/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/Ver metadatos \(4\)/i));
    expect(screen.getByText(/"audit_channel": "admin_panel_v2"/i)).toBeInTheDocument();
  });
});
