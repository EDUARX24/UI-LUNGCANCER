import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/context/AuthContext";
import { adminQueryKeys } from "@/features/admin/hooks/useAdmin";
import { patientsService } from "../services/patients.service";
import type {
  ListPatientsParams,
  PatientCreateRequest,
  PatientLinkRequest,
  PatientStatusRequest,
  PatientUpdateRequest,
} from "../types";

export const patientQueryKeys = {
  all: ["patients"] as const,
  lists: () => [...patientQueryKeys.all, "list"] as const,
  list: (params: ListPatientsParams = {}) => [...patientQueryKeys.lists(), params] as const,
  details: () => [...patientQueryKeys.all, "detail"] as const,
  detail: (patientId: string) => [...patientQueryKeys.details(), patientId] as const,
  me: () => [...patientQueryKeys.all, "me"] as const,
  radiologists: (patientId: string) => [...patientQueryKeys.detail(patientId), "radiologists"] as const,
};

export function usePatientRadiologistsQuery(patientId: string, page: number, size: number, enabled: boolean) {
  const { user, isAuthenticated } = useAuth();
  const allowed = enabled && isAuthenticated && Boolean(user?.roles.includes("ADMIN"));
  return useQuery({
    queryKey: [...patientQueryKeys.radiologists(patientId), user?.id, page, size],
    queryFn: allowed ? ({ signal }) => patientsService.listPatientRadiologists(patientId, page, size, signal) : skipToken,
    retry: false,
  });
}

export function usePatientRadiologistAccessMutation(patientId: string) {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ radiologistId, action }: { radiologistId: string; action: "grant" | "revoke" }) => {
      if (!isAuthenticated || !user?.roles.includes("ADMIN")) throw new Error("Acceso restringido.");
      if (action === "grant") {
        const access = await patientsService.grantPatientRadiologist(patientId, radiologistId);
        if (!access || access.patient_id !== patientId || access.radiologist_id !== radiologistId || access.revoked_at !== null) {
          throw new Error("No se pudo confirmar la autorización.");
        }
      } else {
        await patientsService.revokePatientRadiologist(patientId, radiologistId);
      }
    },
    retry: false,
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: patientQueryKeys.radiologists(patientId) }),
        queryClient.invalidateQueries({ queryKey: ["studies", "RADIOLOGIST"] }),
        queryClient.invalidateQueries({ queryKey: adminQueryKeys.audit() }),
      ]);
    },
  });
}

export function usePatientsListQuery(
  params: ListPatientsParams = {},
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: patientQueryKeys.list(params),
    queryFn: () => patientsService.listPatients(params),
    enabled: options?.enabled ?? true,
  });
}

export function usePatientDetailQuery(
  patientId: string,
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: patientQueryKeys.detail(patientId),
    queryFn: () => patientsService.getPatient(patientId),
    enabled: Boolean(patientId) && (options?.enabled ?? true),
  });
}

export function useMyPatientQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: patientQueryKeys.me(),
    queryFn: () => patientsService.getMyPatient(),
    enabled: options?.enabled ?? true,
  });
}

export function useCreatePatientMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: PatientCreateRequest) => patientsService.createPatient(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.lists() });
    },
  });
}

export function useUpdatePatientMutation(patientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: PatientUpdateRequest) =>
      patientsService.updatePatient(patientId, payload),
    onSuccess: () => {
      // Invalidate instead of setQueryData so sensitive fields are refetched if authorized
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.detail(patientId) });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.lists() });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.me() });
    },
  });
}

export function useUpdatePatientStatusMutation(patientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: PatientStatusRequest) =>
      patientsService.updatePatientStatus(patientId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.detail(patientId) });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.lists() });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.me() });
    },
  });
}

export function useLinkPatientUserMutation(patientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: PatientLinkRequest) =>
      patientsService.linkPatientUser(patientId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.detail(patientId) });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.lists() });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.me() });
    },
  });
}

export function useUnlinkPatientUserMutation(patientId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => patientsService.unlinkPatientUser(patientId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.detail(patientId) });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.lists() });
      queryClient.invalidateQueries({ queryKey: patientQueryKeys.me() });
    },
  });
}
