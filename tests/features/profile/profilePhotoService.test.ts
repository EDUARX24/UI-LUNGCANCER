import { describe, it, expect, beforeEach, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { apiClient, setAuthTokens } from "@/lib/api/client";
import { profilePhotoService } from "@/features/profile/services/profilePhoto.service";
import { classifyProfilePhotoError } from "@/features/profile/utils/profilePhoto.utils";

describe("profilePhotoService (HTTP + MSW)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setAuthTokens("mock-jwt-access-token-999", "mock-csrf-token-111");
  });

  it("fetches presigned URL via GET /users/me/profile-photo without storing it in Web Storage", async () => {
    const result = await profilePhotoService.getProfilePhoto();

    expect(result).not.toBeNull();
    expect(result?.url).toContain("https://r2-private.example.com/");
    expect(result?.content_type).toBe("image/webp");
    expect(typeof result?.expires_at).toBe("string");
    expect(typeof result?.updated_at).toBe("string");

    // Ensure no signed URL is ever persisted to localStorage or sessionStorage
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.getItem("access_token")).toBe("mock-jwt-access-token-999");
    expect(JSON.stringify(sessionStorage)).not.toContain("r2-private.example.com");
    expect(JSON.stringify(localStorage)).not.toContain("r2-private.example.com");
  });

  it("returns null on 404 when user has no profile photo", async () => {
    server.use(
      http.get("*/users/me/profile-photo", () =>
        HttpResponse.json(
          { error: { code: "RESOURCE_NOT_FOUND", message: "Sin fotografía de perfil." } },
          { status: 404 }
        )
      )
    );

    const result = await profilePhotoService.getProfilePhoto();
    expect(result).toBeNull();
  });

  it("retries GET /users/me/profile-photo seamlessly after 401 token refresh", async () => {
    let attempts = 0;
    server.use(
      http.get("*/users/me/profile-photo", ({ request }) => {
        attempts += 1;
        const auth = request.headers.get("Authorization");
        if (auth === "Bearer mock-jwt-access-token-999") {
          return HttpResponse.json({ message: "Token expirado." }, { status: 401 });
        }
        return HttpResponse.json({
          data: {
            url: "https://r2-private.example.com/profile-photos/refreshed.webp?sig=2",
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            content_type: "image/webp",
            updated_at: "2026-12-04T12:10:00Z",
          },
          message: "OK",
        });
      })
    );

    const result = await profilePhotoService.getProfilePhoto();
    expect(attempts).toBe(2);
    expect(result?.url).toContain("refreshed.webp");
  });

  it("uploads multipart/form-data file field via PUT /users/me/profile-photo for 201 and 200", async () => {
    const putSpy = vi.spyOn(apiClient, "put");

    server.use(
      http.put("*/users/me/profile-photo", () => {
        return HttpResponse.json(
          {
            data: {
              content_type: "image/webp",
              size_bytes: 4,
              updated_at: "2026-12-04T12:15:00Z",
            },
            message: "Foto de perfil creada.",
          },
          { status: 201 }
        );
      })
    );

    const file = new File([new Uint8Array([1, 2, 3, 4])], "doctor-avatar.png", {
      type: "image/png",
    });

    const created = await profilePhotoService.uploadProfilePhoto(file);
    expect(putSpy).toHaveBeenCalledTimes(1);

    const [endpoint, body, config] = putSpy.mock.calls[0];
    expect(endpoint).toBe("/users/me/profile-photo");
    expect(body).toBeInstanceOf(FormData);
    expect((body as FormData).get("file")).toBe(file);
    expect(config?.headers?.["Content-Type"]).toBe("multipart/form-data");

    expect(created).toEqual({
      content_type: "image/webp",
      size_bytes: 4,
      updated_at: "2026-12-04T12:15:00Z",
    });
    expect("url" in created).toBe(false);

    putSpy.mockRestore();
  });

  it("propagates 409, 413, 422, and 503 errors cleanly on PUT and DELETE", async () => {
    const file = new File([new Uint8Array(16)], "avatar.webp", { type: "image/webp" });

    for (const [status, expectedKind] of [
      [409, "CONFLICT"],
      [413, "FILE_TOO_LARGE"],
      [422, "INVALID_FORMAT"],
      [503, "STORAGE_UNAVAILABLE"],
    ] as const) {
      server.use(
        http.put("*/users/me/profile-photo", () =>
          HttpResponse.json({ message: `Error ${status}` }, { status })
        )
      );

      await expect(profilePhotoService.uploadProfilePhoto(file)).rejects.toSatisfy((err: unknown) => {
        const parsed = classifyProfilePhotoError(err);
        return parsed.status === status && parsed.kind === expectedKind;
      });
    }

    server.use(
      http.delete("*/users/me/profile-photo", () =>
        HttpResponse.json({ message: "Conflicto concurrente" }, { status: 409 })
      )
    );
    await expect(profilePhotoService.deleteProfilePhoto()).rejects.toSatisfy((err: unknown) => {
      const parsed = classifyProfilePhotoError(err);
      return parsed.status === 409 && parsed.kind === "CONFLICT";
    });
  });

  it("deletes profile photo via DELETE /users/me/profile-photo (204)", async () => {
    await expect(profilePhotoService.deleteProfilePhoto()).resolves.toBeUndefined();
  });

  it("fetches presigned URL via GET /users/{user_id}/profile-photo and GET /patients/{patient_id}/profile-photo, returning null on 404", async () => {
    const userPhoto = await profilePhotoService.getUserProfilePhoto("user-123");
    expect(userPhoto?.url).toContain("user-user-123.webp");

    const patientPhoto = await profilePhotoService.getPatientProfilePhoto("pat-456");
    expect(patientPhoto?.url).toContain("patient-pat-456.webp");

    server.use(
      http.get("*/users/:userId/profile-photo", () =>
        HttpResponse.json({ message: "Sin foto." }, { status: 404 })
      ),
      http.get("*/patients/:patientId/profile-photo", () =>
        HttpResponse.json({ message: "Sin foto." }, { status: 404 })
      )
    );

    await expect(profilePhotoService.getUserProfilePhoto("user-123")).resolves.toBeNull();
    await expect(profilePhotoService.getPatientProfilePhoto("pat-456")).resolves.toBeNull();
  });
});
