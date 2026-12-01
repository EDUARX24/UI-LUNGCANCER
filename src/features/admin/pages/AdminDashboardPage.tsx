import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ClipboardList,
  Clock,
  History,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  Terminal,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useApiHealthQuery, useApiReadinessQuery } from "@/features/auth/hooks/useAuthQueries";
import { usePatientsListQuery } from "@/features/patient/hooks/usePatients";
import { extractApiError } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/formatters";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuditStreamCard } from "../components/AuditStreamCard";
import { InfrastructureStatusCard } from "../components/InfrastructureStatusCard";
import { InviteClinicianDialog } from "../components/InviteClinicianDialog";
import {
  useAdminUsersListQuery,
  useAuditEventsQuery,
  usePermissionsCatalogQuery,
  useRolesCatalogQuery,
} from "../hooks/useAdmin";
import { hasAdminPermission } from "../schemas/admin.schemas";

function formatMetricValue(
  query: { isLoading: boolean; isError: boolean; data?: { total: number } },
  enabled: boolean
): string {
  if (!enabled) return "—";
  if (query.isLoading) return "...";
  if (query.isError) return "Error";
  return String(query.data?.total ?? 0);
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false);

  const isAdmin = Boolean(user?.roles?.includes("ADMIN"));
  const canReadUsers = hasAdminPermission(user, "users:read");
  const canReadPatients = hasAdminPermission(user, "patients:read");
  const canReadRoles = hasAdminPermission(user, "roles:read");
  const canReadPermissions = hasAdminPermission(user, "permissions:read");
  const canReadAudit = hasAdminPermission(user, "audit:read");

  const healthQuery = useApiHealthQuery();
  const readinessQuery = useApiReadinessQuery();

  const usersTotalQuery = useAdminUsersListQuery({ page: 1, size: 1 }, { enabled: canReadUsers });
  const usersActiveQuery = useAdminUsersListQuery(
    { page: 1, size: 1, status: "active" },
    { enabled: canReadUsers }
  );
  const usersPendingQuery = useAdminUsersListQuery(
    { page: 1, size: 1, status: "pending" },
    { enabled: canReadUsers }
  );
  const usersSuspendedQuery = useAdminUsersListQuery(
    { page: 1, size: 1, status: "suspended" },
    { enabled: canReadUsers }
  );

  const patientsTotalQuery = usePatientsListQuery(
    { page: 1, size: 1 },
    { enabled: canReadPatients }
  );
  const patientsActiveQuery = usePatientsListQuery(
    { page: 1, size: 1, status: "active" },
    { enabled: canReadPatients }
  );
  const patientsInactiveQuery = usePatientsListQuery(
    { page: 1, size: 1, status: "inactive" },
    { enabled: canReadPatients }
  );
  const patientsArchivedQuery = usePatientsListQuery(
    { page: 1, size: 1, status: "archived" },
    { enabled: canReadPatients }
  );

  const rolesQuery = useRolesCatalogQuery(1, 1, { enabled: canReadRoles });
  const permissionsQuery = usePermissionsCatalogQuery(1, 1, { enabled: canReadPermissions });
  const auditSummaryQuery = useAuditEventsQuery({ page: 1, size: 5 }, { enabled: canReadAudit });

  if (!isAdmin) {
    return (
      <div className="flex flex-col w-full gap-5">
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: se requiere el rol administrativo (ADMIN) para consultar el panel
              de control.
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

  const isAnyFetching =
    healthQuery.isFetching ||
    readinessQuery.isFetching ||
    usersTotalQuery.isFetching ||
    patientsTotalQuery.isFetching ||
    rolesQuery.isFetching ||
    permissionsQuery.isFetching ||
    auditSummaryQuery.isFetching;

  const handleRefreshAll = () => {
    void healthQuery.refetch();
    void readinessQuery.refetch();
    if (canReadUsers) {
      void usersTotalQuery.refetch();
      void usersActiveQuery.refetch();
      void usersPendingQuery.refetch();
      void usersSuspendedQuery.refetch();
    }
    if (canReadPatients) {
      void patientsTotalQuery.refetch();
      void patientsActiveQuery.refetch();
      void patientsInactiveQuery.refetch();
      void patientsArchivedQuery.refetch();
    }
    if (canReadRoles) void rolesQuery.refetch();
    if (canReadPermissions) void permissionsQuery.refetch();
    if (canReadAudit) void auditSummaryQuery.refetch();
  };

  const apiBadgeHasError = healthQuery.isError || readinessQuery.isError;
  const apiBadgeLoading = healthQuery.isLoading || readinessQuery.isLoading;
  const latestAuditEvent = auditSummaryQuery.data?.data?.[0];

  return (
    <div className="flex flex-col w-full gap-6 lg:gap-8">
      {/* Top Command & Action Bar */}
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4 pb-2">
        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#fafafa]">
              Panel de Control de Administración
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono tracking-wider bg-[#18181b] border border-[#27272a] shrink-0 ${
                apiBadgeHasError
                  ? "text-[#fca5a5]"
                  : apiBadgeLoading
                  ? "text-[#a1a1aa]"
                  : "text-[#34d399]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  apiBadgeHasError
                    ? "bg-[#ef4444]"
                    : apiBadgeLoading
                    ? "bg-[#a1a1aa] animate-pulse"
                    : "bg-[#34d399]"
                }`}
              />
              {apiBadgeHasError
                ? "SERVICIO CON INCIDENCIA"
                : apiBadgeLoading
                ? "VERIFICANDO SERVICIO"
                : `API ${(healthQuery.data?.status || "healthy").toUpperCase()} · BD ${(
                    readinessQuery.data?.status || "ready"
                  ).toUpperCase()}`}
            </span>
          </div>
          <p className="text-xs text-[#a1a1aa] max-w-xl">
            Supervisión operativa en tiempo real de cuentas clínicas, registro de pacientes, catálogo
            RBAC, eventos de auditoría y estado del backend LungSeg.
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap xl:flex-nowrap items-center gap-2 w-full xl:w-auto shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={isAnyFetching}
            className="h-9 px-3 text-xs gap-2"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isAnyFetching ? "animate-spin text-[#a78bfa]" : "text-[#a1a1aa]"}`}
            />
            <span>Actualizar datos</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => setIsInviteDialogOpen(true)}
            className="h-9 px-3.5 text-xs gap-2"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>+ Invitar Facultativo</span>
          </Button>

          <Button asChild variant="outline" size="sm" className="h-9 px-3 text-xs gap-2">
            <Link to="/admin/audit">
              <History className="w-4 h-4 text-[#a78bfa] shrink-0" />
              <span>Ver Auditoría</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Real Operational KPIs (4 Columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Usuarios Clínicos */}
        <div className="p-5 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col justify-between gap-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#71717a]">
                Usuarios Registrados
              </span>
              {!canReadUsers ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#71717a] mt-1">
                  <Lock className="w-3.5 h-3.5" />
                  Sin permiso users:read
                </span>
              ) : usersTotalQuery.isLoading ? (
                <div className="flex items-center gap-2 mt-1 text-xs font-mono text-[#a1a1aa]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />
                  <span>Cargando...</span>
                </div>
              ) : usersTotalQuery.isError ? (
                <div className="flex flex-col gap-1 mt-1">
                  <span className="inline-flex items-center gap-1 text-xs text-[#fca5a5]">
                    <AlertCircle className="w-3.5 h-3.5 text-[#ef4444]" />
                    {extractApiError(usersTotalQuery.error, "Error al cargar usuarios").message}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void usersTotalQuery.refetch();
                      void usersActiveQuery.refetch();
                      void usersPendingQuery.refetch();
                      void usersSuspendedQuery.refetch();
                    }}
                    className="self-start text-[11px] font-mono underline text-[#fafafa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Reintentar
                  </button>
                </div>
              ) : (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold tracking-tight text-[#fafafa]">
                    {usersTotalQuery.data?.total ?? 0}
                  </span>
                  <span className="text-xs font-mono text-[#71717a]">cuentas</span>
                </div>
              )}
            </div>
            <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 bg-[#09090b]/60 -mx-5 -mb-5 p-4 rounded-b-xl border-t border-[#18181b] text-[11px] font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[#a1a1aa]">
              <span>
                Activos:{" "}
                <strong className="text-[#34d399]">
                  {formatMetricValue(usersActiveQuery, canReadUsers)}
                </strong>
              </span>
              <span>
                Pendientes:{" "}
                <strong className="text-amber-300">
                  {formatMetricValue(usersPendingQuery, canReadUsers)}
                </strong>
              </span>
              <span>
                Suspendidos:{" "}
                <strong className="text-[#fca5a5]">
                  {formatMetricValue(usersSuspendedQuery, canReadUsers)}
                </strong>
              </span>
            </div>
            <Link
              to="/admin/users"
              className="inline-flex items-center gap-1 text-[#a78bfa] hover:text-[#c4b5fd] hover:underline self-start rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <span>Abrir directorio de usuarios</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Card 2: Pacientes Registrados */}
        <div className="p-5 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col justify-between gap-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#71717a]">
                Pacientes Registrados
              </span>
              {!canReadPatients ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#71717a] mt-1">
                  <Lock className="w-3.5 h-3.5" />
                  Sin permiso patients:read
                </span>
              ) : patientsTotalQuery.isLoading ? (
                <div className="flex items-center gap-2 mt-1 text-xs font-mono text-[#a1a1aa]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />
                  <span>Cargando...</span>
                </div>
              ) : patientsTotalQuery.isError ? (
                <div className="flex flex-col gap-1 mt-1">
                  <span className="inline-flex items-center gap-1 text-xs text-[#fca5a5]">
                    <AlertCircle className="w-3.5 h-3.5 text-[#ef4444]" />
                    {extractApiError(patientsTotalQuery.error, "Error al cargar pacientes").message}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void patientsTotalQuery.refetch();
                      void patientsActiveQuery.refetch();
                      void patientsInactiveQuery.refetch();
                      void patientsArchivedQuery.refetch();
                    }}
                    className="self-start text-[11px] font-mono underline text-[#fafafa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Reintentar
                  </button>
                </div>
              ) : (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold tracking-tight text-[#fafafa]">
                    {patientsTotalQuery.data?.total ?? 0}
                  </span>
                  <span className="text-xs font-mono text-[#71717a]">expedientes</span>
                </div>
              )}
            </div>
            <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 bg-[#09090b]/60 -mx-5 -mb-5 p-4 rounded-b-xl border-t border-[#18181b] text-[11px] font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[#a1a1aa]">
              <span>
                Activos:{" "}
                <strong className="text-[#34d399]">
                  {formatMetricValue(patientsActiveQuery, canReadPatients)}
                </strong>
              </span>
              <span>
                Inactivos:{" "}
                <strong className="text-amber-300">
                  {formatMetricValue(patientsInactiveQuery, canReadPatients)}
                </strong>
              </span>
              <span>
                Archivados:{" "}
                <strong className="text-[#fafafa]">
                  {formatMetricValue(patientsArchivedQuery, canReadPatients)}
                </strong>
              </span>
            </div>
            <Link
              to="/admin/patients"
              className="inline-flex items-center gap-1 text-[#a78bfa] hover:text-[#c4b5fd] hover:underline self-start rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <span>Abrir directorio de pacientes</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Card 3: Catálogo RBAC */}
        <div className="p-5 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col justify-between gap-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#71717a]">
                Catálogo RBAC
              </span>
              {!canReadRoles && !canReadPermissions ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#71717a] mt-1">
                  <Lock className="w-3.5 h-3.5" />
                  Sin permiso RBAC
                </span>
              ) : rolesQuery.isLoading ? (
                <div className="flex items-center gap-2 mt-1 text-xs font-mono text-[#a1a1aa]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />
                  <span>Cargando...</span>
                </div>
              ) : rolesQuery.isError ? (
                <div className="flex flex-col gap-1 mt-1">
                  <span className="inline-flex items-center gap-1 text-xs text-[#fca5a5]">
                    <AlertCircle className="w-3.5 h-3.5 text-[#ef4444]" />
                    {extractApiError(rolesQuery.error, "Error al cargar roles").message}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void rolesQuery.refetch();
                      void permissionsQuery.refetch();
                    }}
                    className="self-start text-[11px] font-mono underline text-[#fafafa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Reintentar
                  </button>
                </div>
              ) : (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold tracking-tight text-[#fafafa]">
                    {rolesQuery.data?.total ?? 0}
                  </span>
                  <span className="text-xs font-mono text-[#71717a]">roles definidos</span>
                </div>
              )}
            </div>
            <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#34d399] shrink-0">
              <Shield className="w-4 h-4" />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 bg-[#09090b]/60 -mx-5 -mb-5 p-4 rounded-b-xl border-t border-[#18181b] text-[11px] font-mono">
            <div className="flex items-center justify-between gap-2 text-[#a1a1aa]">
              <span>Permisos granulares:</span>
              {permissionsQuery.isError ? (
                <button
                  type="button"
                  onClick={() => void permissionsQuery.refetch()}
                  className="text-[#fca5a5] underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                >
                  Error · Reintentar
                </button>
              ) : (
                <strong className="text-[#34d399]">
                  {formatMetricValue(permissionsQuery, canReadPermissions)}
                </strong>
              )}
            </div>
            <Link
              to="/admin/roles"
              className="inline-flex items-center gap-1 text-[#a78bfa] hover:text-[#c4b5fd] hover:underline self-start rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <span>Consultar catálogo RBAC</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Card 4: Eventos de Auditoría */}
        <div className="p-5 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col justify-between gap-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#71717a]">
                Eventos de Auditoría
              </span>
              {!canReadAudit ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#71717a] mt-1">
                  <Lock className="w-3.5 h-3.5" />
                  Sin permiso audit:read
                </span>
              ) : auditSummaryQuery.isLoading ? (
                <div className="flex items-center gap-2 mt-1 text-xs font-mono text-[#a1a1aa]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />
                  <span>Cargando...</span>
                </div>
              ) : auditSummaryQuery.isError ? (
                <div className="flex flex-col gap-1 mt-1">
                  <span className="inline-flex items-center gap-1 text-xs text-[#fca5a5]">
                    <AlertCircle className="w-3.5 h-3.5 text-[#ef4444]" />
                    {extractApiError(auditSummaryQuery.error, "Error al cargar auditoría").message}
                  </span>
                  <button
                    type="button"
                    onClick={() => void auditSummaryQuery.refetch()}
                    className="self-start text-[11px] font-mono underline text-[#fafafa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Reintentar
                  </button>
                </div>
              ) : (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold tracking-tight text-[#fafafa]">
                    {auditSummaryQuery.data?.total ?? 0}
                  </span>
                  <span className="text-xs font-mono text-[#71717a]">registros</span>
                </div>
              )}
            </div>
            <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
              <History className="w-4 h-4" />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 bg-[#09090b]/60 -mx-5 -mb-5 p-4 rounded-b-xl border-t border-[#18181b] text-[11px] font-mono">
            <div className="flex flex-col gap-0.5 text-[#a1a1aa]">
              <span className="break-words text-[#a1a1aa]">
                {latestAuditEvent
                  ? `Último: ${latestAuditEvent.event_type}`
                  : "Sin eventos recientes"}
              </span>
              {latestAuditEvent && (
                <span className="text-[#8b8b94]">
                  {formatDateTime(latestAuditEvent.occurred_at, "-")}
                </span>
              )}
            </div>
            <Link
              to="/admin/audit"
              className="inline-flex items-center gap-1 text-[#a78bfa] hover:text-[#c4b5fd] hover:underline self-start rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <span>Explorar trazabilidad</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* Main Operational Grid (Balanced Desktop Split for Status Card Readability) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 flex flex-col gap-6 min-w-0">
          {/* Functional Admin Shortcuts */}
          <section
            aria-label="Accesos rápidos de administración"
            className="p-4 sm:p-6 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col gap-5 shadow-sm"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#18181b]">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-[#fafafa]">
                  Gestión Operativa de LungSeg
                </h2>
                <p className="text-xs text-[#a1a1aa]">
                  Accesos directos a los módulos administrativos conectados con FastAPI.
                </p>
              </div>
              <Badge variant="clinical" className="self-start sm:self-auto font-mono text-[10px]">
                RBAC ADMIN
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Link
                to="/admin/users"
                className="p-4 rounded-xl bg-[#09090b] hover:bg-[#121215] border border-[#27272a] hover:border-[#a78bfa]/40 transition-colors flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#fafafa]">
                    <Users className="w-4 h-4 text-[#a78bfa]" />
                    <span>Usuarios y Roles Clínicos</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#71717a]" />
                </div>
                <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                  Consulta cuentas médicas, edita perfiles, cambia estados operativos y asigna o
                  revoca roles.
                </p>
              </Link>

              <Link
                to="/admin/patients"
                className="p-4 rounded-xl bg-[#09090b] hover:bg-[#121215] border border-[#27272a] hover:border-[#a78bfa]/40 transition-colors flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#fafafa]">
                    <ClipboardList className="w-4 h-4 text-[#a78bfa]" />
                    <span>Directorio y Alta de Pacientes</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#71717a]" />
                </div>
                <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                  Administra expedientes públicos, transiciones de estado y vinculación 1:1 con
                  cuentas del portal.
                </p>
              </Link>

              <Link
                to="/admin/roles"
                className="p-4 rounded-xl bg-[#09090b] hover:bg-[#121215] border border-[#27272a] hover:border-[#34d399]/40 transition-colors flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#fafafa]">
                    <Shield className="w-4 h-4 text-[#34d399]" />
                    <span>Catálogo de Roles y Permisos</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#71717a]" />
                </div>
                <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                  Revisa en solo lectura los roles institucionales y permisos granulares registrados
                  en el servidor.
                </p>
              </Link>

              <Link
                to="/session"
                className="p-4 rounded-xl bg-[#09090b] hover:bg-[#121215] border border-[#27272a] hover:border-[#34d399]/40 transition-colors flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#fafafa]">
                    <Terminal className="w-4 h-4 text-[#34d399]" />
                    <span>Sesión y Dispositivos Activos</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#71717a]" />
                </div>
                <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                  Verifica tu perfil autenticado, renueva tokens y revoca sesiones activas en otros
                  dispositivos.
                </p>
              </Link>
            </div>
          </section>

          {/* Honest Pending Clinical Modules Notice (Replaces simulated chart & CT queue) */}
          <section
            aria-label="Estado de módulos clínicos futuros"
            className="p-4 sm:p-6 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col gap-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#fafafa]">
                    Módulos de Imagenología TC e Inferencia IA
                  </h2>
                  <p className="text-[11px] font-mono text-[#71717a]">
                    ESTADO ACTUAL: NO HABILITADOS EN BACKEND
                  </p>
                </div>
              </div>
              <Activity className="w-4 h-4 text-[#71717a] shrink-0" />
            </div>

            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              Los gráficos de rendimiento de Segmentación de nódulos pulmonares mediante IA, colas de
              estudios tomográficos y telemetría especializada no se muestran en este panel porque
              los endpoints clínicos correspondientes todavía no están publicados en la API. Una vez
              disponibles, se integrarán con datos reales del servidor.
            </p>
          </section>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 flex flex-col gap-6 min-w-0">
          <InfrastructureStatusCard />
          <AuditStreamCard enabled={canReadAudit} />
        </div>
      </div>

      {/* Clinician Invitation Dialog */}
      <InviteClinicianDialog
        isOpen={isInviteDialogOpen}
        onClose={() => setIsInviteDialogOpen(false)}
      />
    </div>
  );
}
