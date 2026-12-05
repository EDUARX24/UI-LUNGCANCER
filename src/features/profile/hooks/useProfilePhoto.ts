import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useAuth } from "@/features/auth/context/AuthContext";
import { profilePhotoService } from "../services/profilePhoto.service";
import type {
  ProfilePhotoDownloadData,
  ProfilePhotoError,
  ProfilePhotoMutationData,
} from "../types";
import {
  PROFILE_PHOTO_MAX_IMAGE_RECOVERY_ATTEMPTS,
  classifyProfilePhotoError,
  computeProfilePhotoRefreshDelayMs,
  computeProfilePhotoStaleTimeMs,
  isProfilePhotoNearExpiry,
} from "../utils/profilePhoto.utils";

export type ProfilePhotoEntityKind = "user" | "patient";

export const profilePhotoQueryKeys = {
  all: ["profile", "photo"] as const,
  byUser: (userId: string | null) =>
    [...profilePhotoQueryKeys.all, userId ?? "anonymous"] as const,
  byTarget: (kind: ProfilePhotoEntityKind, id: string | null) =>
    [...profilePhotoQueryKeys.all, kind, id ?? "anonymous"] as const,
};

export interface UseProfilePhotoOptions {
  enabled?: boolean;
  userId?: string | null;
  pauseProactiveRenewal?: boolean;
}

export interface UseProfilePhotoMutationOptions {
  userId?: string | null;
}

export interface UseEntityProfilePhotoOptions {
  kind: ProfilePhotoEntityKind;
  id: string | null | undefined;
  hasProfilePhoto?: boolean;
  enabled?: boolean;
  pauseProactiveRenewal?: boolean;
}

interface ImageRecoveryState {
  identityKey: string | null;
  photoVersion: string | null;
  attempts: number;
  failedUrl: string | null;
  exhausted: boolean;
}

const INITIAL_IMAGE_RECOVERY_STATE: ImageRecoveryState = {
  identityKey: null,
  photoVersion: null,
  attempts: 0,
  failedUrl: null,
  exhausted: false,
};

function resolvePhotoVersion(photo: ProfilePhotoDownloadData | null | undefined): string | null {
  if (!photo) return null;
  return photo.updated_at || photo.url;
}

function useResolvedProfileUserId(explicitUserId?: string | null): {
  userId: string | null;
  isAuthActive: boolean;
} {
  const { user, isAuthenticated } = useAuth();
  if (explicitUserId !== undefined) {
    return {
      userId: explicitUserId,
      isAuthActive: Boolean(explicitUserId),
    };
  }
  return {
    userId: user?.id ?? null,
    isAuthActive: isAuthenticated && Boolean(user?.id),
  };
}

function usePresignedPhotoQuery(options: {
  queryKey: QueryKey;
  queryFn: () => Promise<ProfilePhotoDownloadData | null>;
  enabled: boolean;
  pauseProactiveRenewal?: boolean;
}) {
  const { queryKey, queryFn, enabled, pauseProactiveRenewal } = options;
  const pauseRenewalRef = useRef(Boolean(pauseProactiveRenewal));
  pauseRenewalRef.current = Boolean(pauseProactiveRenewal);

  return useQuery<ProfilePhotoDownloadData | null>({
    queryKey,
    queryFn,
    enabled,
    retry: false,
    staleTime: (query) =>
      computeProfilePhotoStaleTimeMs(query.state.data, query.state.dataUpdatedAt),
    refetchInterval: (query) => {
      if (!enabled || pauseRenewalRef.current) return false;
      if (query.state.status === "error") return false;
      return computeProfilePhotoRefreshDelayMs(query.state.data);
    },
    refetchOnWindowFocus: (query) => {
      if (!enabled || pauseRenewalRef.current) return false;
      if (query.state.status === "error") return false;
      if (!query.state.data) return false;
      return isProfilePhotoNearExpiry(query.state.data);
    },
  });
}

