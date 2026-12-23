import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { useAuth } from "@/features/auth/context/AuthContext";
import { getTodayLocalIsoDate } from "@/features/patient/schemas/patient.schemas";
import { StudyLoading, StudyReadError } from "@/features/studies/components/StudyReadUI";
import { canCreateStudy, isStudyId, useEligiblePatientsQuery } from "@/features/studies/hooks/useStudies";
import { studyCreateSchema, type StudyCreateValues } from "@/features/studies/schemas/study.schemas";
import { studiesService } from "@/features/studies/services/studies.service";
import type { StudyCreateRequest } from "@/features/studies/types";
import { extractApiError } from "@/lib/api/errors";
import { RADIOLOGY_ROUTES } from "../config/radiologyNavigation";

interface CreationAttempt {
  key: string;
  payload: StudyCreateRequest;
}

interface PendingCreation {
  key: string;
  fingerprint: string;
}

async function fingerprint(payload: StudyCreateRequest, key: string) {
  const bytes = new TextEncoder().encode(JSON.stringify([key, payload.patient_id, payload.title, payload.study_date]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Also guards a remounted form while its original request is still running.
const activeRequests = new Set<string>();

function creationError(error: unknown) {
  const { status, code } = extractApiError(error);
  if (!status || status >= 500) return { uncertain: true, message: "No se pudo confirmar la creación del estudio." };
  if (status === 409 && code === "IDEMPOTENCY_IN_PROGRESS") return { uncertain: true, message: "La creación todavía está en proceso en el servidor." };
  if (status === 409 && code === "IDEMPOTENCY_CONFLICT") return { uncertain: false, message: "La clave de creación está asociada a otra solicitud. Revisa los datos antes de crear un nuevo estudio." };
  if (status === 429) return { uncertain: true, message: "Se alcanzó el límite de solicitudes. Espera antes de reintentar." };
  if (status === 401) return { uncertain: false, message: "Tu sesión ha expirado. Vuelve a iniciar sesión." };
  if (status === 403 || status === 404) return { uncertain: false, message: "El paciente o la operación no están autorizados para tu cuenta." };
  if (status === 422) return { uncertain: false, message: "El servidor rechazó los datos. Revisa el paciente, el título y la fecha." };
  if (status === 400) return { uncertain: false, message: "El servidor rechazó la solicitud. Revisa los datos del estudio." };
  if (status === 409) return { uncertain: false, message: "El estado del paciente o del estudio impide la creación. Actualiza los datos e inténtalo nuevamente." };
  return { uncertain: true, message: "No se pudo confirmar la creación del estudio." };
}

export function RadiologistStudyCreatePage() {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated || !user || !canCreateStudy(user)) {
    return <Alert variant="destructive"><AlertDescription>Acceso restringido. Se requiere el rol RADIOLOGIST y permiso de creación de estudios.</AlertDescription></Alert>;
  }
  return <StudyCreateForm key={user.id} userId={user.id} />;
}

function StudyCreateForm({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const storageKey = `study-creation:${userId}`;
  const [recovery] = useState(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (!saved) return { attempt: null, failed: false };
      const pending = JSON.parse(saved) as PendingCreation;
      const valid = isStudyId(pending.key) && /^[0-9a-f]{64}$/.test(pending.fingerprint);
      return { attempt: valid ? pending : null, failed: !valid };
    } catch {
      return { attempt: null, failed: true };
    }
  });
  const [attempt, setAttempt] = useState<CreationAttempt | null>(null);
  const [pending, setPending] = useState<PendingCreation | null>(recovery.attempt);
  const [page, setPage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const patients = useEligiblePatientsQuery({ page, size: 20 }, !attempt && !recovery.failed);
  const { register, handleSubmit, watch, setValue, setError: setFieldError, formState: { errors } } = useForm<StudyCreateValues>({
    resolver: zodResolver(studyCreateSchema),
    defaultValues: { patient_id: "", title: "", study_date: getTodayLocalIsoDate() },
  });
  const eligiblePatients = patients.isError ? [] : patients.data?.data ?? [];
  const selectedPatient = watch("patient_id");
  const patientAvailable = eligiblePatients.some((patient) => patient.id === selectedPatient);
  useEffect(() => {
    if (patients.isSuccess && selectedPatient && !patientAvailable && !attempt) {
      setValue("patient_id", "", { shouldValidate: true });
    }
  }, [patients.isSuccess, selectedPatient, patientAvailable, attempt, setValue]);

  async function send(payload: StudyCreateRequest, previous: CreationAttempt | null) {
    if (activeRequests.has(storageKey)) {
      setError("Hay una solicitud de creación en curso. Espera antes de reintentar.");
      return;
    }
    activeRequests.add(storageKey);
    setSubmitting(true);
    setError(null);
    try {
      if (!crypto.randomUUID || !crypto.subtle) {
        setError("Abre el portal mediante HTTPS o localhost para crear un estudio de forma segura.");
        return;
      }
      const current = previous ?? { key: pending?.key ?? crypto.randomUUID(), payload };
      const record = { key: current.key, fingerprint: await fingerprint(current.payload, current.key) };
      if (!mounted.current) return;
      // Persist only the key and fingerprint, so clinical data stays in memory.
      try {
        const stored = sessionStorage.getItem(storageKey);
        if (pending && !stored) {
          setError("La solicitud pendiente ya fue resuelta. Vuelve a Estudios para consultar el resultado.");
          return;
        }
        const storedRecord = stored ? JSON.parse(stored) as PendingCreation : null;
        if ((pending && pending.fingerprint !== record.fingerprint) ||
          (storedRecord && (storedRecord.key !== record.key || storedRecord.fingerprint !== record.fingerprint))) {
          setError("Introduce exactamente los datos de la creación pendiente para reintentar de forma segura.");
          return;
        }
        sessionStorage.setItem(storageKey, JSON.stringify(record));
      } catch {
        setError("No se pudo guardar la solicitud para un reintento seguro. Verifica el almacenamiento de esta sesión.");
        return;
      }
      setPending(record);
      setAttempt(current);
      const created = await studiesService.createStudy(current.payload, current.key);
      if (!created || !isStudyId(created.id)) throw new Error("Respuesta de creación incompleta.");
      sessionStorage.removeItem(storageKey);
      await queryClient.invalidateQueries({ queryKey: ["studies"] });
      if (mounted.current) navigate(`${RADIOLOGY_ROUTES.studies}/${created.id}`, { replace: true });
    } catch (err) {
      const failure = creationError(err);
      setError(failure.message);
      if (!previous && !pending && !failure.uncertain) {
        sessionStorage.removeItem(storageKey);
        setPending(null);
        setAttempt(null);
        if ([403, 404].includes(extractApiError(err).status ?? 0)) {
          setValue("patient_id", "");
          void queryClient.invalidateQueries({ queryKey: ["studies"] });
        }
      }
    } finally {
      activeRequests.delete(storageKey);
      setSubmitting(false);
    }
  }

  const submit = handleSubmit((values) => {
    if (attempt || patients.isFetching || patients.isError) return;
    if (!patients.data?.data.some((patient) => patient.id === values.patient_id)) {
      setFieldError("patient_id", { message: "Selecciona un paciente autorizado." });
      return;
    }
    return send({ ...values, study_date: values.study_date || null }, null);
  });

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5 pb-8">
      <Button asChild variant="outline" size="sm" className="self-start">
        <Link to={RADIOLOGY_ROUTES.studies}><ArrowLeft aria-hidden="true" className="mr-2 h-4 w-4" />Volver a Estudios</Link>
      </Button>
      <header className="flex items-start gap-3">
        <div className="rounded-xl border border-[#27272a] bg-[#18181b] p-3 text-[#a78bfa]"><Plus aria-hidden="true" className="h-5 w-5" /></div>
        <div><h1 className="text-xl font-bold sm:text-2xl">Nuevo estudio</h1><p className="mt-1 text-sm text-[#a1a1aa]">El estudio tomográfico quedará asignado automáticamente a tu cuenta.</p></div>
      </header>
      <Card className="border-[#27272a] bg-[#0c0c0f]">
        <CardHeader><CardTitle className="text-base">Datos del estudio</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          {recovery.failed ? (
            <Alert variant="destructive"><AlertDescription>No se pudo recuperar la solicitud pendiente de esta sesión. Consulta tus estudios antes de continuar.</AlertDescription></Alert>
          ) : attempt ? (
            <div className="space-y-4">
              <p role="status" className="text-sm text-[#a1a1aa]">{submitting ? "Enviando estudio…" : "Hay una creación pendiente de confirmar. Reintenta con la misma solicitud para evitar duplicados."}</p>
              <dl className="space-y-2 break-words text-sm">
                <div><dt className="text-[#a1a1aa]">Identificador del paciente</dt><dd>{attempt.payload.patient_id}</dd></div>
                <div><dt className="text-[#a1a1aa]">Título</dt><dd>{attempt.payload.title}</dd></div>
                <div><dt className="text-[#a1a1aa]">Fecha</dt><dd>{attempt.payload.study_date ?? "Sin fecha"}</dd></div>
              </dl>
              <Button disabled={submitting} onClick={() => void send(attempt.payload, attempt)}>{submitting ? "Creando estudio…" : "Reintentar creación"}</Button>
            </div>
          ) : (
            <form noValidate onSubmit={submit} className="space-y-5">
              {pending && <Alert><AlertDescription>Hay una creación pendiente de confirmar. Introduce exactamente el mismo paciente, título y fecha para recuperar la solicitud de forma segura.</AlertDescription></Alert>}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="study-patient">Paciente autorizado *</Label>
                  {eligiblePatients.length > 0 && <Button type="button" variant="outline" size="sm" disabled={submitting || patients.isFetching} onClick={() => void patients.refetch()}>Actualizar pacientes</Button>}
                </div>
                <select id="study-patient" {...register("patient_id")} value={patientAvailable ? selectedPatient : ""} aria-required="true" aria-invalid={!!errors.patient_id} aria-describedby={errors.patient_id ? "study-patient-error" : undefined} disabled={submitting || !eligiblePatients.length} className="w-full cursor-pointer rounded-lg border border-[#27272a] bg-[#121215] px-3 py-2 text-sm text-[#fafafa] [color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] disabled:cursor-not-allowed disabled:opacity-60">
                  <option value="">Selecciona un paciente</option>
                  {eligiblePatients.map((patient) => <option key={patient.id} value={patient.id}>{patient.first_name} {patient.last_name} · {patient.patient_code}</option>)}
                </select>
                {patients.isError ? (
                  <StudyReadError error={patients.error} retry={() => void patients.refetch()} label="Reintentar pacientes" />
                ) : patients.isPending ? <StudyLoading label="Consultando pacientes autorizados…" /> : (
                  <>
                    {patients.isFetching && <p role="status" className="text-xs text-[#a1a1aa]">Actualizando pacientes autorizados…</p>}
                    {!eligiblePatients.length && !patients.isFetching && <div className="space-y-2"><p role="status" className="text-sm text-[#a1a1aa]">No hay pacientes autorizados para tu cuenta en esta página. Si esperabas encontrar un paciente, comprueba que tenga acceso clínico concedido a tu cuenta.</p><Button type="button" variant="outline" size="sm" onClick={() => void patients.refetch()}>Actualizar pacientes</Button></div>}
                    {patients.data.total > 20 && <PaginationBar page={page} size={20} total={patients.data.total} itemLabel="pacientes" onPageChange={(next) => { setValue("patient_id", ""); setPage(next); }} />}
                  </>
                )}
                {errors.patient_id && <p id="study-patient-error" role="alert" className="text-sm text-[#fca5a5]">{errors.patient_id.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="study-title">Título *</Label>
                <Input id="study-title" {...register("title")} maxLength={120} aria-required="true" aria-invalid={!!errors.title} aria-describedby={errors.title ? "study-title-error" : undefined} disabled={submitting} />
                {errors.title && <p id="study-title-error" role="alert" className="text-sm text-[#fca5a5]">{errors.title.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="study-date">Fecha del estudio (opcional)</Label>
                <Input id="study-date" type="date" max={getTodayLocalIsoDate()} {...register("study_date")} aria-invalid={!!errors.study_date} aria-describedby={errors.study_date ? "study-date-error" : undefined} disabled={submitting} className="[color-scheme:dark]" />
                {errors.study_date && <p id="study-date-error" role="alert" className="text-sm text-[#fca5a5]">{errors.study_date.message}</p>}
              </div>
              <Button type="submit" disabled={submitting || patients.isFetching || patients.isError || !patients.data?.data.length}>{pending ? "Reintentar creación" : "Crear estudio"}</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
