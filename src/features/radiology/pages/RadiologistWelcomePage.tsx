import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Clock,
  Cpu,
  Database,
  Info,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Terminal,
  UserRound,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useApiHealthQuery, useApiReadinessQuery } from "@/features/auth/hooks/useAuthQueries";
import { extractApiError } from "@/lib/api/errors";
import { ProfileAvatar } from "@/features/profile/components/ProfileAvatar";
import { useProfilePhoto } from "@/features/profile/hooks/useProfilePhoto";
import { RADIOLOGY_ROUTES } from "../config/radiologyNavigation";

export function RadiologistWelcomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const roles = user?.roles ?? [];
  const isRadiologist = roles.includes("RADIOLOGIST");
  const hasAdminRole = roles.includes("ADMIN");
  const hasPatientRole = roles.includes("PATIENT");

  const healthQuery = useApiHealthQuery({ staleTime: 60 * 1000 });
  const readinessQuery = useApiReadinessQuery({ staleTime: 60 * 1000 });
  const ownProfilePhoto = useProfilePhoto({
    userId: user?.id ?? null,
    enabled: Boolean(isRadiologist && user?.id),
  });

  if (!isRadiologist) {
    return (
      <div className="flex flex-col w-full max-w-4xl gap-5">
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: se requiere el rol clínico RADIOLOGIST para acceder a la estación
              radiológica.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate("/forbidden")}
              className="self-start sm:self-auto"
            >
              Ver detalles de acceso
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const displayName =
    user?.first_name || user?.last_name
      ? `${user.first_name || ""} ${user.last_name || ""}`.trim()
      : user?.email || "Especialista";

  const isRefreshingStatus = healthQuery.isFetching || readinessQuery.isFetching;

  const handleRefreshStatus = () => {
    void healthQuery.refetch();
    void readinessQuery.refetch();
  };

  return (
    <div className="flex flex-col w-full max-w-5xl gap-6 pb-8">
      {/* Header & Personalized Welcome */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-1">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <ProfileAvatar
            firstName={user?.first_name}
            lastName={user?.last_name}
            email={user?.email}
            photoUrl={ownProfilePhoto.photoUrl}
            isLoading={ownProfilePhoto.isLoading}
            onImageLoad={ownProfilePhoto.onImageLoad}
            onImageError={ownProfilePhoto.onImageError}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl text-base sm:text-lg font-bold font-mono"
            fallbackClassName="bg-[#18181b] border-[#27272a] text-[#a78bfa]"
          />
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
                Estación Radiológica
              </h1>
              <Badge variant="clinical" className="font-mono text-[10px]">
                RADIOLOGIST
              </Badge>
              <Badge variant="success" className="font-mono text-[10px]">
                SESIÓN ACTIVA
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[#a1a1aa]">
              Bienvenido/a, <strong className="text-[#fafafa]">{displayName}</strong> (
              <span className="font-mono">{user?.email}</span>). Entorno operativo autorizado para
              tu rol clínico.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshStatus}
            disabled={isRefreshingStatus}
            className="h-9 px-3 text-xs gap-2"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshingStatus ? "animate-spin text-[#a78bfa]" : "text-[#a1a1aa]"}`}
            />
            <span>Actualizar estado</span>
          </Button>

          <Button asChild size="sm" className="h-9 px-3.5 text-xs font-mono">
            <Link to="/session" className="inline-flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5" />
              <span>Mi Sesión y Seguridad</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Main Grid: Account Summary + Backend Services Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Account Summary from /auth/me */}
        <Card className="lg:col-span-7 bg-[#0c0c0f] border-[#27272a]">
          <CardHeader className="pb-4 border-b border-[#18181b]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
                  <Stethoscope className="w-4 h-4" />
                </div>
                <div>
                  <CardTitle className="text-base">Resumen de Cuenta Clínica</CardTitle>
                  <CardDescription>
                    Identidad y roles verificados desde{" "}
                    <code className="font-mono">GET /api/v1/auth/me</code>.
                  </CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5 flex flex-col gap-4">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
                <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
                  <UserRound className="w-3 h-3" />
                  <span>Facultativo</span>
                </dt>
                <dd className="text-sm font-medium text-[#fafafa] truncate">{displayName}</dd>
              </div>

              <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
                <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                  Correo institucional
                </dt>
                <dd className="text-xs font-mono text-[#fafafa] break-all">{user?.email}</dd>
              </div>

              <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1">
                <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                  ID de cuenta
                </dt>
                <dd className="text-xs font-mono text-[#a1a1aa] break-all">{user?.id}</dd>
              </div>

              <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-1.5">
                <dt className="text-[10px] font-mono uppercase tracking-wider text-[#71717a]">
                  Roles asignados
                </dt>
                <dd className="flex flex-wrap gap-1.5">
                  {roles.map((role) => (
                    <Badge
                      key={role}
                      variant={role === "RADIOLOGIST" ? "clinical" : "outline"}
                      className="font-mono text-[10px]"
                    >
                      {role}
                    </Badge>
                  ))}
                </dd>
              </div>
            </dl>

            <div className="pt-2 border-t border-[#18181b] flex flex-wrap items-center justify-between gap-2.5">
              <Link
                to="/session"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a78bfa] hover:text-[#c4b5fd] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <span>Gestionar perfil, seguridad y sesiones activas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>

              {(hasAdminRole || hasPatientRole) && (
                <div className="flex flex-wrap items-center gap-2">
                  {hasAdminRole && (
                    <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                      <Link to="/admin">Ir a Consola Administrativa</Link>
                    </Button>
                  )}
                  {hasPatientRole && (
                    <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                      <Link to="/my-record">Ir a Mi Expediente</Link>
                    </Button>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Real Platform Health & Dependencies (/health and /ready) */}
        <Card className="lg:col-span-5 bg-[#0c0c0f] border-[#27272a]">
          <CardHeader className="pb-4 border-b border-[#18181b]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Estado de Servicios Backend</CardTitle>
                <CardDescription>
                  Disponibilidad real consultada desde <code className="font-mono">/health</code> y{" "}
                  <code className="font-mono">/ready</code>.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5 flex flex-col gap-3">
            {/* /health */}
            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#fafafa] min-w-0">
                  <Activity className="w-4 h-4 text-[#a78bfa] shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="font-medium truncate">API LungSeg</span>
                    <span className="text-[10px] font-mono text-[#71717a] truncate">
                      GET /api/v1/health
                      {healthQuery.data?.service ? ` · ${healthQuery.data.service}` : ""}
                    </span>
                  </div>
                </div>

                {healthQuery.isLoading ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#a1a1aa]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#a78bfa]" />
                    Verificando...
                  </span>
                ) : healthQuery.isError ? (
                  <span className="text-[11px] font-mono font-medium text-[#fca5a5]">
                    NO DISPONIBLE
                  </span>
                ) : (
                  <span className="text-[11px] font-mono font-medium text-[#34d399]">
                    {(healthQuery.data?.status || "healthy").toUpperCase()}
                  </span>
                )}
              </div>

              {healthQuery.isError && (
                <div className="pt-2 border-t border-[#18181b] flex items-center justify-between gap-2 text-[11px] text-[#fca5a5]">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />
                    <span className="truncate">
                      {extractApiError(healthQuery.error, "No se pudo verificar /health.").message}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void healthQuery.refetch()}
                    className="font-mono text-[10px] underline text-[#fafafa] shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Reintentar /health
                  </button>
                </div>
              )}
            </div>

            {/* /ready */}
            <div className="p-3.5 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#fafafa] min-w-0">
                  <Database className="w-4 h-4 text-[#34d399] shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="font-medium truncate">Base de Datos</span>
                    <span className="text-[10px] font-mono text-[#71717a] truncate">
                      GET /api/v1/ready
                      {readinessQuery.data?.service ? ` · ${readinessQuery.data.service}` : ""}
                    </span>
                  </div>
                </div>

                {readinessQuery.isLoading ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#a1a1aa]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#a78bfa]" />
                    Verificando...
                  </span>
                ) : readinessQuery.isError ? (
                  <span className="text-[11px] font-mono font-medium text-[#fca5a5]">
                    NO DISPONIBLE
                  </span>
                ) : (
                  <span className="text-[11px] font-mono font-medium text-[#34d399]">
                    {(readinessQuery.data?.status || "ready").toUpperCase()}
                  </span>
                )}
              </div>

              {readinessQuery.isError && (
                <div className="pt-2 border-t border-[#18181b] flex items-center justify-between gap-2 text-[11px] text-[#fca5a5]">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />
                    <span className="truncate">
                      {extractApiError(readinessQuery.error, "No se pudo verificar /ready.").message}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void readinessQuery.refetch()}
                    className="font-mono text-[10px] underline text-[#fafafa] shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Reintentar /ready
                  </button>
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-[#121215] border border-[#27272a] flex items-start gap-2 text-[11px] text-[#a1a1aa] leading-relaxed">
              <Info className="w-3.5 h-3.5 text-[#a78bfa] shrink-0 mt-0.5" />
              <span>
                <code className="font-mono text-[#fafafa]">/ready</code> comprueba únicamente la
                conectividad de base de datos del backend; no implica disponibilidad de nodos PACS,
                DICOM ni procesamiento de inferencia IA.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Future Clinical Capabilities (Clearly Marked Unavailable, No Simulated Data) */}
      <Card className="bg-[#0c0c0f] border-[#27272a]">
        <CardHeader className="pb-4 border-b border-[#18181b]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <CardTitle className="text-base">Portal Clínico en Preparación</CardTitle>
                <CardDescription>
                  Módulos diagnósticos planificados para fases posteriores cuando el backend
                  publique los endpoints correspondientes.
                </CardDescription>
              </div>
            </div>
            <Badge variant="secondary" className="font-mono text-[10px]">
              SIN DATOS SIMULADOS
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#71717a] shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-[#fafafa]">
                  Estudios Tomográficos (TC) y DICOM
                </h2>
              </div>
              <Badge variant="secondary" className="font-mono text-[10px] shrink-0">
                NO DISPONIBLE
              </Badge>
            </div>
            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              La consulta de estudios torácicos asignados, series DICOM y visor radiológico todavía
              no está habilitada en la API publicada. No se muestran listas ni pacientes ficticios.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3 text-xs">
              <Link
                to={RADIOLOGY_ROUTES.studies}
                className="inline-flex items-center gap-1 font-medium text-[#a78bfa] hover:text-[#c4b5fd] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <span>Ver sección Estudios</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to={RADIOLOGY_ROUTES.dicomViewer}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-[#a1a1aa] hover:text-[#fafafa] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <span>Visor DICOM (Reservado)</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#09090b] border border-[#27272a] flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#71717a] shrink-0">
                  <Cpu className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-[#fafafa]">
                  Segmentación de nódulos pulmonares mediante IA
                </h2>
              </div>
              <Badge variant="secondary" className="font-mono text-[10px] shrink-0">
                MODELO NO HABILITADO
              </Badge>
            </div>
            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              El flujo de segmentación de nódulos pulmonares mediante IA y las máscaras
              volumétricas se encuentran pendientes de despliegue en el backend. No se simulan
              hallazgos ni métricas clínicas.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3 text-xs">
              <Link
                to={RADIOLOGY_ROUTES.evaluations}
                className="inline-flex items-center gap-1 font-medium text-[#a78bfa] hover:text-[#c4b5fd] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <span>Ver sección Evaluaciones</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to={RADIOLOGY_ROUTES.aiValidation}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-[#a1a1aa] hover:text-[#fafafa] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <span>Validación IA (Reservado)</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Privacy & RBAC Notice */}
      <div className="p-4 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex items-start sm:items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-[#34d399] shrink-0 mt-0.5 sm:mt-0" />
        <div className="flex flex-col gap-0.5 text-xs">
          <span className="font-semibold text-[#fafafa]">
            Principio de Mínimo Privilegio (RBAC)
          </span>
          <span className="text-[#a1a1aa]">
            La estación radiológica opera estrictamente con los permisos del rol{" "}
            <code className="font-mono text-[#fafafa]">RADIOLOGIST</code>, sin acceso a rutas de
            administración ni exposición de expedientes sin autorización del servidor.
          </span>
        </div>
      </div>
    </div>
  );
}