function useBoundedImageRecovery(options: {
  identityKey: string | null;
  isEnabled: boolean;
  query: UseQueryResult<ProfilePhotoDownloadData | null>;
}) {
  const { identityKey, isEnabled, query } = options;
  const [recoveryState, setRecoveryState] = useState<ImageRecoveryState>(
    INITIAL_IMAGE_RECOVERY_STATE
  );
  const isRecoveringRef = useRef(false);

  const currentPhoto = isEnabled ? (query.data ?? null) : null;
  const currentVersion = resolvePhotoVersion(currentPhoto);

  // Reset error recovery when identity changes, photo is cleared, or a new version arrives
  useEffect(() => {
    setRecoveryState((prev) => {
      if (!isEnabled || !currentVersion) {
        return prev.photoVersion === null &&
          prev.identityKey === null &&
          !prev.exhausted &&
          prev.attempts === 0
          ? prev
          : INITIAL_IMAGE_RECOVERY_STATE;
      }
      if (
        prev.identityKey !== identityKey ||
        (prev.photoVersion && prev.photoVersion !== currentVersion)
      ) {
        return {
          ...INITIAL_IMAGE_RECOVERY_STATE,
          identityKey,
        };
      }
      return prev;
    });
  }, [isEnabled, identityKey, currentVersion]);

  const hasImageError =
    Boolean(currentPhoto?.url) &&
    recoveryState.exhausted &&
    recoveryState.identityKey === identityKey &&
    recoveryState.photoVersion === currentVersion;

  const photoUrl = !isEnabled || hasImageError ? null : (currentPhoto?.url ?? null);

  const onImageLoad = useCallback(() => {
    isRecoveringRef.current = false;
    setRecoveryState((prev) =>
      prev.attempts === 0 && !prev.exhausted
        ? prev
        : { ...INITIAL_IMAGE_RECOVERY_STATE, identityKey }
    );
  }, [identityKey]);

  const onImageError = useCallback(async () => {
    if (!isEnabled || !currentPhoto?.url || isRecoveringRef.current) {
      return;
    }

    const version = resolvePhotoVersion(currentPhoto);

    // Never retry once recovery attempts for this photo version are exhausted
    if (
      recoveryState.identityKey === identityKey &&
      recoveryState.photoVersion === version &&
      (recoveryState.exhausted ||
        recoveryState.attempts >= PROFILE_PHOTO_MAX_IMAGE_RECOVERY_ATTEMPTS)
    ) {
      if (!recoveryState.exhausted) {
        setRecoveryState((prev) => ({ ...prev, exhausted: true }));
      }
      return;
    }

    const failedUrl = currentPhoto.url;
    isRecoveringRef.current = true;
    setRecoveryState({
      identityKey,
      photoVersion: version,
      attempts: 1,
      failedUrl,
      exhausted: false,
    });

    try {
      const result = await query.refetch();
      const nextUrl = result.data?.url ?? null;

      // If refresh failed, photo no longer exists, or returned the exact same broken URL -> stop immediately
      if (result.isError || !nextUrl || nextUrl === failedUrl) {
        setRecoveryState({
          identityKey,
          photoVersion: version,
          attempts: 1,
          failedUrl,
          exhausted: true,
        });
      }
    } catch {
      setRecoveryState({
        identityKey,
        photoVersion: version,
        attempts: 1,
        failedUrl,
        exhausted: true,
      });
    } finally {
      isRecoveringRef.current = false;
    }
  }, [isEnabled, identityKey, currentPhoto, recoveryState, query]);

  const resetRecovery = useCallback(() => {
    isRecoveringRef.current = false;
    setRecoveryState(INITIAL_IMAGE_RECOVERY_STATE);
  }, []);

  const queryError: ProfilePhotoError | null = useMemo(
    () =>
      query.isError
        ? classifyProfilePhotoError(query.error, "No se pudo obtener la fotografía de perfil.")
        : null,
    [query.isError, query.error]
  );

  return {
    currentPhoto,
    photoUrl,
    hasImageError,
    isExhausted: recoveryState.exhausted,
    onImageLoad,
    onImageError,
    resetRecovery,
    queryError,
  };
}

/**
 * Low-level React Query hook for fetching the current user's presigned profile photo URL.
 * Proactively schedules background renewal before `expires_at` and refreshes on focus only if near expiry.
 */
