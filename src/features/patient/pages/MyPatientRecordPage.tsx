import { Link } from "react-router-dom";
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  FileBadge2,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { extractApiError } from "@/lib/api/errors";
import { formatDateTime, formatIsoDate } from "@/lib/formatters";
import { ProfileAvatar } from "@/features/profile/components/ProfileAvatar";
import { useProfilePhoto } from "@/features/profile/hooks/useProfilePhoto";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PatientStatusBadge } from "../components/PatientStatusBadge";
import { useMyPatientQuery } from "../hooks/usePatients";
import { formatPatientErrorMessage, PATIENT_SEX_OPTIONS } from "../schemas/patient.schemas";
import type { PatientSex } from "../types";

function formatPatientSexLabel(sex: PatientSex | null | undefined): string {
  if (!sex) return "No especificado";
  const match = PATIENT_SEX_OPTIONS.find((opt) => opt.value === sex);
  return match ? match.label : sex;
}

export function MyPatientRecordPage() {
  const { user } = useAuth();
  const isPatient = Boolean(user?.roles?.includes("PATIENT"));

  const myPatientQuery = useMyPatientQuery({ enabled: isPatient });
  const ownProfilePhoto = useProfilePhoto({
    userId: user?.id ?? null,
    enabled: Boolean(isPatient && user?.id && myPatientQuery.data?.has_profile_photo === true),
  });

  if (!isPatient) {
    return (
      <div className="flex flex-col w-full max-w-4xl gap-5">
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <ShieldAlert className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs">
            Acceso restringido: esta sección es exclusiva para usuarios autenticados con el rol{" "}
            <code className="font-mono">PATIENT</code>.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const accountName =
    user?.first_name || user?.last_name
      ? `${user.first_name || ""} ${user.last_name || ""}`.trim()
      : user?.email || "Paciente";

  if (myPatientQuery.isLoading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs font-mono text-[#a1a1aa]">
        <Loader2 className="w-7 h-7 animate-spin text-[#a78bfa]" />
        <span>Cargando tu expediente administrativo...</span>
      </div>
    );
  }

  if (myPatientQuery.isError) {
    const parsedError = extractApiError(
      myPatientQuery.error,
      "No se pudo consultar tu expediente de paciente."
    );

    if (parsedError.status === 404) {
      return (
        <div className="flex flex-col w-full max-w-4xl gap-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
              Mi Expediente Administrativo
            </h1>
            <p className="text-xs sm:text-sm text-[#a1a1aa]">
              Consulta en solo lectura los datos administrativos asociados a tu cuenta de portal.
            </p>
          </div>

          <Card className="bg-[#0c0c0f] border-[#27272a] shadow-sm">
            <CardContent className="p-8 flex flex-col items-center text-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa]">
                <FileBadge2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h2 className="text-base font-semibold text-[#fafafa]">
                  Expediente aún no vinculado o no disponible
                </h2>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  Tu cuenta (<span className="font-mono text-[#fafafa]">{user?.email}</span>) aún no
                  tiene un expediente de paciente vinculado o el registro se encuentra archivado.
                  Contacta con la administración del centro clínico para completar la vinculación.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => myPatientQuery.refetch()}
                  disabled={myPatientQuery.isFetching}
                  className="h-9 px-4 bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs text-[#fafafa] gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${myPatientQuery.isFetching ? "animate-spin text-[#a78bfa]" : ""}`}
                  />
                  <span>Reintentar</span>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-9 px-4 bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs text-[#fafafa]"
                >
                  <Link to="/session" className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#34d399]" />
                    <span>Mi Perfil y Seguridad</span>
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    const errorMessage =
      parsedError.status === 500
        ? "Ocurrió un error interno en el servidor al consultar tu expediente. Intenta nuevamente."
        : formatPatientErrorMessage(
            myPatientQuery.error,
            "No se pudo consultar tu expediente administrativo."
          );

    return (
      <div className="flex flex-col w-full max-w-4xl gap-5">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
          Mi Expediente Administrativo
        </h1>
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>{errorMessage}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => myPatientQuery.refetch()}
              className="h-7 px-2.5 border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] text-xs self-start sm:self-auto"
            >
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const patient = myPatientQuery.data;
  if (!patient) {
    return null;
  }

  const fullName = `${patient.first_name} ${patient.last_name}`.trim();

  return (
    <div className="flex flex-col w-full max-w-4xl gap-6 pb-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
              Mi Expediente Administrativo
            </h1>
            <Badge variant="clinical" className="font-mono text-[10px] px-2 py-0.5">
              SOLO LECTURA
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#a1a1aa]">
            Sesión iniciada como <strong className="text-[#fafafa]">{accountName}</strong>{" "}
            (<span className="font-mono">{user?.email}</span>). Datos públicos sincronizados desde
            LungSeg.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 self-start lg:self-auto shrink-0">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 px-3 bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs text-[#fafafa]"
          >
            <Link to="/my-studies" className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#a78bfa]" />
              <span>Mis Estudios</span>
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 px-3 bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs text-[#fafafa]"
          >
            <Link to="/session" className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#34d399]" />
              <span>Mi Perfil y Seguridad</span>
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => myPatientQuery.refetch()}
            disabled={myPatientQuery.isFetching}
            className="h-9 px-3.5 bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs text-[#fafafa] gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${myPatientQuery.isFetching ? "animate-spin text-[#a78bfa]" : ""}`}
            />
            <span>Actualizar</span>
          </Button>
        </div>
      </div>

      {/* Patient Public Identity Banner */}
      <Card className="bg-[#121215] border-[#27272a] shadow-sm">
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <ProfileAvatar
              firstName={patient.first_name}
              lastName={patient.last_name}
              photoUrl={ownProfilePhoto.photoUrl}
              isLoading={ownProfilePhoto.isLoading}
              onImageLoad={ownProfilePhoto.onImageLoad}
              onImageError={ownProfilePhoto.onImageError}
              className="w-14 h-14 rounded-2xl text-lg font-bold font-mono"
              fallbackClassName="bg-[#18181b] border-[#27272a] text-[#a78bfa]"
            />
            <div className="flex flex-col gap-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-bold tracking-tight text-[#fafafa] truncate">
                  {fullName}
                </h2>
                <PatientStatusBadge status={patient.status} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <Badge variant="outline" className="border-[#27272a] bg-[#09090b] text-[#a78bfa]">
                  {patient.patient_code}
                </Badge>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#34d399]">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Cuenta portal vinculada</span>
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Public Administrative Record Fields */}
      <Card className="bg-[#0c0c0f] border-[#27272a] shadow-sm">
        <CardHeader className="pb-4 border-b border-[#18181b]">
          <CardTitle className="text-base font-semibold text-[#fafafa]">
            Datos Registrados del Expediente
          </CardTitle>
          <CardDescription className="text-xs text-[#a1a1aa]">
            Para solicitar correcciones de tus datos administrativos, contacta al personal de
            admisión de tu centro clínico.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                Código de paciente
              </dt>
              <dd className="text-sm font-mono font-semibold text-[#a78bfa]">
                {patient.patient_code}
              </dd>
            </div>

            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <UserRound className="w-3 h-3" />
                <span>Nombre completo</span>
              </dt>
              <dd className="text-sm font-medium text-[#fafafa]">{fullName}</dd>
            </div>

            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <Calendar className="w-3 h-3" />
                <span>Fecha de nacimiento</span>
              </dt>
              <dd className="text-sm font-mono text-[#fafafa]">
                {formatIsoDate(patient.birth_date, "No especificada")}
              </dd>
            </div>

            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                Sexo demográfico
              </dt>
              <dd className="text-sm text-[#fafafa]">{formatPatientSexLabel(patient.sex)}</dd>
            </div>

            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                Estado administrativo
              </dt>
              <dd className="pt-0.5">
                <PatientStatusBadge status={patient.status} />
              </dd>
            </div>

            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <CalendarClock className="w-3 h-3" />
                <span>Fecha de registro</span>
              </dt>
              <dd className="text-xs font-mono text-[#fafafa]">
                {formatDateTime(patient.created_at, "-")}
              </dd>
            </div>

            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1 sm:col-span-2 lg:col-span-3">
              <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                <CalendarClock className="w-3 h-3" />
                <span>Última actualización</span>
              </dt>
              <dd className="text-xs font-mono text-[#fafafa]">
                {formatDateTime(patient.updated_at, "-")}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Privacy Notice */}
      <div className="p-4 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex items-start gap-3">
        <Lock className="w-4 h-4 text-[#34d399] shrink-0 mt-0.5" />
        <div className="flex flex-col gap-0.5 text-xs">
          <span className="font-semibold text-[#fafafa]">
            Protección de datos y acceso solo lectura
          </span>
          <span className="text-[#a1a1aa]">
            Este portal muestra exclusivamente los campos públicos autorizados de tu expediente
            administrativo. Los documentos de identificación civil permanecen protegidos.
          </span>
        </div>
      </div>
    </div>
  );
}
