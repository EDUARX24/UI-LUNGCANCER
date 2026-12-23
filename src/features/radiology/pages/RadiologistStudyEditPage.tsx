import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useBeforeUnload, useBlocker, useLocation, useNavigate, useParams } from "react-router-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/context/AuthContext";
import { StudyLoading, StudyReadError } from "@/features/studies/components/StudyReadUI";
import { canUpdateStudy, isStudyId, StudyScopeError, useAssignedStudyQuery } from "@/features/studies/hooks/useStudies";
import { studyUpdateSchema, type StudyUpdateValues } from "@/features/studies/schemas/study.schemas";
import { studiesService } from "@/features/studies/services/studies.service";
import type { StudyUpdateRequest, StudyView } from "@/features/studies/types";
import { extractApiError } from "@/lib/api/errors";
import { RADIOLOGY_ROUTES } from "../config/radiologyNavigation";

function EditStudyForm({ study, detailUrl }: { study: StudyView; detailUrl: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [baseline] = useState(study);
  const [error, setError] = useState<string | null>(null);
  const [accessLost, setAccessLost] = useState(false);
  const submitting = useRef(false);
  const saved = useRef(false);
  const mounted = useRef(true);
  const dateLocked = study.study_instance_uid !== null;
  const { register, handleSubmit, reset, formState: { errors, isDirty, isSubmitting } } = useForm<StudyUpdateValues>({
    resolver: zodResolver(studyUpdateSchema),
    defaultValues: { title: baseline.title, study_date: baseline.study_date ?? "" },
  });

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const blocker = useBlocker(() => !saved.current && (isDirty || submitting.current));
  useBeforeUnload((event) => {
    if (!saved.current && (isDirty || submitting.current)) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  const submit = handleSubmit(async (values) => {
    if (submitting.current || accessLost || !canUpdateStudy(user, study)) return;
    const payload: StudyUpdateRequest = {};
    if (values.title !== baseline.title) payload.title = values.title;
    const date = values.study_date || null;
    if (baseline.study_instance_uid === null && date !== baseline.study_date) payload.study_date = date;
    if (!Object.keys(payload).length) {
      reset({ title: baseline.title, study_date: baseline.study_date ?? "" });
      return;
    }

    submitting.current = true;
    setError(null);
    try {
      // Recheck authorization and current values before writing or retrying an uncertain request.
      const current = await studiesService.getStudy(study.id);
      if (!mounted.current) return;
      if (current.id !== study.id || current.assigned_radiologist_id !== user?.id) throw new StudyScopeError();
      if (!canUpdateStudy(user, current) || (payload.study_date !== undefined && current.study_instance_uid !== null)) {
        setError("El estudio ya no permite estos cambios. Vuelve al detalle para consultar su estado actual.");
        return;
      }
      if ((payload.title !== undefined && current.title !== baseline.title && current.title !== payload.title) ||
        (payload.study_date !== undefined && current.study_date !== baseline.study_date && current.study_date !== payload.study_date)) {
        setError("Los metadatos cambiaron desde que abriste el formulario. Vuelve al detalle antes de editar nuevamente.");
        return;
      }
      if (payload.title === current.title) delete payload.title;
      if (payload.study_date === current.study_date) delete payload.study_date;
      const updated = Object.keys(payload).length ? await studiesService.updateStudy(study.id, payload) : current;
      if (updated.id !== study.id || updated.assigned_radiologist_id !== user?.id) throw new StudyScopeError();
      saved.current = true;
      await queryClient.invalidateQueries({ queryKey: ["studies", "RADIOLOGIST", user?.id] });
      if (mounted.current) navigate(detailUrl, { replace: true, state: { updatedStudyId: updated.id } });
    } catch (err) {
      const failure = extractApiError(err, "No se pudo actualizar el estudio.");
      if (err instanceof StudyScopeError || [401, 403, 404].includes(failure.status ?? 0)) {
        setAccessLost(true);
        reset({ title: "", study_date: "" });
        setError(failure.status === 401 ? "Tu sesión ha expirado. Vuelve a iniciar sesión." : "Ya no tienes autorización para editar este estudio o el recurso no está disponible.");
      } else if (failure.status === 409) {
        setError("El estado del estudio impide la actualización. Consulta el detalle antes de intentar nuevamente. " + failure.message);
      } else if (failure.status === 422 || failure.status === 400) {
        setError("Revisa los datos ingresados. " + failure.message);
      } else {
        setError(failure.message + " Conservamos tus cambios. Al reintentar se consultará el estado actual del estudio.");
      }
    } finally {
      submitting.current = false;
    }
  });

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5 pb-8">
      <h1 className="text-xl font-bold sm:text-2xl">Editar estudio</h1>
      <Card className="border-[#27272a] bg-[#0c0c0f]">
        <CardHeader><CardTitle className="text-base">Datos del estudio</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          {accessLost ? <Button asChild variant="outline"><Link to={detailUrl}>Volver al detalle</Link></Button> : (
            <form noValidate onSubmit={submit} className="space-y-5">
              <p className="text-sm text-[#a1a1aa]">Paciente: {baseline.patient.first_name} {baseline.patient.last_name} · {baseline.patient.patient_code}</p>
              <div className="space-y-2">
                <Label htmlFor="edit-study-title">Título *</Label>
                <Input id="edit-study-title" {...register("title")} maxLength={120} aria-required="true" aria-invalid={!!errors.title} aria-describedby={errors.title ? "edit-study-title-error" : undefined} disabled={isSubmitting} />
                {errors.title && <p id="edit-study-title-error" role="alert" className="text-sm text-[#fca5a5]">{errors.title.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-study-date">Fecha del estudio (opcional)</Label>
                <Input id="edit-study-date" type="date" {...register("study_date")} readOnly={dateLocked} disabled={isSubmitting} aria-invalid={!!errors.study_date} aria-describedby={dateLocked ? "edit-date-locked" : errors.study_date ? "edit-study-date-error" : undefined} className="[color-scheme:dark]" />
                {dateLocked && <p id="edit-date-locked" className="text-xs text-[#a1a1aa]">La fecha está bloqueada porque el estudio tiene un UID DICOM vinculado.</p>}
                {errors.study_date && <p id="edit-study-date-error" role="alert" className="text-sm text-[#fca5a5]">{errors.study_date.message}</p>}
              </div>
              {isDirty && <p role="status" className="text-sm text-[#a1a1aa]">Tienes cambios sin guardar.</p>}
              <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={!isDirty || isSubmitting}>{isSubmitting ? "Guardando…" : "Guardar cambios"}</Button>
                <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => navigate(detailUrl)}>Cancelar</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      <AlertDialog open={blocker.state === "blocked"} onOpenChange={(open) => { if (!open && blocker.state === "blocked") blocker.reset(); }}>
        <AlertDialogContent>
          <AlertDialogTitle>{isSubmitting ? "Guardado en curso" : "Cambios sin guardar"}</AlertDialogTitle>
          <AlertDialogDescription>{isSubmitting ? "Espera a que termine el guardado." : "Si sales del formulario, perderás los cambios realizados."}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={isSubmitting} onClick={() => { if (blocker.state === "blocked") blocker.proceed(); }}>Descartar cambios</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StudyEdit({ studyId }: { studyId: string }) {
  const { user, isAuthenticated } = useAuth();
  const { search } = useLocation();
  const detail = useAssignedStudyQuery(studyId);
  const detailUrl = `${RADIOLOGY_ROUTES.studies}/${studyId}${search}`;
  const denied = !isAuthenticated || !user?.roles.includes("RADIOLOGIST") ||
    (Array.isArray(user.permissions) && (!user.permissions.includes("studies:read") || !user.permissions.includes("studies:update")));
  if (denied || (detail.data && !canUpdateStudy(user, detail.data))) {
    return <Alert variant="destructive"><AlertDescription>Acceso restringido. No tienes autorización para editar este estudio.</AlertDescription></Alert>;
  }
  if (!isStudyId(studyId)) return <Alert variant="destructive"><AlertDescription>El identificador del estudio no es válido.</AlertDescription></Alert>;
  if (detail.isError && (!detail.data || detail.error instanceof StudyScopeError || [401, 403, 404].includes(extractApiError(detail.error).status ?? 0))) {
    return <StudyReadError error={detail.error} retry={() => void detail.refetch()} label="Reintentar detalle" />;
  }
  if (!detail.data) return <StudyLoading label="Consultando detalle del estudio…" />;
  return <EditStudyForm key={`${user?.id}:${studyId}`} study={detail.data} detailUrl={detailUrl} />;
}

export function RadiologistStudyEditPage() {
  const { studyId = "" } = useParams<{ studyId: string }>();
  return <StudyEdit key={studyId.toLowerCase()} studyId={studyId.toLowerCase()} />;
}
