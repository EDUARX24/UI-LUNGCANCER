import { getInitials } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export type ProfileAvatarSize = "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<ProfileAvatarSize, string> = {
  sm: "w-8 h-8 text-[11px]",
  md: "w-10 h-10 text-xs",
  lg: "w-16 h-16 text-lg",
  xl: "w-20 h-20 text-xl",
};

export interface ProfileAvatarProps {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  alt?: string;
  size?: ProfileAvatarSize;
  isLoading?: boolean;
  onImageLoad?: () => void;
  onImageError?: () => void;
  className?: string;
  fallbackClassName?: string;
  decorative?: boolean;
}

/**
 * Renders the user's signed profile photograph or falls back to Dark-Field initials.
 */
export function ProfileAvatar({
  firstName,
  lastName,
  email,
  photoUrl,
  alt,
  size = "md",
  isLoading = false,
  onImageLoad,
  onImageError,
  className,
  fallbackClassName,
  decorative = false,
}: ProfileAvatarProps) {
  const initials = getInitials(firstName, lastName, email ?? undefined);
  const fullName = [firstName, lastName].filter(Boolean).join(" ").trim();
  const resolvedAlt = alt || (fullName ? `Fotografía de perfil de ${fullName}` : "Fotografía de perfil");

  return (
    <div
      aria-hidden={decorative ? true : undefined}
      className={cn(
        "relative rounded-full overflow-hidden shrink-0 flex items-center justify-center border select-none transition-colors",
        photoUrl
          ? "bg-[#18181b] border-[#a78bfa]/50"
          : cn("bg-[#a78bfa]/20 border-[#a78bfa]/40 text-[#c4b5fd] font-semibold", fallbackClassName),
        isLoading && !photoUrl && "animate-pulse",
        SIZE_CLASSES[size],
        className
      )}
    >
      {photoUrl ? (
        <img
          src={photoUrl}
          alt={decorative ? "" : resolvedAlt}
          onLoad={onImageLoad}
          onError={onImageError}
          className="w-full h-full object-cover"
        />
      ) : (
        <span aria-label={decorative ? undefined : resolvedAlt}>{initials}</span>
      )}
    </div>
  );
}
