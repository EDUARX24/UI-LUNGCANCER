import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
};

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
