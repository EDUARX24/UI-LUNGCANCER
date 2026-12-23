import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Link2,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  Unlink2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { adminQueryKeys, useAdminUserDetailQuery } from "@/features/admin/hooks/useAdmin";
import { useAuth } from "@/features/auth/context/AuthContext";
import { formatDateTime, formatIsoDate } from "@/lib/formatters";
import { EntityProfileAvatar } from "@/features/profile/components/EntityProfileAvatar";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PatientForm } from "../components/PatientForm";
import { PatientStatusBadge } from "../components/PatientStatusBadge";
import { PatientUserLinkDialog } from "../components/PatientUserLinkDialog";
import { PatientRadiologistAccessCard } from "../components/PatientRadiologistAccessCard";
import {
  usePatientDetailQuery,
  useUnlinkPatientUserMutation,
  useUpdatePatientMutation,
  useUpdatePatientStatusMutation,
} from "../hooks/usePatients";
import {
  canUserChangePatientStatus,
  canUserLinkPatient,
  canUserReadUsers,
  formatPatientErrorMessage,
  formatPatientLinkErrorMessage,
  getPatientTransitionMeta,
  hasVerifiedPatientPermission,
  PATIENT_ALLOWED_TRANSITIONS,
  type PatientTransitionMeta,
} from "../schemas/patient.schemas";
import {
  isSensitivePatientResponse,
  type PatientStatus,
  type PatientUpdateRequest,
} from "../types";

const TRANSITION_ICON_MAP: Record<PatientStatus, typeof PlayCircle> = {
  active: PlayCircle,
  inactive: PauseCircle,
  archived: Archive,
};

