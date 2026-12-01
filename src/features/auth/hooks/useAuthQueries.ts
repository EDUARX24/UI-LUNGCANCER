import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authService } from "../services/auth.service";

export const authQueryKeys = {
  all: ["auth"] as const,
  currentUser: () => ["authUser"] as const,
  sessionProfile: () => [...authQueryKeys.all, "sessionProfile"] as const,
  sessions: () => [...authQueryKeys.all, "sessions"] as const,
  health: () => [...authQueryKeys.all, "health"] as const,
  readiness: () => [...authQueryKeys.all, "readiness"] as const,
};

export function useSessionProfileQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: authQueryKeys.sessionProfile(),
    queryFn: () => authService.getCurrentUser(),
    enabled: options?.enabled ?? true,
    retry: false,
  });
}

export function useAuthSessionsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: authQueryKeys.sessions(),
    queryFn: () => authService.listSessions(),
    enabled: options?.enabled ?? true,
  });
}

export function useApiHealthQuery(options?: { staleTime?: number }) {
  return useQuery({
    queryKey: authQueryKeys.health(),
    queryFn: () => authService.checkHealth(),
    retry: false,
    ...(options?.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
  });
}

export function useApiReadinessQuery(options?: { staleTime?: number; enabled?: boolean }) {
  return useQuery({
    queryKey: authQueryKeys.readiness(),
    queryFn: () => authService.checkReadiness(),
    retry: false,
    ...(options?.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
    ...(options?.enabled !== undefined ? { enabled: options.enabled } : {}),
  });
}

export function useRefreshTokenMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authService.refreshToken(),
    onSuccess: (tokens) => {
      if (tokens.access_token) {
        queryClient.invalidateQueries({ queryKey: authQueryKeys.currentUser() });
        queryClient.invalidateQueries({ queryKey: authQueryKeys.sessionProfile() });
        queryClient.invalidateQueries({ queryKey: authQueryKeys.sessions() });
      }
    },
  });
}

export function useRevokeSessionMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (sessionId: string) => authService.revokeSession(sessionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: authQueryKeys.sessions() });
    },
  });
}
