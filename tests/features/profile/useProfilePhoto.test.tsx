import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { server } from "../../mocks/server";
import { setAuthTokens } from "@/lib/api/client";
import * as AuthContextModule from "@/features/auth/context/AuthContext";
import type { UserProfile } from "@/features/auth/types";
import {
  profilePhotoQueryKeys,
  useProfilePhoto,
} from "@/features/profile/hooks/useProfilePhoto";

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

function mockAuthenticatedUser(user: UserProfile | null) {
  vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
    user,
    isLoading: false,
    isAuthenticated: Boolean(user),
    login: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    refreshToken: vi.fn(),
    refetchUser: vi.fn(),
  });
}

describe("useProfilePhoto (React Query, Renewal, Loop Protection & Session Cleanup)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads signed photo URL for any authenticated role and never persists it to Web Storage", async () => {
    mockAuthenticatedUser({
      id: "user-patient-1",
      email: "paciente@hospital.org",
      first_name: "Marcos",
      last_name: "Figueroa",
      roles: ["PATIENT"],
    });

    const { Wrapper } = createQueryWrapper();
    const { result } = renderHook(() => useProfilePhoto(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.hasPhoto).toBe(true);
    });

    expect(result.current.photoUrl).toContain("https://r2-private.example.com/");
    expect(result.current.hasImageError).toBe(false);
    expect(localStorage.length).toBe(0);
    expect(JSON.stringify(sessionStorage)).not.toContain("r2-private.example.com");
  });

  it("treats 404 as default avatar (photoUrl: null, isError: false)", async () => {
    mockAuthenticatedUser({
      id: "user-admin-1",
      email: "admin@hospital.org",
      first_name: "Lucía",
      last_name: "Reyes",
      roles: ["ADMIN"],
    });

    server.use(
      http.get("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Sin fotografía." }, { status: 404 })
      )
    );

    const { Wrapper } = createQueryWrapper();
    const { result } = renderHook(() => useProfilePhoto(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.photo).toBeNull();
    expect(result.current.photoUrl).toBeNull();
    expect(result.current.hasPhoto).toBe(false);
    expect(result.current.isError).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("invalidates and refetches GET after PUT upload, and resets to default avatar on DELETE", async () => {
    mockAuthenticatedUser({
      id: "user-rad-1",
      email: "doctor@hospital.org",
      first_name: "Ana",
      last_name: "Valero",
      roles: ["RADIOLOGIST"],
    });

    let hasServerPhoto = false;
    let currentVersion = 0;

    server.use(
      http.get("*/users/me/profile-photo", () => {
        if (!hasServerPhoto) {
          return HttpResponse.json({ message: "Sin foto." }, { status: 404 });
        }
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/rad-1-v${currentVersion}.webp?sig=${currentVersion}`,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: `2026-12-04T12:0${currentVersion}:00Z`,
          },
          message: "OK",
        });
      }),
      http.put("*/users/me/profile-photo", () => {
        hasServerPhoto = true;
        currentVersion += 1;
        return HttpResponse.json(
          {
            data: {
              content_type: "image/webp",
              size_bytes: 1024,
              updated_at: `2026-12-04T12:0${currentVersion}:00Z`,
            },
            message: "Creada.",
          },
          { status: 201 }
        );
      }),
      http.delete("*/users/me/profile-photo", () => {
        hasServerPhoto = false;
        return new HttpResponse(null, { status: 204 });
      })
    );

    const { Wrapper, queryClient } = createQueryWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useProfilePhoto(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.photoUrl).toBeNull();

    // Upload new photo -> PUT returns no URL -> invalidation triggers GET -> URL appears
    const file = new File([new Uint8Array(64)], "ana.webp", { type: "image/webp" });
    await act(async () => {
      await result.current.uploadPhoto(file);
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: profilePhotoQueryKeys.byUser("user-rad-1"),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["admin", "users"],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["patients"],
    });

    await waitFor(() => {
      expect(result.current.photoUrl).toContain("rad-1-v1.webp");
    });

    // Delete photo -> immediately clears to null & invalidates query
    await act(async () => {
      await result.current.deletePhoto();
    });

    await waitFor(() => {
      expect(result.current.photoUrl).toBeNull();
      expect(result.current.hasPhoto).toBe(false);
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: profilePhotoQueryKeys.byTarget("user", "user-rad-1"),
    });
  });

  it("proactively renews presigned URL before expiration", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockAuthenticatedUser({
      id: "user-rad-2",
      email: "rad2@hospital.org",
      first_name: "Carlos",
      last_name: "Mendoza",
      roles: ["RADIOLOGIST"],
    });

    let fetchCount = 0;
    server.use(
      http.get("*/users/me/profile-photo", () => {
        fetchCount += 1;
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/rad-2.webp?sig=${fetchCount}`,
            // 10s TTL -> adaptive buffer 2.5s -> proactive refresh at 7.5s
            expires_at: new Date(Date.now() + 10_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    const { Wrapper } = createQueryWrapper();
    const { result } = renderHook(() => useProfilePhoto(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.photoUrl).toContain("sig=1");
    });
    expect(fetchCount).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_600);
    });

    await waitFor(() => {
      expect(fetchCount).toBeGreaterThanOrEqual(2);
      expect(result.current.photoUrl).toContain("sig=2");
    });
  });

  it("prevents infinite reload loops when <img> repeatedly fails to load", async () => {
    mockAuthenticatedUser({
      id: "user-loop-guard",
      email: "guard@hospital.org",
      first_name: "Elena",
      last_name: "Vega",
      roles: ["PATIENT"],
    });

    let getCalls = 0;
    server.use(
      http.get("*/users/me/profile-photo", () => {
        getCalls += 1;
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/broken.webp?attempt=${getCalls}`,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    const { Wrapper } = createQueryWrapper();
    const { result } = renderHook(() => useProfilePhoto(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.photoUrl).toContain("attempt=1");
    });
    expect(getCalls).toBe(1);

    // First image error triggers at most 1 reactive refresh
    await act(async () => {
      await result.current.onImageError();
    });

    await waitFor(() => {
      expect(getCalls).toBe(2);
      expect(result.current.photoUrl).toContain("attempt=2");
    });

    // Second image error for the same version stops retrying immediately and falls back to default avatar
    await act(async () => {
      await result.current.onImageError();
    });

    expect(result.current.hasImageError).toBe(true);
    expect(result.current.photoUrl).toBeNull();
    expect(getCalls).toBe(2);

    // Subsequent error calls do NOT cause additional network requests
    await act(async () => {
      await result.current.onImageError();
      await result.current.onImageError();
    });

    expect(getCalls).toBe(2);
  });

  it("stops immediately if reactive refresh returns the exact same broken URL", async () => {
    mockAuthenticatedUser({
      id: "user-same-url",
      email: "same@hospital.org",
      first_name: "Sofía",
      last_name: "Lara",
      roles: ["ADMIN"],
    });

    let getCalls = 0;
    server.use(
      http.get("*/users/me/profile-photo", () => {
        getCalls += 1;
        return HttpResponse.json({
          data: {
            url: "https://r2-private.example.com/static-broken.webp?sig=same",
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    const { Wrapper } = createQueryWrapper();
    const { result } = renderHook(() => useProfilePhoto(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.photoUrl).toBe(
        "https://r2-private.example.com/static-broken.webp?sig=same"
      );
    });

    await act(async () => {
      await result.current.onImageError();
    });

    expect(getCalls).toBe(2);
    expect(result.current.hasImageError).toBe(true);
    expect(result.current.photoUrl).toBeNull();
  });

  it("clears avatar state and cache when user logs out or switches accounts", async () => {
    let currentUser: UserProfile | null = {
      id: "user-account-A",
      email: "a@hospital.org",
      first_name: "Usuario",
      last_name: "A",
      roles: ["RADIOLOGIST"],
    };

    const useAuthSpy = vi.spyOn(AuthContextModule, "useAuth").mockImplementation(() => ({
      user: currentUser,
      isLoading: false,
      isAuthenticated: Boolean(currentUser),
      login: vi.fn(),
      logout: vi.fn(),
      logoutAll: vi.fn(),
      refreshToken: vi.fn(),
      refetchUser: vi.fn(),
    }));

    server.use(
      http.get("*/users/me/profile-photo", () => {
        const uid = currentUser?.id ?? "none";
        return HttpResponse.json({
          data: {
            url: `https://r2-private.example.com/${uid}.webp?sig=${uid}`,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:00:00Z",
          },
          message: "OK",
        });
      })
    );

    const { Wrapper, queryClient } = createQueryWrapper();
    const { result, rerender } = renderHook(() => useProfilePhoto(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.photoUrl).toContain("user-account-A.webp");
    });

    // Account switch A -> B
    currentUser = {
      id: "user-account-B",
      email: "b@hospital.org",
      first_name: "Usuario",
      last_name: "B",
      roles: ["PATIENT"],
    };
    rerender();

    expect(queryClient.getQueryData(profilePhotoQueryKeys.byUser("user-account-A"))).toBeUndefined();
    await waitFor(() => {
      expect(result.current.photoUrl).toContain("user-account-B.webp");
    });

    // Logout -> clears B's avatar and cache
    currentUser = null;
    rerender();

    await waitFor(() => {
      expect(result.current.photo).toBeNull();
      expect(result.current.photoUrl).toBeNull();
      expect(result.current.hasPhoto).toBe(false);
    });
    expect(queryClient.getQueryData(profilePhotoQueryKeys.byUser("user-account-B"))).toBeUndefined();
    expect(useAuthSpy).toHaveBeenCalled();
  });
});