export function PatientEditPage() {
  const { patientId = "" } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = Boolean(user?.roles?.includes("ADMIN"));
  const canReadUsers = canUserReadUsers(user);
  const canLinkPatient = canUserLinkPatient(user);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [statusErrorMessage, setStatusErrorMessage] = useState<string | null>(null);
  const [statusSuccessMessage, setStatusSuccessMessage] = useState<string | null>(null);
  const [linkErrorMessage, setLinkErrorMessage] = useState<string | null>(null);
  const [linkSuccessMessage, setLinkSuccessMessage] = useState<string | null>(null);
  const [pendingTransition, setPendingTransition] = useState<PatientTransitionMeta | null>(null);
  const [isLinkDialogOpen, setIsLinkDialogOpen] = useState(false);
  const [isUnlinkConfirmOpen, setIsUnlinkConfirmOpen] = useState(false);

  const patientQuery = usePatientDetailQuery(patientId, { enabled: isAdmin });
  const updateMutation = useUpdatePatientMutation(patientId);
  const statusMutation = useUpdatePatientStatusMutation(patientId);
  const unlinkMutation = useUnlinkPatientUserMutation(patientId);

  const linkedUserId = patientQuery.data?.user_id ?? null;
  const linkedUserQuery = useAdminUserDetailQuery(linkedUserId ?? "", {
    enabled: Boolean(isAdmin && linkedUserId && canReadUsers),
    retry: false,
  });

  if (!isAdmin) {
    return (
      <div className="flex flex-col w-full gap-5">
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <ShieldAlert className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: se requiere el rol administrativo (ADMIN) para consultar y
              gestionar expedientes de pacientes.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate("/forbidden")}
              className="border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] self-start sm:self-auto"
            >
              Ver detalles de acceso
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (patientQuery.isLoading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs font-mono text-[#a1a1aa]">
        <Loader2 className="w-7 h-7 animate-spin text-[#a78bfa]" />
        <span>Cargando expediente del paciente...</span>
      </div>
    );
  }

  if (patientQuery.isError || !patientQuery.data) {
    const message = formatPatientErrorMessage(
      patientQuery.error,
      "No se pudo cargar el expediente del paciente solicitado."
    );
    return (
      <div className="max-w-3xl mx-auto py-8 space-y-4">
        <Link
          to="/admin/patients"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-[#a1a1aa] hover:text-[#fafafa]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Directorio de Pacientes</span>
        </Link>
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>{message}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => patientQuery.refetch()}
              className="h-7 px-2.5 border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] text-xs self-start sm:self-auto"
            >
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const patient = patientQuery.data;
  const fullName = `${patient.first_name} ${patient.last_name}`.trim();
  const canEditSensitive =
    hasVerifiedPatientPermission(user, "patients:read_sensitive") &&
    isSensitivePatientResponse(patient);
  const canChangeStatus = canUserChangePatientStatus(user);
  const allowedTargets = PATIENT_ALLOWED_TRANSITIONS[patient.status] ?? [];
  const isAnyMutationPending =
    updateMutation.isPending || statusMutation.isPending || unlinkMutation.isPending;

  const handleUpdate = async (payload: PatientUpdateRequest) => {
    if (isAnyMutationPending) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await updateMutation.mutateAsync(payload);
      const confirmation = "Datos del paciente actualizados correctamente.";
      setSuccessMessage(confirmation);
      toast.success(confirmation);
    } catch (err) {
      const message = formatPatientErrorMessage(
        err,
        "No se pudieron guardar los cambios del paciente."
      );
      setErrorMessage(message);
      toast.error(message);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!pendingTransition || isAnyMutationPending) return;
    const target = pendingTransition.targetStatus;
    setStatusErrorMessage(null);
    setStatusSuccessMessage(null);

    try {
      const updated = await statusMutation.mutateAsync({ status: target });
      const statusLabel =
        updated.status === "active"
          ? "activo"
          : updated.status === "inactive"
          ? "inactivo"
          : "archivado";
      const confirmation = `Estado del paciente actualizado a ${statusLabel}.`;
      setPendingTransition(null);
      setStatusSuccessMessage(confirmation);
      toast.success(confirmation);
    } catch (err) {
      const message = formatPatientErrorMessage(
        err,
        "No se pudo actualizar el estado del paciente."
      );
      setPendingTransition(null);
      setStatusErrorMessage(message);
      toast.error(message);
    }
  };

  const handleDialogOpenChange = (open: boolean) => {
    if (!open && !statusMutation.isPending) {
      setPendingTransition(null);
    }
  };

  const handleConfirmUnlink = async () => {
    if (isAnyMutationPending) return;
    setLinkErrorMessage(null);
    setLinkSuccessMessage(null);
    try {
      await unlinkMutation.mutateAsync();
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.userDetails() });
      const confirmation = "Cuenta portal desvinculada del expediente correctamente.";
      setIsUnlinkConfirmOpen(false);
      setLinkSuccessMessage(confirmation);
      toast.success(confirmation);
    } catch (err) {
      const message = formatPatientLinkErrorMessage(
        err,
        "No se pudo desvincular la cuenta del paciente."
      );
      setIsUnlinkConfirmOpen(false);
      setLinkErrorMessage(message);
      toast.error(message);
    }
  };

  const handleUnlinkDialogOpenChange = (open: boolean) => {
    if (!open && !unlinkMutation.isPending) {
      setIsUnlinkConfirmOpen(false);
    }
  };

  const linkedUser = linkedUserQuery.data;
  const linkedUserDisplayName = linkedUser
    ? `${linkedUser.first_name} ${linkedUser.last_name}`.trim() || linkedUser.email
    : null;

  return (
    <div className="flex flex-col w-full max-w-4xl gap-5 pb-8">
      {/* Top Breadcrumb & Back Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0c0c0f] border border-[#27272a] rounded-xl px-4 sm:px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tracking-wider text-[#71717a] uppercase">
          <span>SISTEMA</span>
          <span>/</span>
          <Link
            to="/admin/patients"
            className="text-[#a1a1aa] hover:text-[#a78bfa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
          >
            DIRECTORIO DE PACIENTES
          </Link>
          <span>/</span>
          <span className="text-[#a78bfa] font-medium truncate">{patient.patient_code}</span>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={patientQuery.isFetching || isAnyMutationPending}
            onClick={() => patientQuery.refetch()}
            title="Actualizar expediente"
            aria-label="Actualizar expediente"
            className="h-7 w-7 rounded bg-[#18181b] hover:bg-[#27272a] border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa]"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${patientQuery.isFetching ? "animate-spin text-[#a78bfa]" : ""}`}
            />
          </Button>
          <Link
            to="/admin/patients"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#18181b] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al Directorio</span>
          </Link>
        </div>
      </div>

      {/* Administrative Dossier Overview Card */}
      <Card className="bg-[#121215] border-[#27272a] shadow-sm">
        <CardContent className="p-5 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <EntityProfileAvatar
                kind="patient"
                entityId={patient.id}
                hasProfilePhoto={patient.has_profile_photo}
                firstName={patient.first_name}
                lastName={patient.last_name}
                className="w-12 h-12 rounded-xl text-base font-bold font-mono"
                fallbackClassName="bg-[#18181b] border-[#27272a] text-[#a78bfa]"
              />
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#fafafa] truncate">
                    {fullName}
                  </h1>
                  <PatientStatusBadge status={patient.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#a1a1aa]">
                  <Badge variant="outline" className="border-[#27272a] bg-[#09090b] text-[#a78bfa]">
                    {patient.patient_code}
                  </Badge>
                </div>
              </div>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#27272a]/80">
            <div className="p-3 rounded-lg bg-[#09090b]/70 border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <Calendar className="w-3 h-3" />
                <span>Fecha de nacimiento</span>
              </dt>
              <dd className="text-xs font-mono text-[#fafafa]">
                {formatIsoDate(patient.birth_date, "No especificada")}
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#09090b]/70 border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <UserRound className="w-3 h-3" />
                <span>Cuenta portal vinculada</span>
              </dt>
              <dd className="text-xs font-mono text-[#fafafa]">
                {patient.user_id ? "Usuario vinculado" : "Sin usuario vinculado"}
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#09090b]/70 border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <CalendarClock className="w-3 h-3" />
                <span>Fecha de creación</span>
              </dt>
              <dd className="text-xs font-mono text-[#fafafa]">
                {formatDateTime(patient.created_at, "-")}
              </dd>
            </div>

            <div className="p-3 rounded-lg bg-[#09090b]/70 border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <CalendarClock className="w-3 h-3" />
                <span>Última modificación</span>
              </dt>
              <dd className="text-xs font-mono text-[#fafafa]">
                {formatDateTime(patient.updated_at, "-")}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Administrative Lifecycle & Status Transitions */}
      <Card className="bg-[#0c0c0f] border-[#27272a] shadow-sm">
        <CardHeader className="pb-4 border-b border-[#18181b]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle className="text-base font-semibold text-[#fafafa]">
                Estado Administrativo del Expediente
              </CardTitle>
              <CardDescription className="text-xs text-[#a1a1aa]">
                Gestiona el ciclo de vida del expediente mediante transiciones autorizadas y
                confirmación explícita.
              </CardDescription>
            </div>
            <PatientStatusBadge status={patient.status} />
          </div>
        </CardHeader>
        <CardContent className="pt-4 flex flex-col gap-4">
          {statusErrorMessage && (
            <Alert
              variant="destructive"
              className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
            >
              <AlertCircle className="h-4 w-4 text-[#ef4444]" />
              <AlertDescription className="text-xs">{statusErrorMessage}</AlertDescription>
            </Alert>
          )}

          {statusSuccessMessage && (
            <Alert
              variant="success"
              className="bg-[#065f46]/25 border-[#34d399]/40 text-[#34d399]"
            >
              <CheckCircle2 className="h-4 w-4 text-[#34d399]" />
              <AlertDescription className="text-xs">{statusSuccessMessage}</AlertDescription>
            </Alert>
          )}

          {canChangeStatus ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {allowedTargets.map((targetStatus) => {
                const meta = getPatientTransitionMeta(patient.status, targetStatus);
                const Icon =
                  patient.status === "archived"
                    ? ArchiveRestore
                    : TRANSITION_ICON_MAP[targetStatus];
                const isDestructive = meta.variant === "destructive";

                return (
                  <Button
                    key={targetStatus}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isAnyMutationPending}
                    onClick={() => {
                      setStatusErrorMessage(null);
                      setStatusSuccessMessage(null);
                      setPendingTransition(meta);
                    }}
                    className={
                      isDestructive
                        ? "h-9 px-3.5 rounded-lg bg-[#121215] hover:bg-[#3b1111]/40 border-[#ef4444]/35 text-[#fca5a5] text-xs gap-1.5"
                        : "h-9 px-3.5 rounded-lg bg-[#121215] hover:bg-[#065f46]/25 border-[#34d399]/35 text-[#34d399] text-xs gap-1.5"
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{meta.actionLabel}</span>
                  </Button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#a1a1aa] font-mono">
              Permiso <code className="text-[#fafafa]">patients:change_status</code> requerido para
              modificar el estado administrativo.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Portal Account Linking Card */}
      <Card className="bg-[#0c0c0f] border-[#27272a] shadow-sm">
        <CardHeader className="pb-4 border-b border-[#18181b]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle className="text-base font-semibold text-[#fafafa]">
                Vinculación con Cuenta de Portal del Paciente
              </CardTitle>
              <CardDescription className="text-xs text-[#a1a1aa]">
                Asocia una cuenta activa con rol PATIENT al expediente clínico o desvincula la
                cuenta actual.
              </CardDescription>
            </div>
            <Badge
              variant={patient.user_id ? "success" : "secondary"}
              className="self-start sm:self-auto font-mono text-[11px]"
            >
              {patient.user_id ? "Cuenta vinculada" : "Sin cuenta vinculada"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-4 flex flex-col gap-4">
          {linkErrorMessage && (
            <Alert
              variant="destructive"
              className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
            >
              <AlertCircle className="h-4 w-4 text-[#ef4444]" />
              <AlertDescription className="text-xs">{linkErrorMessage}</AlertDescription>
            </Alert>
          )}

          {linkSuccessMessage && (
            <Alert
              variant="success"
              className="bg-[#065f46]/25 border-[#34d399]/40 text-[#34d399]"
            >
              <CheckCircle2 className="h-4 w-4 text-[#34d399]" />
              <AlertDescription className="text-xs">{linkSuccessMessage}</AlertDescription>
            </Alert>
          )}

          <div className="p-3.5 rounded-xl bg-[#09090b]/80 border border-[#27272a] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {patient.user_id ? (
              <div className="flex flex-col gap-1 min-w-0">
                {linkedUserQuery.isLoading ? (
                  <span className="inline-flex items-center gap-2 text-xs font-mono text-[#a1a1aa]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#a78bfa]" />
                    <span>Consultando cuenta vinculada...</span>
                  </span>
                ) : linkedUser && canReadUsers ? (
                  <div className="flex items-center gap-3 min-w-0">
                    <EntityProfileAvatar
                      kind="user"
                      entityId={linkedUser.id}
                      hasProfilePhoto={linkedUser.has_profile_photo}
                      firstName={linkedUser.first_name}
                      lastName={linkedUser.last_name}
                      email={linkedUser.email}
                      size="sm"
                      fallbackClassName="bg-[#18181b] text-[#fafafa] border-[#27272a]"
                    />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#fafafa]">
                          {linkedUserDisplayName}
                        </span>
                        <Badge variant="outline" className="text-[10px] font-mono border-[#27272a]">
                          {linkedUser.status}
                        </Badge>
                        <Link
                          to={`/admin/users/${linkedUser.id}`}
                          className="text-[11px] font-mono text-[#a78bfa] hover:text-[#c4b5fd] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                        >
                          Ver usuario &rarr;
                        </Link>
                      </div>
                      <span className="text-[11px] font-mono text-[#a1a1aa] truncate">
                        {linkedUser.email}
                      </span>
                    </div>
                  </div>
                ) : (
                  <span className="text-xs font-mono text-[#a1a1aa]">
                    Cuenta de usuario asociada (detalles no disponibles con los permisos actuales).
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs text-[#a1a1aa]">
                Este expediente aún no tiene una cuenta de portal vinculada.
              </span>
            )}

            {canLinkPatient ? (
              <div className="flex items-center gap-2 shrink-0">
                {patient.user_id ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isAnyMutationPending}
                    onClick={() => {
                      setLinkErrorMessage(null);
                      setLinkSuccessMessage(null);
                      setIsUnlinkConfirmOpen(true);
                    }}
                    className="h-9 px-3.5 rounded-lg bg-[#121215] hover:bg-[#3b1111]/40 border-[#ef4444]/35 text-[#fca5a5] text-xs gap-1.5"
                  >
                    <Unlink2 className="w-4 h-4" />
                    <span>Desvincular cuenta</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isAnyMutationPending}
                    onClick={() => {
                      setLinkErrorMessage(null);
                      setLinkSuccessMessage(null);
                      setIsLinkDialogOpen(true);
                    }}
                    className="h-9 px-3.5 rounded-lg bg-[#a78bfa] hover:bg-[#c4b5fd] text-[#0a0012] text-xs font-semibold gap-1.5"
                  >
                    <Link2 className="w-4 h-4" />
                    <span>Vincular cuenta</span>
                  </Button>
                )}
              </div>
            ) : (
              <span className="text-xs text-[#a1a1aa] font-mono">
                Permiso <code className="text-[#fafafa]">patients:link</code> requerido para
                vincular o desvincular cuentas.
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <PatientRadiologistAccessCard key={`${user?.id}:${patient.id}`} patient={patient} disabled={isAnyMutationPending} />

      {/* Editable Form */}
      <PatientForm
        mode="edit"
        initialValues={{
          first_name: patient.first_name,
          last_name: patient.last_name,
          birth_date: patient.birth_date ?? "",
          sex: patient.sex ?? "",
          identification_type: canEditSensitive ? patient.identification_type ?? "" : "",
          identification_number: canEditSensitive ? patient.identification_number ?? "" : "",
        }}
        showSensitiveFields={canEditSensitive}
        isSubmitting={isAnyMutationPending}
        errorMessage={errorMessage}
        successMessage={successMessage}
        submitLabel="Guardar cambios"
        onCancel={() => navigate("/admin/patients")}
        onSubmitPayload={(payload) => handleUpdate(payload as PatientUpdateRequest)}
      />

      {/* Status Confirmation Dialog */}
      <AlertDialog
        open={Boolean(pendingTransition)}
        onOpenChange={handleDialogOpenChange}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pendingTransition?.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingTransition?.confirmDescription}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="p-3 rounded-lg bg-[#121215] border border-[#27272a] text-xs font-mono text-[#a1a1aa] flex items-center justify-between gap-2">
            <span>
              Expediente: <strong className="text-[#fafafa]">{patient.patient_code}</strong>
            </span>
            <span>
              {patient.status} →{" "}
              <strong className="text-[#a78bfa]">{pendingTransition?.targetStatus}</strong>
            </span>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={statusMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant={pendingTransition?.variant ?? "default"}
              disabled={statusMutation.isPending}
              onClick={handleConfirmStatusChange}
            >
              {statusMutation.isPending ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Procesando...</span>
                </span>
              ) : (
                pendingTransition?.confirmButtonLabel
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Account Link Dialog */}
      <PatientUserLinkDialog
        open={isLinkDialogOpen}
        onOpenChange={setIsLinkDialogOpen}
        patientId={patient.id}
        patientCode={patient.patient_code}
        patientName={fullName}
        canReadUsers={canReadUsers}
        onLinked={() => {
          queryClient.invalidateQueries({ queryKey: adminQueryKeys.userDetails() });
          setLinkSuccessMessage("Cuenta portal vinculada al expediente correctamente.");
        }}
      />

      {/* Unlink Confirmation Dialog */}
      <AlertDialog
        open={isUnlinkConfirmOpen}
        onOpenChange={handleUnlinkDialogOpenChange}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar desvinculación de cuenta</AlertDialogTitle>
            <AlertDialogDescription>
              La cuenta de usuario dejará de estar asociada al expediente {patient.patient_code}. El
              usuario perderá acceso a este perfil mediante /patients/me, aunque su cuenta no será
              eliminada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="p-3 rounded-lg bg-[#121215] border border-[#27272a] text-xs font-mono text-[#a1a1aa] flex flex-col gap-1">
            <span>
              Expediente: <strong className="text-[#fafafa]">{patient.patient_code}</strong>
            </span>
            {linkedUser && canReadUsers && (
              <span>
                Cuenta: <strong className="text-[#fafafa]">{linkedUser.email}</strong>
              </span>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlinkMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={unlinkMutation.isPending}
              onClick={handleConfirmUnlink}
            >
              {unlinkMutation.isPending ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Desvinculando...</span>
                </span>
              ) : (
                "Confirmar desvinculación"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
