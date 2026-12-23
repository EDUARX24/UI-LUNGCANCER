import { skipToken, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/context/AuthContext";
import type { UserProfile } from "@/features/auth/types";
import { studiesService } from "../services/studies.service";
import type { StudyListParams, StudyPageParams, StudyView } from "../types";

export class StudyScopeError extends Error {
  constructor() {
    super("El recurso no está disponible en tu asignación actual.");
  }
}

export function canReadStudies(user: UserProfile | null, role: "RADIOLOGIST" | "PATIENT") {
  return Boolean(user?.id && user.roles.includes(role) &&
    (!Array.isArray(user.permissions) || user.permissions.includes("studies:read")));
}

export function canCreateStudy(user: UserProfile | null) {
  return Boolean(user?.id && user.roles.includes("RADIOLOGIST") &&
    (!Array.isArray(user.permissions) || user.permissions.includes("studies:create")));
}

export function canUpdateStudy(user: UserProfile | null, study?: StudyView) {
  return Boolean(canReadStudies(user, "RADIOLOGIST") &&
    (!Array.isArray(user?.permissions) || user.permissions.includes("studies:update")) &&
    study?.status === "active" && study.assigned_radiologist_id === user?.id);
}

export function useEligiblePatientsQuery(params: StudyPageParams, enabled: boolean) {
  const { user, isAuthenticated } = useAuth();
  const allowed = isAuthenticated && canCreateStudy(user) && enabled;
  return useQuery({
    ...readOptions,
    // Native select menus may trigger window focus changes while choosing an option.
    refetchOnWindowFocus: false,
    queryKey: ["studies", "RADIOLOGIST", user?.id, user?.roles, allowed, "eligible-patients", params],
    queryFn: allowed ? ({ signal }) => studiesService.listEligiblePatients(params, signal) : skipToken,
  });
}

export function isStudyId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

const readOptions = {
  staleTime: 0,
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: true,
} as const;

function useStudySubject(role: "RADIOLOGIST" | "PATIENT") {
  const { user, isAuthenticated } = useAuth();
  const allowed = isAuthenticated && canReadStudies(user, role);
  return { user, allowed, key: ["studies", role, user?.id, user?.roles, allowed] as const };
}

export function useAssignedStudiesQuery(params: Omit<StudyListParams, "assigned_radiologist_id"> = {}) {
  const { user, allowed, key } = useStudySubject("RADIOLOGIST");
  // The clinical endpoint is scoped by the server for RADIOLOGIST. ADMIN has
  // broader scope, so restrict multirole accounts to their own assignment here.
  const filters = {
    ...params,
    assigned_radiologist_id: user?.roles.includes("ADMIN") ? user.id : undefined,
  };
  return useQuery({
    ...readOptions,
    queryKey: [...key, "list", filters],
    queryFn: allowed ? async ({ signal }) => {
      const result = await studiesService.listStudies(filters, signal);
      if (result.data.some((study) => study.assigned_radiologist_id !== user?.id)) {
        throw new StudyScopeError();
      }
      return result;
    } : skipToken,
  });
}

export function useAssignedStudyQuery(studyId: string) {
  const { user, allowed, key } = useStudySubject("RADIOLOGIST");
  return useQuery({
    ...readOptions,
    queryKey: [...key, "detail", studyId],
    queryFn: allowed && isStudyId(studyId) ? async ({ signal }) => {
      const study = await studiesService.getStudy(studyId, signal);
      if (study.id !== studyId || study.assigned_radiologist_id !== user?.id) {
        throw new StudyScopeError();
      }
      return study;
    } : skipToken,
  });
}

export function useStudySeriesQuery(studyId: string, study: StudyView | undefined, params: StudyPageParams = {}) {
  const { user, allowed, key } = useStudySubject("RADIOLOGIST");
  const queryKey = [...key, "detail", studyId, "series", params] as const;
  const query = useQuery({
    ...readOptions,
    queryKey,
    queryFn: allowed && study && study.id === studyId && isStudyId(studyId) && study.assigned_radiologist_id === user?.id
      ? async ({ signal }) => {
        if (user.roles.includes("ADMIN")) {
          const current = await studiesService.getStudy(study.id, signal);
          if (current.id !== study.id || current.assigned_radiologist_id !== user.id) {
            throw new StudyScopeError();
          }
        }
        const result = await studiesService.listSeries(study.id, params, signal);
        if (result.data.some((series) => series.study_id !== study.id)) {
          throw new StudyScopeError();
        }
        return result;
      } : skipToken,
  });
  return { ...query, queryKey };
}

export function useMyStudiesQuery(params: StudyPageParams = {}) {
  const { allowed, key } = useStudySubject("PATIENT");
  return useQuery({
    ...readOptions,
    queryKey: [...key, "list", params],
    queryFn: allowed ? ({ signal }) => studiesService.listMyStudies(params, signal) : skipToken,
  });
}

export function useMyStudyQuery(studyId: string) {
  const { allowed, key } = useStudySubject("PATIENT");
  return useQuery({
    ...readOptions,
    queryKey: [...key, "detail", studyId],
    queryFn: allowed && isStudyId(studyId)
      ? ({ signal }) => studiesService.getMyStudy(studyId, signal) : skipToken,
  });
}
