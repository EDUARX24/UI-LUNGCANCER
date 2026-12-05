import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Link2,
  Loader2,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAdminUsersListQuery } from "@/features/admin/hooks/useAdmin";
import type { AdminUserItem } from "@/features/admin/types";
import { EntityProfileAvatar } from "@/features/profile/components/EntityProfileAvatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDialogAccessibility } from "@/lib/hooks/useDialogAccessibility";
import { useLinkPatientUserMutation } from "../hooks/usePatients";
import { formatPatientLinkErrorMessage } from "../schemas/patient.schemas";

export interface PatientUserLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: string;
  patientCode: string;
  patientName: string;
  canReadUsers: boolean;
  onLinked?: () => void;
}

export function PatientUserLinkDialog({
  open,
  onOpenChange,
  patientId,
  patientCode,
  patientName,
  canReadUsers,
  onLinked,
}: PatientUserLinkDialogProps) {
  const [page, setPage] = useState(1);
  const size = 10;
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const linkMutation = useLinkPatientUserMutation(patientId);

  const handleClose = useCallback(() => {
    if (linkMutation.isPending) return;
    onOpenChange(false);
  }, [linkMutation.isPending, onOpenChange]);

  useDialogAccessibility({
    open,
    onClose: handleClose,
    containerRef: dialogRef,
    initialFocusRef: searchInputRef,
    preventClose: linkMutation.isPending,
  });

  useEffect(() => {
    if (!open) {
      setPage(1);
      setSearchInput("");
      setDebouncedSearch("");
      setSelectedUser(null);
      setLinkError(null);
    }
  }, [open]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(1);
        }
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const usersQuery = useAdminUsersListQuery(
    {
      page,
      size,
      status: "active",
      role: "PATIENT",
      search: debouncedSearch,
    },
    { enabled: open && canReadUsers }
  );

  if (!open) return null;

  const candidates = usersQuery.data?.data ?? [];
  const total = usersQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / size));

  const isCandidateEligible = (candidate: AdminUserItem): boolean =>
    candidate.status === "active" && candidate.roles.includes("PATIENT");

  const handleConfirmLink = async () => {
    if (!selectedUser || !isCandidateEligible(selectedUser) || linkMutation.isPending) return;
    setLinkError(null);

    try {
      await linkMutation.mutateAsync({ user_id: selectedUser.id });
      toast.success(`Cuenta vinculada correctamente al expediente ${patientCode}.`);
      onLinked?.();
      onOpenChange(false);
    } catch (err) {
      const message = formatPatientLinkErrorMessage(
        err,
        "No se pudo vincular la cuenta seleccionada al expediente."
      );
      setLinkError(message);
      toast.error(message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div
        aria-hidden="true"
        onClick={handleClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="patient-link-dialog-title"
        aria-describedby="patient-link-dialog-desc"
        tabIndex={-1}
        className="relative z-10 w-full max-w-2xl rounded-2xl border border-[#27272a] bg-[#0c0c0f] p-5 sm:p-6 max-h-[90vh] overflow-y-auto text-[#fafafa] shadow-2xl flex flex-col gap-4 focus:outline-none"
      >
        <button
          type="button"
          onClick={handleClose}
          disabled={linkMutation.isPending}
          aria-label="Cerrar diálogo de vinculación"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[#71717a] hover:text-[#fafafa] hover:bg-[#18181b] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] disabled:opacity-40"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-start gap-3 pr-8">
          <div className="w-10 h-10 rounded-xl bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <h2
              id="patient-link-dialog-title"
              className="text-base font-semibold tracking-tight text-[#fafafa]"
            >
              Vincular Cuenta de Portal del Paciente
            </h2>
            <p id="patient-link-dialog-desc" className="text-xs text-[#a1a1aa]">
              Expediente: <span className="font-mono text-[#a78bfa]">{patientCode}</span> ·{" "}
              <span className="text-[#fafafa] font-medium">{patientName}</span>
            </p>
          </div>
        </div>

        {/* Backend limitation notice */}
        <Alert className="bg-[#121215] border-[#27272a] text-[#a1a1aa]">
          <Info className="h-4 w-4 text-[#a78bfa]" />
          <AlertDescription className="text-xs">
            Se muestran únicamente cuentas con estado <code className="font-mono">active</code> y
            rol <code className="font-mono">PATIENT</code>. El endpoint de usuarios no informa si
            una cuenta ya está asociada a otro expediente; la unicidad se valida en el servidor al
            confirmar el vínculo.
          </AlertDescription>
        </Alert>

        {linkError && (
          <Alert
            variant="destructive"
            className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
          >
            <AlertCircle className="h-4 w-4 text-[#ef4444]" />
            <AlertDescription className="text-xs">{linkError}</AlertDescription>
          </Alert>
        )}

        {!canReadUsers ? (
          <Alert
            variant="destructive"
            className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
          >
            <AlertCircle className="h-4 w-4 text-[#ef4444]" />
            <AlertDescription className="text-xs">
              Se requiere el permiso <code className="font-mono">users:read</code> para listar
              cuentas disponibles de paciente.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {/* Search Box */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#71717a] pointer-events-none" />
              <Input
                ref={searchInputRef}
                type="text"
                maxLength={254}
                disabled={linkMutation.isPending}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label="Buscar cuenta de paciente por nombre o correo"
                placeholder="Buscar cuenta activa PATIENT por nombre, apellidos o correo..."
                className="h-9 bg-[#121215] text-xs text-[#fafafa] placeholder:text-[#52525b] pl-9 border-[#27272a] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]"
              />
            </div>

            {/* Candidate List */}
            <div className="rounded-xl border border-[#27272a] bg-[#09090b] overflow-hidden">
              {usersQuery.isLoading ? (
                <div className="p-8 flex flex-col items-center justify-center gap-2 text-xs font-mono text-[#a1a1aa]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#a78bfa]" />
                  <span>Buscando cuentas activas con rol PATIENT...</span>
                </div>
              ) : usersQuery.isError ? (
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#fca5a5]">
                  <span>
                    {formatPatientLinkErrorMessage(
                      usersQuery.error,
                      "No se pudo consultar el catálogo de cuentas."
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => usersQuery.refetch()}
                    className="h-7 px-2.5 border-[#ef4444]/40 bg-[#121215] text-[#fafafa]"
                  >
                    Reintentar
                  </Button>
                </div>
              ) : candidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#71717a]">
                  No se encontraron cuentas activas con rol PATIENT para los criterios actuales.
                </div>
              ) : (
                <ul
                  role="listbox"
                  aria-label="Cuentas candidatas con rol PATIENT"
                  className="divide-y divide-[#18181b] max-h-64 overflow-y-auto"
                >
                  {candidates.map((candidate) => {
                    const eligible = isCandidateEligible(candidate);
                    const isSelected = selectedUser?.id === candidate.id;
                    const displayName = `${candidate.first_name} ${candidate.last_name}`.trim();

                    return (
                      <li key={candidate.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={!eligible || linkMutation.isPending}
                          onClick={() => {
                            setLinkError(null);
                            setSelectedUser(candidate);
                          }}
                          className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#a78bfa] ${
                            isSelected
                              ? "bg-[#a78bfa]/15 border-l-2 border-[#a78bfa]"
                              : "hover:bg-[#121215]"
                          } disabled:opacity-50 disabled:cursor-not-allowed`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <EntityProfileAvatar
                              kind="user"
                              entityId={candidate.id}
                              hasProfilePhoto={candidate.has_profile_photo}
                              firstName={candidate.first_name}
                              lastName={candidate.last_name}
                              email={candidate.email}
                              size="sm"
                              fallbackClassName="bg-[#18181b] text-[#fafafa] border-[#27272a]"
                            />
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-[#fafafa] truncate">
                                  {displayName || candidate.email}
                                </span>
                                <Badge
                                  variant={eligible ? "success" : "secondary"}
                                  className="text-[10px] font-mono px-2 py-0"
                                >
                                  {candidate.status}
                                </Badge>
                                {!candidate.roles.includes("PATIENT") && (
                                  <Badge variant="destructive" className="text-[10px] font-mono px-2 py-0">
                                    Sin rol PATIENT
                                  </Badge>
                                )}
                              </div>
                              <span className="text-[11px] font-mono text-[#a1a1aa] truncate">
                                {candidate.email}
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isSelected ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#a78bfa]">
                                <Check className="w-4 h-4" />
                                <span>Seleccionada</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono text-[#71717a]">
                                {eligible ? "Seleccionar" : "No elegible"}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Server Pagination Controls */}
              {total > 0 && (
                <div className="px-3 py-2 bg-[#121215] border-t border-[#27272a] flex items-center justify-between text-[11px] font-mono text-[#a1a1aa]">
                  <span>
                    Página {page} de {totalPages} · {total} cuentas
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1 || usersQuery.isFetching || linkMutation.isPending}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2 bg-[#09090b] border-[#27272a] text-[#fafafa]"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Anterior</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages || usersQuery.isFetching || linkMutation.isPending}
                      onClick={() => setPage((p) => p + 1)}
                      className="h-7 px-2 bg-[#09090b] border-[#27272a] text-[#fafafa]"
                    >
                      <span>Siguiente</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#18181b]">
          <div className="text-[11px] font-mono text-[#71717a] truncate">
            {selectedUser ? (
              <span className="inline-flex items-center gap-1.5 text-[#a78bfa]">
                <UserCheck className="w-3.5 h-3.5" />
                <span>Cuenta elegida: {selectedUser.email}</span>
              </span>
            ) : (
              <span>Selecciona una cuenta activa con rol PATIENT para continuar.</span>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={linkMutation.isPending}
              onClick={handleClose}
              className="h-8 px-3 border-[#27272a] bg-[#121215] hover:bg-[#18181b] text-[#fafafa] text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedUser || !canReadUsers || linkMutation.isPending}
              onClick={handleConfirmLink}
              className="h-8 px-3.5 bg-[#a78bfa] hover:bg-[#c4b5fd] text-[#0a0012] text-xs font-semibold gap-1.5"
            >
              {linkMutation.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Vinculando...</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Confirmar vinculación</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