export function useProfilePhotoQuery(options?: UseProfilePhotoOptions) {
  const queryClient = useQueryClient();
  const { userId, isAuthActive } = useResolvedProfileUserId(options?.userId);
  const isEnabled = (options?.enabled ?? true) && isAuthActive && Boolean(userId);
  const previousUserIdRef = useRef<string | null>(userId);

  useEffect(() => {
    const previousUserId = previousUserIdRef.current;
    if (previousUserId !== userId) {
      if (previousUserId) {
        queryClient.removeQueries({
          queryKey: profilePhotoQueryKeys.byUser(previousUserId),
          exact: true,
        });
      }
      if (!userId) {
        queryClient.removeQueries({ queryKey: profilePhotoQueryKeys.all });
      }
      previousUserIdRef.current = userId;
    }
  }, [userId, queryClient]);

  return usePresignedPhotoQuery({
    queryKey: profilePhotoQueryKeys.byUser(userId),
    queryFn: () => profilePhotoService.getProfilePhoto(),
    enabled: isEnabled,
    pauseProactiveRenewal: options?.pauseProactiveRenewal,
  });
}

/**
 * Mutation hook to upload or replace the authenticated user's profile photo.
 * Invalidates profile photo queries on success so GET /users/me/profile-photo fetches the new URL.
 */
export function useUploadProfilePhotoMutation(options?: UseProfilePhotoMutationOptions) {
  const queryClient = useQueryClient();
  const { userId } = useResolvedProfileUserId(options?.userId);

  return useMutation<ProfilePhotoMutationData, unknown, File | Blob>({
    mutationFn: (file) => profilePhotoService.uploadProfilePhoto(file),
    onSuccess: async () => {
      if (userId) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: profilePhotoQueryKeys.byUser(userId),
          }),
          queryClient.invalidateQueries({
            queryKey: profilePhotoQueryKeys.byTarget("user", userId),
          }),
          queryClient.invalidateQueries({
            queryKey: [...profilePhotoQueryKeys.all, "patient"],
          }),
          queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
          queryClient.invalidateQueries({ queryKey: ["patients"] }),
        ]);
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: profilePhotoQueryKeys.all,
        }),
        queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
        queryClient.invalidateQueries({ queryKey: ["patients"] }),
      ]);
    },
  });
}

/**
 * Mutation hook to delete the authenticated user's profile photo (204)
 * and reset the cached avatar state to default immediately.
 */
export function useDeleteProfilePhotoMutation(options?: UseProfilePhotoMutationOptions) {
  const queryClient = useQueryClient();
  const { userId } = useResolvedProfileUserId(options?.userId);

  return useMutation<void, unknown, void>({
    mutationFn: () => profilePhotoService.deleteProfilePhoto(),
    onSuccess: async () => {
      if (userId) {
        queryClient.setQueryData(profilePhotoQueryKeys.byUser(userId), null);
        queryClient.setQueryData(profilePhotoQueryKeys.byTarget("user", userId), null);
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: profilePhotoQueryKeys.byUser(userId),
          }),
          queryClient.invalidateQueries({
            queryKey: profilePhotoQueryKeys.byTarget("user", userId),
          }),
          queryClient.invalidateQueries({
            queryKey: [...profilePhotoQueryKeys.all, "patient"],
          }),
          queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
          queryClient.invalidateQueries({ queryKey: ["patients"] }),
        ]);
        return;
      }
      queryClient.setQueriesData({ queryKey: profilePhotoQueryKeys.all }, null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: profilePhotoQueryKeys.all,
        }),
        queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
        queryClient.invalidateQueries({ queryKey: ["patients"] }),
      ]);
    },
  });
}

/**
 * High-level profile photo hook combining query, mutations, account-switch cleanup,
 * proactive URL renewal, and bounded image-error recovery without infinite reload loops.
 */
