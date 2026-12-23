import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminQueryKeys, useAdminUserDetailQuery } from "@/features/admin/hooks/useAdmin";
import { adminService } from "@/features/admin/services/admin.service";
import { useAuth } from "@/features/auth/context/AuthContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { StudyLoading, StudyReadError } from "@/features/studies/components/StudyReadUI";
import { extractApiError } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/formatters";
import { usePatientRadiologistAccessMutation, usePatientRadiologistsQuery } from "../hooks/usePatients";
import { canUserReadUsers } from "../schemas/patient.schemas";
import type { PatientPublicResponse, PatientRadiologistAccess } from "../types";

const pageSize = 20;

type AccessAction = { action: "grant" | "revoke"; radiologistId: string; name: string };

function AccessRow({ access, canReadUsers, disabled, onRevoke }: {
  access: PatientRadiologistAccess;
  canReadUsers: boolean;
  disabled: boolean;
  onRevoke: (action: AccessAction) => void;
}) {
  const userQuery = useAdminUserDetailQuery(access.radiologist_id, { enabled: canReadUsers, retry: false });
  const radiologist = canReadUsers && !userQuery.isError && userQuery.data?.id === access.radiologist_id ? userQuery.data : null;
  const name = radiologist ? `${radiologist.first_name} ${radiologist.last_name}` : access.radiologist_id;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#27272a] bg-[#121215] p-3">
      <div className="min-w-0 space-y-1">
        <p className="break-words text-sm font-medium">{name}</p>
        <p className="text-xs text-[#a1a1aa]">Concedido {formatDateTime(access.granted_at)}</p>
        {access.revoked_at && <p className="text-xs text-[#a1a1aa]">Revocado {formatDateTime(access.revoked_at)}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={access.revoked_at ? "secondary" : "success"}>{access.revoked_at ? "Revocada" : "Vigente"}</Badge>
        {!access.revoked_at && <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onRevoke({ action: "revoke", radiologistId: access.radiologist_id, name })}>Revocar acceso</Button>}
      </div>
    </li>
  );
}

export function PatientRadiologistAccessCard({ patient, disabled = false }: { patient: PatientPublicResponse; disabled?: boolean }) {
  const { user, isAuthenticated } = useAuth();
  const isAdmin = isAuthenticated && Boolean(user?.roles.includes("ADMIN"));
  const [expanded, setExpanded] = useState(false);
  if (!isAdmin) return null;

  return (
    <Card className="border-[#27272a] bg-[#0c0c0f]">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="text-base">Autorizaciones clínicas de radiólogos</CardTitle>
          <CardDescription>Concede acceso a radiólogos para iniciar estudios tomográficos de este paciente.</CardDescription>
        </div>
        {!expanded && <Button type="button" variant="outline" size="sm" aria-expanded={expanded} disabled={disabled} onClick={() => setExpanded(true)}>Gestionar autorizaciones</Button>}
      </CardHeader>
      {expanded && <AccessManagement key={`${user?.id}:${patient.id}`} patient={patient} disabled={disabled} />}
    </Card>
  );
}

