import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

export const profilePhotoQueryKeys = {
  all: ["profile", "photo"] as const,
  byUser: (userId: string | null) =>
    [...profilePhotoQueryKeys.all, userId ?? "anonymous"] as const,
};

export interface UseProfilePhotoOptions {
  enabled?: boolean;
  userId?: string | null;
  pauseProactiveRenewal?: boolean;
}

export interface UseProfilePhotoMutationOptions {
  userId?: string | null;
}

interface ImageRecoveryState {
  userId: string | null;
  photoVersion: string | null;
  attempts: number;
  failedUrl: string | null;
  exhausted: boolean;
}

const INITIAL_IMAGE_RECOVERY_STATE: ImageRecoveryState = {
  userId: null,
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

/**
 * Low-level React Query hook for fetching the current user's presigned profile photo URL.
 * Proactively schedules background renewal before `expires_at` and refreshes on focus only if near expiry.
 */
export function useProfilePhotoQuery(options?: UseProfilePhotoOptions) {
  const queryClient = useQueryClient();
  const { userId, isAuthActive } = useResolvedProfileUserId(options?.userId);
  const isEnabled = (options?.enabled ?? true) && isAuthActive && Boolean(userId);
  const pauseRenewalRef = useRef(Boolean(options?.pauseProactiveRenewal));
  pauseRenewalRef.current = Boolean(options?.pauseProactiveRenewal);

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

  return useQuery<ProfilePhotoDownloadData | null>({
    queryKey: profilePhotoQueryKeys.byUser(userId),
    queryFn: () => profilePhotoService.getProfilePhoto(),
    enabled: isEnabled,
    retry: false,
    staleTime: (query) =>
      computeProfilePhotoStaleTimeMs(query.state.data, query.state.dataUpdatedAt),
    refetchInterval: (query) => {
      if (!isEnabled || pauseRenewalRef.current) return false;
      if (query.state.status === "error") return false;
      return computeProfilePhotoRefreshDelayMs(query.state.data);
    },
    refetchOnWindowFocus: (query) => {
      if (!isEnabled || pauseRenewalRef.current) return false;
      if (query.state.status === "error") return false;
      if (!query.state.data) return false;
      return isProfilePhotoNearExpiry(query.state.data);
    },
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
        await queryClient.invalidateQueries({
          queryKey: profilePhotoQueryKeys.byUser(userId),
        });
        return;
      }
      await queryClient.invalidateQueries({
        queryKey: profilePhotoQueryKeys.all,
      });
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
        await queryClient.invalidateQueries({
          queryKey: profilePhotoQueryKeys.byUser(userId),
        });
        return;
      }
      queryClient.setQueriesData({ queryKey: profilePhotoQueryKeys.all }, null);
      await queryClient.invalidateQueries({
        queryKey: profilePhotoQueryKeys.all,
      });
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

  const [recoveryState, setRecoveryState] = useState<ImageRecoveryState>(
    INITIAL_IMAGE_RECOVERY_STATE
  );
  const isRecoveringRef = useRef(false);

  const query = useProfilePhotoQuery({
    enabled: options?.enabled,
    userId: options?.userId,
    pauseProactiveRenewal: recoveryState.exhausted || options?.pauseProactiveRenewal,
  });

  const uploadMutation = useUploadProfilePhotoMutation({ userId: options?.userId });
  const deleteMutation = useDeleteProfilePhotoMutation({ userId: options?.userId });

  const currentPhoto = isEnabled ? (query.data ?? null) : null;
  const currentVersion = resolvePhotoVersion(currentPhoto);

  // Reset error recovery when user logs out, switches account, removes photo, or uploads a new version
  useEffect(() => {
    setRecoveryState((prev) => {
      if (!isEnabled || !currentVersion) {
        return prev.photoVersion === null && prev.userId === null && !prev.exhausted && prev.attempts === 0
          ? prev
          : INITIAL_IMAGE_RECOVERY_STATE;
      }
      if (prev.userId !== userId || (prev.photoVersion && prev.photoVersion !== currentVersion)) {
        return {
          ...INITIAL_IMAGE_RECOVERY_STATE,
          userId,
        };
      }
      return prev;
    });
  }, [isEnabled, userId, currentVersion]);

  const hasImageError =
    Boolean(currentPhoto?.url) &&
    recoveryState.exhausted &&
    recoveryState.userId === userId &&
    recoveryState.photoVersion === currentVersion;

  const photoUrl = !isEnabled || hasImageError ? null : (currentPhoto?.url ?? null);

  const onImageLoad = useCallback(() => {
    isRecoveringRef.current = false;
    setRecoveryState((prev) =>
      prev.attempts === 0 && !prev.exhausted
        ? prev
        : { ...INITIAL_IMAGE_RECOVERY_STATE, userId }
    );
  }, [userId]);

  const onImageError = useCallback(async () => {
    if (!isEnabled || !currentPhoto?.url || isRecoveringRef.current) {
      return;
    }

    const version = resolvePhotoVersion(currentPhoto);

    // Never retry once recovery attempts for this photo version are exhausted
    if (
      recoveryState.userId === userId &&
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
      userId,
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
          userId,
          photoVersion: version,
          attempts: 1,
          failedUrl,
          exhausted: true,
        });
      }
    } catch {
      setRecoveryState({
        userId,
        photoVersion: version,
        attempts: 1,
        failedUrl,
        exhausted: true,
      });
    } finally {
      isRecoveringRef.current = false;
    }
  }, [isEnabled, userId, currentPhoto, recoveryState, query]);

  const refreshPhoto = useCallback(async () => {
    if (!isEnabled) return;
    isRecoveringRef.current = false;
    setRecoveryState(INITIAL_IMAGE_RECOVERY_STATE);
    await query.refetch();
  }, [isEnabled, query]);

  const uploadPhoto = useCallback(
    async (file: File | Blob): Promise<ProfilePhotoMutationData> => {
      setRecoveryState(INITIAL_IMAGE_RECOVERY_STATE);
      return uploadMutation.mutateAsync(file);
    },
    [uploadMutation]
  );

  const deletePhoto = useCallback(async (): Promise<void> => {
    setRecoveryState(INITIAL_IMAGE_RECOVERY_STATE);
    await deleteMutation.mutateAsync();
  }, [deleteMutation]);

  const resetMutationErrors = useCallback(() => {
    uploadMutation.reset();
    deleteMutation.reset();
  }, [uploadMutation, deleteMutation]);

  const queryError: ProfilePhotoError | null = useMemo(
    () =>
      query.isError
        ? classifyProfilePhotoError(query.error, "No se pudo obtener la fotografía de perfil.")
        : null,
    [query.isError, query.error]
  );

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
    photo: currentPhoto,
    photoUrl,
    hasPhoto: Boolean(photoUrl),
    isLoading: isEnabled ? query.isLoading : false,
    isFetching: isEnabled ? query.isFetching : false,
    isError: isEnabled ? query.isError : false,
    error: isEnabled ? queryError : null,
    rawError: isEnabled ? query.error : null,
    hasImageError,
    isUploading: uploadMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isMutating: uploadMutation.isPending || deleteMutation.isPending,
    uploadError,
    deleteError,
    uploadPhoto,
    deletePhoto,
    refreshPhoto,
    onImageLoad,
    onImageError,
    resetMutationErrors,
  };
}
