import { describe, it, expect } from "vitest";
import { AxiosError, AxiosHeaders } from "axios";
import {
  PROFILE_PHOTO_EMPTY_STALE_TIME_MS,
  PROFILE_PHOTO_MAX_SIZE_BYTES,
  classifyProfilePhotoError,
  computeProfilePhotoRefreshDelayMs,
  computeProfilePhotoStaleTimeMs,
  isProfilePhotoNearExpiry,
  validateProfilePhotoFile,
} from "@/features/profile/utils/profilePhoto.utils";
import type { ProfilePhotoDownloadData } from "@/features/profile/types";

function makeAxiosStatusError(status: number, data: unknown = {}): AxiosError {
  return new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "Error",
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
    data,
  });
}

describe("profilePhoto.utils", () => {
  describe("validateProfilePhotoFile", () => {
    it("accepts JPEG, PNG, and WebP files up to 5 MiB", () => {
      const jpeg = new File([new Uint8Array(1024)], "avatar.jpg", { type: "image/jpeg" });
      const png = new File([new Uint8Array(1024)], "avatar.png", { type: "image/png" });
      const webp = new File([new Uint8Array(PROFILE_PHOTO_MAX_SIZE_BYTES)], "avatar.webp", {
        type: "image/webp",
      });

      expect(validateProfilePhotoFile(jpeg)).toEqual({ valid: true });
      expect(validateProfilePhotoFile(png)).toEqual({ valid: true });
      expect(validateProfilePhotoFile(webp)).toEqual({ valid: true });
    });

    it("accepts valid image extensions when browser omits MIME type", () => {
      const fileWithoutMime = new File([new Uint8Array(512)], "portrait.WEBP", { type: "" });
      expect(validateProfilePhotoFile(fileWithoutMime)).toEqual({ valid: true });
    });

    it("rejects empty files, oversized files (> 5 MiB), and unsupported formats", () => {
      const empty = new File([], "empty.png", { type: "image/png" });
      expect(validateProfilePhotoFile(empty)).toMatchObject({
        valid: false,
        code: "EMPTY_FILE",
      });

      const oversized = new File(
        [new Uint8Array(PROFILE_PHOTO_MAX_SIZE_BYTES + 1)],
        "huge.jpg",
        { type: "image/jpeg" }
      );
      expect(validateProfilePhotoFile(oversized)).toMatchObject({
        valid: false,
        code: "FILE_TOO_LARGE",
      });

      const svg = new File(["<svg></svg>"], "vector.svg", { type: "image/svg+xml" });
      expect(validateProfilePhotoFile(svg)).toMatchObject({
        valid: false,
        code: "INVALID_FORMAT",
      });

      const pdf = new File([new Uint8Array(256)], "doc.pdf", { type: "application/pdf" });
      expect(validateProfilePhotoFile(pdf)).toMatchObject({
        valid: false,
        code: "INVALID_FORMAT",
      });
    });
  });

  describe("presigned URL renewal timing helpers", () => {
    it("schedules renewal 60s before expires_at for standard TTLs", () => {
      const now = Date.UTC(2026, 11, 4, 12, 0, 0);
      const photo: ProfilePhotoDownloadData = {
        url: "https://r2.example.com/photo.webp?sig=1",
        expires_at: new Date(now + 15 * 60 * 1000).toISOString(),
        content_type: "image/webp",
        updated_at: "2026-12-04T12:00:00Z",
      };

      expect(computeProfilePhotoRefreshDelayMs(photo, now)).toBe(14 * 60 * 1000);
      expect(computeProfilePhotoStaleTimeMs(photo, now)).toBe(14 * 60 * 1000);
      expect(isProfilePhotoNearExpiry(photo, now)).toBe(false);
    });

    it("uses adaptive buffer for short TTLs and disables polling when null or already expired", () => {
      const now = Date.UTC(2026, 11, 4, 12, 0, 0);
      const shortPhoto: ProfilePhotoDownloadData = {
        url: "https://r2.example.com/photo.webp?sig=short",
        expires_at: new Date(now + 20_000).toISOString(),
        content_type: "image/webp",
        updated_at: "2026-12-04T12:00:00Z",
      };

      // 20_000 - (20_000 * 0.25 = 5_000) = 15_000
      expect(computeProfilePhotoRefreshDelayMs(shortPhoto, now)).toBe(15_000);
      expect(isProfilePhotoNearExpiry(shortPhoto, now)).toBe(true);

      const expiredPhoto: ProfilePhotoDownloadData = {
        ...shortPhoto,
        expires_at: new Date(now - 5_000).toISOString(),
      };
      expect(computeProfilePhotoRefreshDelayMs(expiredPhoto, now)).toBe(false);
      expect(computeProfilePhotoStaleTimeMs(expiredPhoto, now)).toBe(0);
      expect(isProfilePhotoNearExpiry(expiredPhoto, now)).toBe(true);

      expect(computeProfilePhotoRefreshDelayMs(null, now)).toBe(false);
      expect(computeProfilePhotoStaleTimeMs(null, now)).toBe(PROFILE_PHOTO_EMPTY_STALE_TIME_MS);
    });
  });

  describe("classifyProfilePhotoError", () => {
    it("maps 401, 403, 404, 409, 413, 422, 503, and ERR_NETWORK accurately", () => {
      expect(classifyProfilePhotoError(makeAxiosStatusError(401))).toMatchObject({
        kind: "UNAUTHORIZED",
        status: 401,
        isRetryable: false,
      });
      expect(classifyProfilePhotoError(makeAxiosStatusError(403))).toMatchObject({
        kind: "FORBIDDEN",
        status: 403,
        isRetryable: false,
      });
      expect(classifyProfilePhotoError(makeAxiosStatusError(404))).toMatchObject({
        kind: "NOT_FOUND",
        status: 404,
        isRetryable: false,
      });
      expect(classifyProfilePhotoError(makeAxiosStatusError(409))).toMatchObject({
        kind: "CONFLICT",
        status: 409,
        isRetryable: true,
      });
      expect(classifyProfilePhotoError(makeAxiosStatusError(413))).toMatchObject({
        kind: "FILE_TOO_LARGE",
        status: 413,
        isRetryable: false,
      });
      expect(classifyProfilePhotoError(makeAxiosStatusError(422))).toMatchObject({
        kind: "INVALID_FORMAT",
        status: 422,
        isRetryable: false,
      });
      expect(classifyProfilePhotoError(makeAxiosStatusError(503))).toMatchObject({
        kind: "STORAGE_UNAVAILABLE",
        status: 503,
        isRetryable: true,
      });

      const networkErr = new AxiosError("Network Error", "ERR_NETWORK");
      expect(classifyProfilePhotoError(networkErr)).toMatchObject({
        kind: "NETWORK_ERROR",
        code: "ERR_NETWORK",
        isRetryable: true,
      });
    });
  });
});
