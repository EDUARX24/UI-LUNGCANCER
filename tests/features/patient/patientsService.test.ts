import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { server } from "../../mocks/server";
import { setAuthTokens } from "@/lib/api/client";
import { extractApiError } from "@/lib/api/errors";
import { patientsService } from "@/features/patient/services/patients.service";
import { isSensitivePatientResponse } from "@/features/patient/types";
import {
  patientQueryKeys,
  useCreatePatientMutation,
  useLinkPatientUserMutation,
  useMyPatientQuery,
  usePatientDetailQuery,
  usePatientsListQuery,
  useUnlinkPatientUserMutation,
  useUpdatePatientMutation,
  useUpdatePatientStatusMutation,
} from "@/features/patient/hooks/usePatients";

function createQueryWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: queryClient }, children);
  }

  return { Wrapper, queryClient };
}

describe("patientsService and TanStack Query integration", () => {
  beforeEach(() => {
    sessionStorage.clear();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
  });

  it("lists paginated patients and filters without exposing sensitive or research_code fields", async () => {
    const all = await patientsService.listPatients({ page: 1, size: 10 });
    expect(all.total).toBe(2);
    expect(all.page).toBe(1);
    expect(all.size).toBe(10);
    expect(all.data[0].patient_code).toBe("PAT-000001");
    expect("identification_number" in all.data[0]).toBe(false);
    expect("identification_type" in all.data[0]).toBe(false);
    expect("research_code" in all.data[0]).toBe(false);

    const filtered = await patientsService.listPatients({
      status: "inactive",
      search: "Roberto",
    });
    expect(filtered.total).toBe(1);
    expect(filtered.data[0].id).toBe("pat-2222-2222-2222-222222222222");
  });

  it("creates a patient returning PatientPublicResponse and handles 409 / 422 errors", async () => {
    const created = await patientsService.createPatient({
      first_name: "Lucía",
      last_name: "Méndez",
      birth_date: "1982-06-15",
      sex: "female",
      identification_type: "dni",
      identification_number: "44556677B",
    });

    expect(created.id).toBe("pat-3333-3333-3333-333333333333");
    expect(created.patient_code).toBe("PAT-000003");
    expect(created.status).toBe("active");
    expect("identification_number" in created).toBe(false);
    expect("research_code" in created).toBe(false);

    await expect(
      patientsService.createPatient({
        first_name: "Duplicado",
        last_name: "Documento",
        identification_type: "dni",
        identification_number: "99999999Z",
      })
    ).rejects.toSatisfy((err: unknown) => {
      const parsed = extractApiError(err);
      return parsed.status === 409 && parsed.code === "RESOURCE_CONFLICT";
    });

    await expect(
      patientsService.createPatient({
        first_name: "Incompleto",
        last_name: "Documento",
        identification_type: "dni",
      })
    ).rejects.toSatisfy((err: unknown) => {
      const parsed = extractApiError(err);
      return parsed.status === 422 && parsed.code === "VALIDATION_ERROR";
    });
  });

  it("fetches own patient profile via GET /patients/me without sensitive or research_code fields", async () => {
    const me = await patientsService.getMyPatient();
    expect(me.id).toBe("pat-1111-1111-1111-111111111111");
    expect(me.patient_code).toBe("PAT-000001");
    expect("identification_number" in me).toBe(false);
    expect("research_code" in me).toBe(false);
  });

  it("distinguishes public and sensitive responses in GET /patients/{patient_id}", async () => {
    const sensitive = await patientsService.getPatient("pat-1111-1111-1111-111111111111");
    expect(isSensitivePatientResponse(sensitive)).toBe(true);
    if (isSensitivePatientResponse(sensitive)) {
      expect(sensitive.identification_type).toBe("dni");
      expect(sensitive.identification_number).toBe("12345678A");
    }
    expect("research_code" in sensitive).toBe(false);

    setAuthTokens("no-sensitive-token", "mock-csrf-token-111");
    const publicOnly = await patientsService.getPatient("pat-1111-1111-1111-111111111111");
    expect(isSensitivePatientResponse(publicOnly)).toBe(false);
    expect("identification_number" in publicOnly).toBe(false);
    expect("research_code" in publicOnly).toBe(false);
  });

  it("handles 403 Forbidden and 404 Not Found error payloads properly", async () => {
    server.use(
      http.get("*/patients", () =>
        HttpResponse.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "No tienes permisos para realizar esta acción.",
            },
          },
          { status: 403 }
        )
      )
    );

    await expect(patientsService.listPatients()).rejects.toSatisfy((err: unknown) => {
      const parsed = extractApiError(err);
      return parsed.status === 403 && parsed.code === "FORBIDDEN";
    });

    await expect(patientsService.getPatient("missing-patient-id")).rejects.toSatisfy(
      (err: unknown) => {
        const parsed = extractApiError(err);
        return parsed.status === 404 && parsed.code === "RESOURCE_NOT_FOUND";
      }
    );
  });

  it("updates patient fields, updates status, and links/unlinks user account", async () => {
    const updated = await patientsService.updatePatient("pat-1111-1111-1111-111111111111", {
      first_name: "Alejandra María",
    });
    expect(updated.first_name).toBe("Alejandra María");

    const archived = await patientsService.updatePatientStatus(
      "pat-1111-1111-1111-111111111111",
      { status: "archived" }
    );
    expect(archived.status).toBe("archived");

    const linked = await patientsService.linkPatientUser("pat-2222-2222-2222-222222222222", {
      user_id: "33333333-3333-3333-3333-333333333333",
    });
    expect(linked.user_id).toBe("33333333-3333-3333-3333-333333333333");

    await expect(
      patientsService.linkPatientUser("pat-2222-2222-2222-222222222222", {
        user_id: "inactive-user-id",
      })
    ).rejects.toSatisfy((err: unknown) => {
      const parsed = extractApiError(err);
      return parsed.status === 403 && parsed.code === "ACCOUNT_INACTIVE";
    });

    const unlinked = await patientsService.unlinkPatientUser("pat-1111-1111-1111-111111111111");
    expect(unlinked.user_id).toBeNull();

    await expect(patientsService.unlinkPatientUser("pat-unlinked")).rejects.toSatisfy(
      (err: unknown) => {
        const parsed = extractApiError(err);
        return parsed.status === 409 && parsed.code === "RESOURCE_CONFLICT";
      }
    );
  });

  it("integrates queries and mutations with TanStack Query and invalidates caches", async () => {
    const { Wrapper, queryClient } = createQueryWrapper();
    const patientId = "pat-1111-1111-1111-111111111111";

    const { result: listHook } = renderHook(
      () => usePatientsListQuery({ page: 1, size: 20 }),
      { wrapper: Wrapper }
    );
    const { result: detailHook } = renderHook(() => usePatientDetailQuery(patientId), {
      wrapper: Wrapper,
    });
    const { result: meHook } = renderHook(() => useMyPatientQuery(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(listHook.current.isSuccess).toBe(true);
      expect(detailHook.current.isSuccess).toBe(true);
      expect(meHook.current.isSuccess).toBe(true);
    });

    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result: createMut } = renderHook(() => useCreatePatientMutation(), {
      wrapper: Wrapper,
    });
    const { result: updateMut } = renderHook(() => useUpdatePatientMutation(patientId), {
      wrapper: Wrapper,
    });
    const { result: statusMut } = renderHook(() => useUpdatePatientStatusMutation(patientId), {
      wrapper: Wrapper,
    });
    const { result: linkMut } = renderHook(() => useLinkPatientUserMutation(patientId), {
      wrapper: Wrapper,
    });
    const { result: unlinkMut } = renderHook(() => useUnlinkPatientUserMutation(patientId), {
      wrapper: Wrapper,
    });

    await act(async () => {
      await createMut.current.mutateAsync({ first_name: "Eva", last_name: "Solís" });
      await updateMut.current.mutateAsync({ last_name: "Larios Vega" });
      await statusMut.current.mutateAsync({ status: "inactive" });
      await linkMut.current.mutateAsync({ user_id: "44444444-4444-4444-4444-444444444444" });
      await unlinkMut.current.mutateAsync();
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.lists() });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: patientQueryKeys.detail(patientId),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: patientQueryKeys.me() });
  });
});
