import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import * as AuthContext from "@/features/auth/context/AuthContext";
import { PatientEditPage } from "@/features/patient/pages/PatientEditPage";
import { RadiologistStudyCreatePage } from "@/features/radiology/pages/RadiologistStudyCreatePage";
import { setAuthTokens } from "@/lib/api/client";
import type { PatientRadiologistAccess } from "@/features/patient/types";
import { server } from "../../mocks/server";

const patientId = "10000000-0000-0000-0000-000000000001";
const radiologistId = "20000000-0000-0000-0000-000000000001";
const adminId = "30000000-0000-0000-0000-000000000001";
const accessId = "40000000-0000-0000-0000-000000000001";
const timestamp = "2026-12-22T12:00:00Z";
const patient = { id: patientId, patient_code: "PAT-TEST", first_name: "Paciente", last_name: "Prueba", birth_date: null, sex: null, status: "active", created_at: timestamp, updated_at: timestamp, user_id: null };
const radiologist = { id: radiologistId, first_name: "Ana", last_name: "Radióloga", email: "rad@example.org", status: "active", roles: ["RADIOLOGIST"], created_at: timestamp, updated_at: timestamp, email_verified_at: null, last_login_at: null };
const page = <T,>(data: T[]) => ({ data, total: data.length, page: 1, size: 20 });

function setUser(role = "ADMIN", permissions?: string[]) {
  vi.spyOn(AuthContext, "useAuth").mockReturnValue({
    user: { id: role === "ADMIN" ? adminId : radiologistId, first_name: "Usuario", last_name: "Prueba", email: "test@example.org", roles: [role], permissions },
    isAuthenticated: true, isLoading: false, login: vi.fn(), logout: vi.fn(), logoutAll: vi.fn(), refreshToken: vi.fn(), refetchUser: vi.fn(),
  });
}

