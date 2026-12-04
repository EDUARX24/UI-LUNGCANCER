import { ChangeEvent, useRef, useState } from "react";
import { AlertCircle, Camera, Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useProfilePhoto } from "../hooks/useProfilePhoto";
import {
  PROFILE_PHOTO_ACCEPTED_EXTENSIONS,
  PROFILE_PHOTO_ACCEPTED_MIME_TYPES,
  validateProfilePhotoFile,
} from "../utils/profilePhoto.utils";
import { ProfileAvatar } from "./ProfileAvatar";

export interface ProfilePhotoManagerProps {
  userId: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}

const FILE_INPUT_ACCEPT = [
  ...PROFILE_PHOTO_ACCEPTED_MIME_TYPES,
  ...PROFILE_PHOTO_ACCEPTED_EXTENSIONS,
].join(",");

/**
 * Self-service profile photo viewer, uploader, and remover for authenticated users.
 */
export function ProfilePhotoManager({
  userId,
  firstName,
  lastName,
  email,
}: ProfilePhotoManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const {
    photo,
    photoUrl,
    hasPhoto,
    isLoading,
    isFetching,
    isError,
    error,
    hasImageError,
    isUploading,
    isDeleting,
    isMutating,
    uploadError,
    deleteError,
    uploadPhoto,
    deletePhoto,
    refreshPhoto,
    onImageLoad,
    onImageError,
    resetMutationErrors,
  } = useProfilePhoto({ userId, enabled: Boolean(userId) });

  const activeErrorMessage =
    validationError ||
    uploadError?.message ||
    deleteError?.message ||
    (isError ? error?.message : null) ||
    (hasImageError ? "No se pudo cargar tu fotografía de perfil en este momento." : null);

  const canRetryLoad = Boolean((isError && error?.isRetryable) || hasImageError);

  const handleSelectFileClick = () => {
    setValidationError(null);
    resetMutationErrors();
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so re-selecting the same file triggers onChange again
    event.target.value = "";
    if (!file) return;

    resetMutationErrors();
    const validation = validateProfilePhotoFile(file);
    if (!validation.valid) {
      setValidationError(validation.message ?? "El archivo seleccionado no es válido.");
      return;
    }

    setValidationError(null);
    try {
      await uploadPhoto(file);
      toast.success("Fotografía de perfil actualizada correctamente.");
    } catch {
      // Error surfaced cleanly via uploadError
    }
  };

  const handleConfirmDelete = async () => {
    setValidationError(null);
    resetMutationErrors();
    try {
      await deletePhoto();
      setConfirmDeleteOpen(false);
      toast.success("Fotografía eliminada. Se restableció el avatar predeterminado.");
    } catch {
      setConfirmDeleteOpen(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative shrink-0">
          <ProfileAvatar
            firstName={firstName}
            lastName={lastName}
            email={email}
            photoUrl={photoUrl}
            size="xl"
            isLoading={isLoading || isUploading}
            onImageLoad={onImageLoad}
            onImageError={onImageError}
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#121215] border border-[#27272a] flex items-center justify-center text-[#a78bfa]"
          >
            {isUploading || isDeleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
          </span>
        </div>

        <div className="flex-1 min-w-[200px] space-y-2">
          <div>
            <p className="text-xs font-medium text-[#fafafa]">Fotografía de perfil</p>
            <p className="text-[11px] text-[#a1a1aa]">
              {hasPhoto
                ? "Imagen personalizada activa. Formatos: JPEG, PNG o WebP (máx. 5 MiB)."
                : "Avatar predeterminado con iniciales. Puedes subir JPEG, PNG o WebP (máx. 5 MiB)."}
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={FILE_INPUT_ACCEPT}
            onChange={(e) => void handleFileChange(e)}
            disabled={isMutating}
            aria-label="Seleccionar archivo de fotografía de perfil"
            className="sr-only"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSelectFileClick}
              disabled={isMutating}
              className="h-8 px-3 text-xs gap-1.5"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#a78bfa]" />
                  <span>Subiendo...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 text-[#a78bfa]" />
                  <span>{photo ? "Cambiar fotografía" : "Subir fotografía"}</span>
                </>
              )}
            </Button>

            {photo && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setValidationError(null);
                  resetMutationErrors();
                  setConfirmDeleteOpen(true);
                }}
                disabled={isMutating}
                className="h-8 px-3 text-xs border-[#ef4444]/30 text-[#fca5a5] hover:bg-[#3b1111]/40 hover:text-[#fafafa] gap-1.5"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Eliminando...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar fotografía</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </div>

      {activeErrorMessage && (
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full">
            <span>{activeErrorMessage}</span>
            {canRetryLoad && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isFetching}
                onClick={() => void refreshPhoto()}
                className="h-7 px-2.5 border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] text-xs gap-1.5 self-start sm:self-auto shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${isFetching ? "animate-spin" : ""}`} />
                <span>Reintentar</span>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <AlertDialog
        open={confirmDeleteOpen}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setConfirmDeleteOpen(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar fotografía de perfil?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará tu fotografía actual y tu cuenta volverá a mostrar el avatar
              predeterminado con tus iniciales.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Eliminando...
                </span>
              ) : (
                "Confirmar eliminación"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