export function useProfilePhoto(options?: UseProfilePhotoOptions) {
  const { userId, isAuthActive } = useResolvedProfileUserId(options?.userId);
  const isEnabled = (options?.enabled ?? true) && isAuthActive && Boolean(userId);
  const [pauseForRecovery, setPauseForRecovery] = useState(false);

  const query = useProfilePhotoQuery({
    enabled: options?.enabled,
    userId: options?.userId,
    pauseProactiveRenewal: pauseForRecovery || options?.pauseProactiveRenewal,
  });

  const recovery = useBoundedImageRecovery({
    identityKey: userId,
    isEnabled,
    query,
  });

  useEffect(() => {
    setPauseForRecovery(recovery.isExhausted);
  }, [recovery.isExhausted]);

  const uploadMutation = useUploadProfilePhotoMutation({ userId: options?.userId });
  const deleteMutation = useDeleteProfilePhotoMutation({ userId: options?.userId });

  const refreshPhoto = useCallback(async () => {
    if (!isEnabled) return;
    recovery.resetRecovery();
    await query.refetch();
  }, [isEnabled, recovery, query]);

  const uploadPhoto = useCallback(
    async (file: File | Blob): Promise<ProfilePhotoMutationData> => {
      recovery.resetRecovery();
      return uploadMutation.mutateAsync(file);
    },
    [recovery, uploadMutation]
  );

  const deletePhoto = useCallback(async (): Promise<void> => {
    recovery.resetRecovery();
    await deleteMutation.mutateAsync();
  }, [recovery, deleteMutation]);

  const resetMutationErrors = useCallback(() => {
    uploadMutation.reset();
    deleteMutation.reset();
  }, [uploadMutation, deleteMutation]);

  const uploadError: ProfilePhotoError | null = useMemo(
    () =>
      uploadMutation.isError
        ? classifyProfilePhotoError(uploadMutation.error, "No se pudo subir la fotografía de perfil.")
        : null,
    [uploadMutation.isError, uploadMutation.error]
  );

  const deleteError: ProfilePhotoError | null = useMemo(
    () =>
      deleteMutation.isError
        ? classifyProfilePhotoError(deleteMutation.error, "No se pudo eliminar la fotografía de perfil.")
        : null,
    [deleteMutation.isError, deleteMutation.error]
  );

  return {
    photo: recovery.currentPhoto,
    photoUrl: recovery.photoUrl,
    hasPhoto: Boolean(recovery.photoUrl),
    isLoading: isEnabled ? query.isLoading : false,
    isFetching: isEnabled ? query.isFetching : false,
    isError: isEnabled ? query.isError : false,
    error: isEnabled ? recovery.queryError : null,
    rawError: isEnabled ? query.error : null,
    hasImageError: recovery.hasImageError,
    isUploading: uploadMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isMutating: uploadMutation.isPending || deleteMutation.isPending,
    uploadError,
    deleteError,
    uploadPhoto,
    deletePhoto,
    refreshPhoto,
    onImageLoad: recovery.onImageLoad,
    onImageError: recovery.onImageError,
    resetMutationErrors,
  };
}

/**
 * Read-only profile photo hook for viewing another user or patient dossier avatar.
 * Only executes GET /users/{id}/profile-photo or GET /patients/{id}/profile-photo
 * when `hasProfilePhoto === true`, preventing unnecessary 404 calls in directory tables.
 */
export function useEntityProfilePhoto(options: UseEntityProfilePhotoOptions) {
  const { isAuthenticated } = useAuth();
  const normalizedId = options.id?.trim() || null;
  const isEnabled =
    (options.enabled ?? true) &&
    isAuthenticated &&
    Boolean(normalizedId) &&
    options.hasProfilePhoto === true;

  const [pauseForRecovery, setPauseForRecovery] = useState(false);

  const query = usePresignedPhotoQuery({
    queryKey: profilePhotoQueryKeys.byTarget(options.kind, normalizedId),
    queryFn: () =>
      options.kind === "user"
        ? profilePhotoService.getUserProfilePhoto(normalizedId as string)
        : profilePhotoService.getPatientProfilePhoto(normalizedId as string),
    enabled: isEnabled,
    pauseProactiveRenewal: pauseForRecovery || options.pauseProactiveRenewal,
  });

  const recovery = useBoundedImageRecovery({
    identityKey: normalizedId ? `${options.kind}:${normalizedId}` : null,
    isEnabled,
    query,
  });

  useEffect(() => {
    setPauseForRecovery(recovery.isExhausted);
  }, [recovery.isExhausted]);

  return {
    photo: recovery.currentPhoto,
    photoUrl: recovery.photoUrl,
    hasPhoto: Boolean(recovery.photoUrl),
    isLoading: isEnabled ? query.isLoading : false,
    isFetching: isEnabled ? query.isFetching : false,
    isError: isEnabled ? query.isError : false,
    error: isEnabled ? recovery.queryError : null,
    hasImageError: recovery.hasImageError,
    onImageLoad: recovery.onImageLoad,
    onImageError: recovery.onImageError,
  };
}