function AccessManagement({ patient, disabled }: { patient: PatientPublicResponse; disabled: boolean }) {
  const { user } = useAuth();
  const canReadUsers = canUserReadUsers(user);
  const [accessPage, setAccessPage] = useState(1);
  const [candidatePage, setCandidatePage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [confirmation, setConfirmation] = useState<AccessAction | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const accesses = usePatientRadiologistsQuery(patient.id, accessPage, pageSize, true);
  const mutation = usePatientRadiologistAccessMutation(patient.id);
  const canGrant = patient.status === "active" && canReadUsers && accesses.isSuccess;
  const candidates = useQuery({
    queryKey: [...adminQueryKeys.users(), "clinical-radiologist-candidates", user?.id, candidatePage, search],
    queryFn: () => adminService.listUsers({ page: candidatePage, size: pageSize, status: "active", role: "RADIOLOGIST", search }),
    enabled: canGrant,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const records = accesses.isSuccess ? accesses.data.data.filter((item) => item.patient_id === patient.id) : [];
  const available = candidates.isSuccess && canGrant ? candidates.data.data.filter((candidate) => candidate.status === "active" && candidate.roles.includes("RADIOLOGIST")) : [];
  const candidate = available.find((item) => item.id === selected);
  const alreadyGranted = records.some((item) => item.radiologist_id === selected && !item.revoked_at);
  const busy = disabled || mutation.isPending;

  async function confirmAction() {
    if (!confirmation || busy || inFlight.current || !accesses.isSuccess) return;
    if (confirmation.action === "grant" && (!canGrant || candidate?.id !== confirmation.radiologistId || alreadyGranted)) return;
    if (confirmation.action === "revoke" && !records.some((item) => item.radiologist_id === confirmation.radiologistId && !item.revoked_at)) return;
    inFlight.current = true;
    setMessage(null);
    setError(null);
    try {
      await mutation.mutateAsync(confirmation);
      setMessage(confirmation.action === "grant" ? "Acceso clínico concedido correctamente. El radiólogo ya puede consultar sus pacientes autorizados." : "Acceso clínico revocado correctamente.");
      setSelected("");
      setConfirmation(null);
      setAccessPage(1);
    } catch (err) {
      const { status } = extractApiError(err);
      setError(status === 401 ? "Tu sesión ha expirado. Inicia sesión nuevamente." : status === 403 ? "Tu cuenta no tiene permiso para gestionar esta autorización." : status === 404 ? "El paciente o el radiólogo ya no está disponible." : status === 409 || status === 422 || status === 400 ? "El estado del paciente o del radiólogo impide completar esta operación. Actualiza los datos." : "No se pudo confirmar la operación. Revisa las autorizaciones actualizadas antes de reintentar.");
      setConfirmation(null);
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <CardContent id="patient-radiologist-access" className="space-y-5">
      {message && <Alert variant="success"><AlertDescription>{message}</AlertDescription></Alert>}
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <section aria-label="Autorizaciones registradas" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Autorizaciones registradas</h3>
          <Button type="button" variant="outline" size="sm" disabled={busy || accesses.isFetching} onClick={() => void accesses.refetch()}>Actualizar autorizaciones</Button>
        </div>
        {accesses.isError ? <StudyReadError error={accesses.error} retry={() => void accesses.refetch()} label="Reintentar autorizaciones" /> : accesses.isPending ? <StudyLoading label="Consultando autorizaciones…" /> : (
          <>
            {records.length ? <ul className="space-y-2" aria-label="Radiólogos autorizados">{records.map((access) => <AccessRow key={access.id} access={access} canReadUsers={canReadUsers} disabled={busy || accesses.isFetching} onRevoke={setConfirmation} />)}</ul> : <p role="status" className="text-sm text-[#a1a1aa]">No hay autorizaciones registradas en esta página.</p>}
            {(accesses.data.total > pageSize || accessPage > 1) && <PaginationBar page={accessPage} size={pageSize} total={accesses.data.total} itemLabel="autorizaciones" onPageChange={setAccessPage} />}
          </>
        )}
      </section>
      <section aria-label="Conceder acceso clínico" className="space-y-3 border-t border-[#27272a] pt-4">
        <h3 className="text-sm font-semibold">Conceder acceso a un radiólogo</h3>
        {patient.status !== "active" ? <p className="text-sm text-[#a1a1aa]">El paciente debe estar activo para conceder nuevas autorizaciones.</p> : !canReadUsers ? <p className="text-sm text-[#a1a1aa]">Se requiere permiso de consulta de usuarios para seleccionar un radiólogo.</p> : canGrant && (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="clinical-radiologist-search">Buscar radiólogo</Label>
                <Input id="clinical-radiologist-search" maxLength={254} value={searchInput} disabled={busy} onChange={(event) => setSearchInput(event.target.value)} placeholder="Nombre, apellido o correo" />
              </div>
              <Button type="button" variant="outline" disabled={busy} onClick={() => { setSearch(searchInput.trim()); setCandidatePage(1); setSelected(""); }}>Buscar</Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="clinical-radiologist-select">Radiólogo activo</Label>
              <select id="clinical-radiologist-select" value={candidate?.id ?? ""} disabled={busy || !available.length} onChange={(event) => setSelected(event.target.value)} className="w-full rounded-lg border border-[#27272a] bg-[#121215] px-3 py-2 text-sm text-[#fafafa] [color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] disabled:opacity-60">
                <option value="">Selecciona un radiólogo</option>
                {available.map((item) => <option key={item.id} value={item.id}>{item.first_name} {item.last_name} · {item.email}</option>)}
              </select>
              {candidates.isError ? <StudyReadError error={candidates.error} retry={() => void candidates.refetch()} label="Reintentar radiólogos" /> : candidates.isPending ? <StudyLoading label="Consultando radiólogos activos…" /> : !available.length && <p role="status" className="text-sm text-[#a1a1aa]">No hay radiólogos activos con estos filtros.</p>}
              {candidates.isSuccess && (candidates.data.total > pageSize || candidatePage > 1) && <PaginationBar page={candidatePage} size={pageSize} total={candidates.data.total} itemLabel="radiólogos" onPageChange={(page) => { setCandidatePage(page); setSelected(""); }} />}
              {alreadyGranted && <p role="status" className="text-sm text-[#a1a1aa]">Este radiólogo ya tiene una autorización vigente.</p>}
            </div>
            <Button type="button" disabled={busy || accesses.isFetching || candidates.isFetching || !candidate || alreadyGranted} onClick={() => candidate && setConfirmation({ action: "grant", radiologistId: candidate.id, name: `${candidate.first_name} ${candidate.last_name}` })}>Conceder acceso</Button>
          </>
        )}
      </section>
      <AlertDialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open && !busy) setConfirmation(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation?.action === "revoke" ? "Confirmar revocación de acceso" : "Confirmar autorización clínica"}</AlertDialogTitle>
            <AlertDialogDescription>{confirmation?.action === "revoke" ? "Se retirará la autorización para iniciar nuevos estudios a" : "Se concederá autorización para iniciar estudios a"} {confirmation?.name} para el paciente {patient.first_name} {patient.last_name} ({patient.patient_code}).</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={busy} variant={confirmation?.action === "revoke" ? "destructive" : "default"} onClick={() => void confirmAction()}>{busy ? "Procesando…" : confirmation?.action === "revoke" ? "Confirmar revocación" : "Confirmar autorización"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CardContent>
  );
}