function renderEdit(client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })) {
  return { client, ...render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/admin/patients/${patientId}`]}><Routes><Route path="/admin/patients/:patientId" element={<PatientEditPage />} /></Routes></MemoryRouter></QueryClientProvider>) };
}

function renderRadiologist(client: QueryClient) {
  return render(<QueryClientProvider client={client}><MemoryRouter><RadiologistStudyCreatePage /></MemoryRouter></QueryClientProvider>);
}

describe("UI-RAD-03.2B clinical patient authorizations", () => {
  let access: PatientRadiologistAccess | null;
  const grant = vi.fn();
  const revoke = vi.fn();
  const list = vi.fn();

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    sessionStorage.clear();
    setAuthTokens("test-access", "test-csrf");
    setUser();
    access = null;
    server.use(
      http.get("*/patients/:id", () => HttpResponse.json(patient)),
      http.get("*/patients/:id/radiologists", () => { list(); return HttpResponse.json(page(access && !access.revoked_at ? [access] : [])); }),
      http.get("*/users", ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get("role")).toBe("RADIOLOGIST");
        expect(params.get("status")).toBe("active");
        return HttpResponse.json(page([radiologist, { ...radiologist, id: adminId, roles: ["ADMIN"] }, { ...radiologist, id: accessId, status: "suspended" }]));
      }),
      http.get("*/users/:id", () => HttpResponse.json(radiologist)),
      http.put("*/patients/:patientId/radiologists/:radiologistId", async ({ request, params }) => {
        grant({ patientId: params.patientId, radiologistId: params.radiologistId });
        expect(await request.text()).toBe("");
        access = { id: accessId, patient_id: patientId, radiologist_id: radiologistId, granted_by: adminId, granted_at: timestamp, revoked_by: null, revoked_at: null };
        return HttpResponse.json({ data: access });
      }),
      http.delete("*/patients/:patientId/radiologists/:radiologistId", async ({ params, request }) => {
        revoke({ patientId: params.patientId, radiologistId: params.radiologistId });
        expect(await request.text()).toBe("");
        if (access) access = { ...access, revoked_at: timestamp, revoked_by: adminId };
        return new HttpResponse(null, { status: 204 });
      }),
      http.get("*/studies/eligible-patients", () => HttpResponse.json(page(access && !access.revoked_at ? [patient] : [])))
    );
  });

  async function openManagement() {
    fireEvent.click(await screen.findByRole("button", { name: "Gestionar autorizaciones" }));
    await screen.findByRole("option", { name: /Ana Radióloga/ });
  }

  it("grants access from the patient dossier and makes the authorized patient eligible for the radiologist", async () => {
    const { client, unmount } = renderEdit();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await openManagement();
    expect(screen.getAllByRole("option", { name: /Ana Radióloga/ })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Radiólogo activo"), { target: { value: radiologistId } });
    fireEvent.click(screen.getByRole("button", { name: "Conceder acceso" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("PAT-TEST");
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar autorización" }));
    expect(await screen.findByText(/Acceso clínico concedido correctamente/)).toBeInTheDocument();
    expect(grant).toHaveBeenCalledTimes(1);
    expect(grant).toHaveBeenCalledWith({ patientId, radiologistId });
    expect(await screen.findByText("Vigente")).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["studies", "RADIOLOGIST"] });
    unmount();
    setUser("RADIOLOGIST", ["studies:create", "studies:read"]);
    renderRadiologist(client);
    expect(await screen.findByRole("option", { name: /Paciente Prueba/ })).toBeInTheDocument();
  });

  it("cancels confirmation and revokes a granted authorization using DELETE without a body", async () => {
    access = { id: accessId, patient_id: patientId, radiologist_id: radiologistId, granted_by: adminId, granted_at: timestamp, revoked_by: null, revoked_at: null };
    const { client, unmount } = renderEdit();
    await openManagement();
    fireEvent.change(screen.getByLabelText("Radiólogo activo"), { target: { value: radiologistId } });
    expect(screen.getByRole("button", { name: "Conceder acceso" })).toBeDisabled();
    fireEvent.click(await screen.findByRole("button", { name: "Revocar acceso" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(revoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Revocar acceso" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar revocación" }));
    expect(await screen.findByText("Acceso clínico revocado correctamente.")).toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith({ patientId, radiologistId });
    expect(screen.queryByRole("button", { name: "Revocar acceso" })).not.toBeInTheDocument();
    unmount();
    setUser("RADIOLOGIST", ["studies:create", "studies:read"]);
    renderRadiologist(client);
    expect(await screen.findByText(/No hay pacientes autorizados/)).toBeInTheDocument();
  });

  it("blocks clinical authorization management for radiologists", async () => {
    setUser("RADIOLOGIST");
    renderEdit();
    expect(await screen.findByText(/Acceso restringido/)).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Gestionar autorizaciones" })).not.toBeInTheDocument();
  });

  it("handles authorization API denial without exposing grant controls or user directory", async () => {
    const users = vi.fn();
    server.use(http.get("*/patients/:id/radiologists", () => HttpResponse.json({}, { status: 403 })), http.get("*/users", () => { users(); return HttpResponse.json(page([])); }));
    renderEdit();
    fireEvent.click(await screen.findByRole("button", { name: "Gestionar autorizaciones" }));
    expect(await screen.findByText(/No tienes autorización/)).toBeInTheDocument();
    expect(users).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Conceder acceso" })).not.toBeInTheDocument();
  });

  it("does not offer new grants for inactive patients or query the radiologist directory", async () => {
    const users = vi.fn();
    server.use(http.get("*/patients/:id", () => HttpResponse.json({ ...patient, status: "inactive" })), http.get("*/users", () => { users(); return HttpResponse.json(page([])); }));
    renderEdit();
    fireEvent.click(await screen.findByRole("button", { name: "Gestionar autorizaciones" }));
    expect(await screen.findByText(/El paciente debe estar activo/)).toBeInTheDocument();
    expect(await screen.findByText(/No hay autorizaciones registradas/)).toBeInTheDocument();
    expect(users).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Conceder acceso" })).not.toBeInTheDocument();
  });

  it("shows a grant failure and refreshes the list without falsely confirming success", async () => {
    server.use(http.put("*/patients/:patientId/radiologists/:radiologistId", () => HttpResponse.json({}, { status: 403 })));
    renderEdit();
    await openManagement();
    fireEvent.change(screen.getByLabelText("Radiólogo activo"), { target: { value: radiologistId } });
    fireEvent.click(screen.getByRole("button", { name: "Conceder acceso" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar autorización" }));
    expect(await screen.findByText(/Tu cuenta no tiene permiso/)).toBeInTheDocument();
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(1));
    expect(screen.queryByText(/Acceso clínico concedido correctamente/)).not.toBeInTheDocument();
  });
});
