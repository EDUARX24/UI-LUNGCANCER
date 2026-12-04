import axios from "axios";
import { apiClient } from "@/lib/api/client";
import type {
  ProfilePhotoDownloadData,
  ProfilePhotoDownloadResponse,
  ProfilePhotoMutationData,
  ProfilePhotoMutationResponse,
} from "../types";

const PROFILE_PHOTO_ENDPOINT = "/users/me/profile-photo";

export const profilePhotoService = {
  /**
   * Fetches the signed R2 URL for the authenticated user's profile photo.
   * Returns `null` when the backend responds 404 (user has no profile photo).
   * GET /api/v1/users/me/profile-photo
   */
  async getProfilePhoto(): Promise<ProfilePhotoDownloadData | null> {
    try {
      const response = await apiClient.get<ProfilePhotoDownloadResponse>(PROFILE_PHOTO_ENDPOINT);
      return response.data.data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  },

  /**
   * Uploads or replaces the authenticated user's profile photo.
   * Accepts JPEG, PNG or WebP up to 5 MiB via multipart/form-data (`file` field).
   * PUT /api/v1/users/me/profile-photo (200 or 201 without URL)
   */
  async uploadProfilePhoto(
    file: File | Blob,
    fileName?: string
  ): Promise<ProfilePhotoMutationData> {
    const formData = new FormData();
    if (fileName) {
      formData.append("file", file, fileName);
    } else {
      formData.append("file", file);
    }

    const response = await apiClient.put<ProfilePhotoMutationResponse>(
      PROFILE_PHOTO_ENDPOINT,
      formData,
      {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      }
    );
    return response.data.data;
  },

  /**
   * Deletes the authenticated user's profile photo.
   * DELETE /api/v1/users/me/profile-photo (204)
   */
  async deleteProfilePhoto(): Promise<void> {
    await apiClient.delete(PROFILE_PHOTO_ENDPOINT);
  },
};
