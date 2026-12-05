import { ProfileAvatar, type ProfileAvatarProps } from "./ProfileAvatar";
import { useEntityProfilePhoto, type ProfilePhotoEntityKind } from "../hooks/useProfilePhoto";

export interface EntityProfileAvatarProps
  extends Omit<ProfileAvatarProps, "photoUrl" | "isLoading" | "onImageLoad" | "onImageError"> {
  kind: ProfilePhotoEntityKind;
  entityId: string | null | undefined;
  hasProfilePhoto?: boolean;
  enabled?: boolean;
}

/**
 * Displays a read-only presigned profile photograph for a user or patient dossier
 * when `hasProfilePhoto === true`, falling back cleanly to initials otherwise.
 */
export function EntityProfileAvatar({
  kind,
  entityId,
  hasProfilePhoto,
  enabled = true,
  ...avatarProps
}: EntityProfileAvatarProps) {
  const { photoUrl, isLoading, onImageLoad, onImageError } = useEntityProfilePhoto({
    kind,
    id: entityId,
    hasProfilePhoto,
    enabled,
  });

  return (
    <ProfileAvatar
      {...avatarProps}
      photoUrl={photoUrl}
      isLoading={isLoading}
      onImageLoad={onImageLoad}
      onImageError={onImageError}
    />
  );
}
