import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Key,
  Loader2,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  User,
} from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { setAuthTokens } from "@/lib/api/client";
import { extractApiError } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/formatters";
import { useAuth } from "../context/AuthContext";
import {
  authQueryKeys,
  useApiHealthQuery,
  useApiReadinessQuery,
  useAuthSessionsQuery,
  useRefreshTokenMutation,
  useRevokeSessionMutation,
  useSessionProfileQuery,
} from "../hooks/useAuthQueries";
import { resolvePrimaryRole } from "../utils/roleNavigation";
import { ProfilePhotoManager } from "@/features/profile/components/ProfilePhotoManager";
import type { AuthSessionItem } from "../types";

type SessionConfirmAction =
  | { type: "revoke-session"; session: AuthSessionItem }
  | { type: "logout-all" }
  | null;

const ROLE_DISPLAY_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  RADIOLOGIST: "Radiólogo",
  PATIENT: "Paciente",
};

function formatSessionErrorMessage(
  error: unknown,
  fallbackMessage: string,
  patientFriendly: boolean
): string {
  const parsed = extractApiError(error, fallbackMessage);

  if (parsed.code === "ERR_NETWORK") {
    return "No se pudo conectar con el servidor médico. Verifica tu conexión a internet e inténtalo de nuevo.";
  }

  if (parsed.status === 401) {
    return patientFriendly
      ? "Tu sesión ha expirado o ya no es válida. Por favor, inicia sesión nuevamente."
      : "No hay sesión activa o el acceso ha expirado (401). Por favor, inicia sesión.";
  }

  if (parsed.status === 403) {
    return patientFriendly
      ? "No tienes autorización para realizar esta acción o necesitas volver a iniciar sesión."
      : "Acceso o validación de seguridad rechazada (403). Vuelve a iniciar sesión para continuar.";
  }

  if (parsed.status && parsed.status >= 500) {
    return "El servidor presentó una incidencia temporal. Intenta nuevamente en unos momentos.";
  }

  return parsed.message || fallbackMessage;
}

export function SessionPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user: authUser, logout, logoutAll } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [confirmAction, setConfirmAction] = useState<SessionConfirmAction>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const profileQuery = useSessionProfileQuery();
  const user = profileQuery.data ?? (profileQuery.isError ? null : authUser ?? null);
  const roles = user?.roles ?? [];
  const primaryRole = resolvePrimaryRole(roles);
  const isPatientPrimaryView = primaryRole === "PATIENT";

  const hasAdminRole = roles.includes("ADMIN");
  const hasRadiologistRole = roles.includes("RADIOLOGIST");
  const hasPatientRole = roles.includes("PATIENT");

  const isLoading = profileQuery.isLoading;
  const profileErrorMessage = profileQuery.isError
    ? formatSessionErrorMessage(
        profileQuery.error,
        "No se pudo obtener la información de tu cuenta.",
        isPatientPrimaryView
      )
    : null;

  const sessionsQuery = useAuthSessionsQuery({ enabled: Boolean(user) });
  const sessions = sessionsQuery.data ?? [];
  const isLoadingSessions = sessionsQuery.isFetching;
  const sessionsErrorMessage = sessionsQuery.isError
    ? formatSessionErrorMessage(
        sessionsQuery.error,
        "No se pudieron cargar tus sesiones activas.",
        isPatientPrimaryView
      )
    : null;

  const healthQuery = useApiHealthQuery();
  const readinessQuery = useApiReadinessQuery({ enabled: !isPatientPrimaryView });

  const apiHealth = healthQuery.isError
    ? "unreachable"
    : healthQuery.data?.status ?? (healthQuery.isLoading ? null : "online");
  const dbReady = readinessQuery.isError
    ? "unavailable"
    : readinessQuery.data?.status ?? (readinessQuery.isLoading ? null : "ready");

  const refreshTokenMutation = useRefreshTokenMutation();
  const revokeSessionMutation = useRevokeSessionMutation();
  const isRefreshing = refreshTokenMutation.isPending;
  const revokingSessionId = revokeSessionMutation.isPending
    ? revokeSessionMutation.variables ?? null
    : null;

  const activeSessionsCount = sessions.filter((s) => !s.revoked_at).length;

  const fetchSessions = () => {
    setActionError(null);
    void sessionsQuery.refetch();
  };

  const handleRefreshToken = async () => {
    setActionError(null);
    try {
      const tokens = await refreshTokenMutation.mutateAsync();
      if (tokens.access_token) {
        toast.success(
          isPatientPrimaryView
            ? "Tu sesión se ha renovado correctamente."
            : "Tokens renovados exitosamente (HMAC CSRF verificado)"
        );
      }
    } catch (err: unknown) {
      const friendlyMsg = formatSessionErrorMessage(
        err,
        isPatientPrimaryView
          ? "No se pudo renovar tu sesión actual."
          : "Error al refrescar el token de sesión.",
        isPatientPrimaryView
      );
      setActionError(friendlyMsg);
      toast.error(friendlyMsg);
    }
  };

  const handleLogout = async (allDevices = false) => {
    setIsLoggingOut(true);
    setActionError(null);
    try {
      if (allDevices) {
        await logoutAll();
        toast.success(
          isPatientPrimaryView
            ? "Se cerraron todas tus sesiones activas."
            : "Todas las sesiones han sido cerradas"
        );
      } else {
        await logout();
        toast.success("Sesión cerrada correctamente");
      }
    } catch {
      toast.success(allDevices ? "Sesiones finalizadas" : "Sesión cerrada correctamente");
    } finally {
      setIsLoggingOut(false);
      setConfirmAction(null);
      navigate("/login");
    }
  };

  const executeRevokeSession = async (session: AuthSessionItem) => {
    setActionError(null);
    try {
      await revokeSessionMutation.mutateAsync(session.id);
      setConfirmAction(null);

      if (session.is_current) {
        setAuthTokens(null, null);
        queryClient.setQueryData(authQueryKeys.currentUser(), null);
        queryClient.clear();
        toast.success(
          isPatientPrimaryView
            ? "Tu sesión actual se cerró correctamente."
            : "Sesión actual revocada. Redirigiendo al login..."
        );
        navigate("/login");
        return;
      }

      toast.success(
        isPatientPrimaryView
          ? "El acceso en ese dispositivo se ha cerrado correctamente."
          : "Sesión remota revocada correctamente."
      );
    } catch (err) {
      const friendlyMsg = formatSessionErrorMessage(
        err,
        "No se pudo cerrar la sesión seleccionada.",
        isPatientPrimaryView
      );
      setConfirmAction(null);
      setActionError(friendlyMsg);
      toast.error(friendlyMsg);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    if (confirmAction.type === "revoke-session") {
      await executeRevokeSession(confirmAction.session);
      return;
    }
    await handleLogout(true);
  };

  const isConfirmBusy = revokeSessionMutation.isPending || isLoggingOut;

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col gap-5 sm:gap-6 py-2 sm:py-4">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#121215] border border-[#27272a] px-4 sm:px-6 py-3.5 rounded-2xl">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
            {isPatientPrimaryView ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Terminal className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-semibold text-[#fafafa] flex flex-wrap items-center gap-2">
              <span>
                {isPatientPrimaryView ? "Mi Perfil y Seguridad" : "Panel Técnico de Sesión Clínica"}
              </span>
              {isPatientPrimaryView ? (
                <Badge variant="success" className="text-[10px] py-0 px-1.5 font-mono">
                  CUENTA PROTEGIDA
                </Badge>
              ) : (
                <Badge variant="clinical" className="text-[10px] py-0 px-1.5">
                  SESIÓN CLÍNICA
                </Badge>
              )}
            </h1>
            <p className="text-[11px] text-[#a1a1aa] break-words">
              {isPatientPrimaryView
                ? "Consulta tus datos de cuenta, protege tu acceso y administra los dispositivos conectados."
                : "Estado de sesión clínica, controles de acceso y diagnóstico de conectividad backend."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono shrink-0">
          <span
            className={`w-2 h-2 rounded-full ${
              healthQuery.isError
                ? "bg-[#ef4444]"
                : healthQuery.isLoading
                ? "bg-[#a1a1aa] animate-pulse"
                : "bg-[#34d399]"
            }`}
          />
          <span className={healthQuery.isError ? "text-[#fca5a5]" : "text-[#34d399]"}>
            {isPatientPrimaryView
              ? healthQuery.isError
                ? "Servicio con incidencia"
                : healthQuery.isLoading
                ? "Verificando estado..."
                : "Portal disponible"
              : `Health: ${apiHealth ? apiHealth.toUpperCase() : "VERIFICANDO..."}`}
          </span>
        </div>
      </div>

      {profileErrorMessage && (
        <Alert variant="destructive" className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]">
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full">
            <span>{profileErrorMessage}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate("/login")}
              className="h-7 px-3 border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] text-xs self-start sm:self-auto shrink-0"
            >
              Ir a Iniciar Sesión
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert variant="destructive" className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]">
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full">
            <span>{actionError}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActionError(null)}
              className="h-7 px-2.5 text-xs text-[#fafafa] hover:bg-[#18181b] self-start sm:self-auto"
            >
              Ocultar
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
        {/* User Identity Card */}
        <div className="bg-[#121215] border border-[#27272a] p-5 sm:p-6 rounded-2xl space-y-4 text-left min-w-0 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono text-[#a78bfa]">
                <User className="w-4 h-4" />
                <span>{isPatientPrimaryView ? "MI PERFIL" : "PERFIL DE FACULTATIVO"}</span>
              </div>
              {isLoading && <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />}
            </div>

            {user ? (
              <div className="space-y-4">
                <ProfilePhotoManager
                  userId={user.id}
                  firstName={user.first_name}
                  lastName={user.last_name}
                  email={user.email}
                />

                <div className="pt-3 border-t border-[#27272a]">
                  <p className="text-base font-bold text-[#fafafa]">
                    {user.first_name || user.last_name
                      ? `${user.first_name || ""} ${user.last_name || ""}`.trim()
                      : isPatientPrimaryView
                      ? "Paciente Registrado"
                      : "Especialista Clínico"}
                  </p>
                  <p className="text-xs text-[#a1a1aa] font-mono mt-0.5 break-all">{user.email}</p>
                </div>

                <div className="pt-2 border-t border-[#27272a] space-y-2">
                  <span className="text-[11px] font-mono text-[#71717a] block">
                    {isPatientPrimaryView ? "TIPO DE CUENTA" : "ROLES ASIGNADOS"}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {roles.length > 0 ? (
                      roles.map((r) => (
                        <Badge
                          key={r}
                          variant="outline"
                          className="text-xs border-[#a78bfa]/40 text-[#c4b5fd] bg-[#a78bfa]/10"
                        >
                          {isPatientPrimaryView ? ROLE_DISPLAY_LABELS[r] || r : r}
                        </Badge>
                      ))
                    ) : (
                      <Badge variant="outline" className="text-xs text-[#71717a]">
                        SIN ROLES ESPECÍFICOS
                      </Badge>
                    )}
                  </div>
                </div>

                {!isPatientPrimaryView && (
                  <div className="pt-2 border-t border-[#27272a] text-[11px] font-mono text-[#8b8b94] space-y-1">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1">
                      <span className="shrink-0">ID de Usuario:</span>
                      <span className="text-[#fafafa] break-all sm:text-right">
                        {user.id}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#09090b] border border-[#27272a] text-center space-y-2">
                <p className="text-xs text-[#a1a1aa]">
                  No se ha cargado una sesión activa. Puedes acceder con tus credenciales.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/login")}
                  className="text-xs text-[#a78bfa] hover:underline font-mono rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                >
                  Acceder con credenciales &rarr;
                </button>
              </div>
            )}
          </div>

          {user && (
            <div className="pt-3 border-t border-[#27272a] flex flex-wrap gap-2">
              {hasAdminRole && (
                <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                  <Link to="/admin" className="inline-flex items-center gap-1.5">
                    <span>Panel Administrativo</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#a78bfa]" />
                  </Link>
                </Button>
              )}
              {hasRadiologistRole && (
                <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                  <Link to="/radiologist" className="inline-flex items-center gap-1.5">
                    <span>Estación Radiológica</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#a78bfa]" />
                  </Link>
                </Button>
              )}
              {hasPatientRole && (
                <>
                  <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                    <Link to="/my-record" className="inline-flex items-center gap-1.5">
                      <span>Mi expediente</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#a78bfa]" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                    <Link to="/my-studies" className="inline-flex items-center gap-1.5">
                      <span>Mis Estudios e Informes</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#a78bfa]" />
                    </Link>
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Security & Session Controls Card */}
        <div className="bg-[#121215] border border-[#27272a] p-5 sm:p-6 rounded-2xl space-y-4 text-left min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-mono text-[#34d399]">
              <Key className="w-4 h-4 shrink-0" />
              <span>
                {isPatientPrimaryView
                  ? "SEGURIDAD DE MI CUENTA"
                  : "ESTADO DE CREDENCIALES Y ACCIONES"}
              </span>
            </div>
          </div>

          {isPatientPrimaryView ? (
            <div className="space-y-2.5 bg-[#09090b] p-3.5 rounded-xl border border-[#27272a] text-xs">
              <div className="flex flex-wrap justify-between items-center gap-1">
                <span className="text-[#a1a1aa]">Estado de tu acceso:</span>
                <span className={user ? "text-[#34d399] font-medium" : "text-[#ef4444]"}>
                  {user ? "Sesión activa y protegida" : "Sin sesión activa"}
                </span>
              </div>
              <div className="flex flex-wrap justify-between items-center gap-1">
                <span className="text-[#a1a1aa]">Dispositivos activos:</span>
                <span className="text-[#fafafa] font-mono">{activeSessionsCount}</span>
              </div>
              <p className="text-[11px] text-[#71717a] pt-1 border-t border-[#18181b] leading-relaxed">
                Por tu seguridad, tu sesión caduca automáticamente tras un periodo sin actividad.
                Puedes cerrarla aquí o en todos tus dispositivos en cualquier momento.
              </p>
            </div>
          ) : (
            <div className="space-y-2 bg-[#09090b] p-3 rounded-xl border border-[#27272a] text-xs font-mono">
              <div className="flex flex-wrap justify-between items-center gap-1">
                <span className="text-[#71717a]">Access Token:</span>
                <span
                  className={sessionStorage.getItem("access_token") ? "text-[#34d399]" : "text-[#ef4444]"}
                >
                  {sessionStorage.getItem("access_token") ? "EN MEMORIA (JWT)" : "NO DETECTADO"}
                </span>
              </div>
              <div className="flex flex-wrap justify-between items-center gap-1">
                <span className="text-[#71717a]">CSRF Token:</span>
                <span
                  className={sessionStorage.getItem("csrf_token") ? "text-[#34d399]" : "text-[#ef4444]"}
                >
                  {sessionStorage.getItem("csrf_token") ? "ALMACENADO" : "PENDIENTE DE LOGIN"}
                </span>
              </div>
              <div className="flex flex-wrap justify-between items-center gap-1">
                <span className="text-[#71717a]">Refresh Cookie:</span>
                <span className="text-[#a78bfa]">HttpOnly · SameSite=Lax</span>
              </div>
            </div>
          )}

          <div className="pt-2 space-y-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleRefreshToken}
              disabled={isRefreshing || !user}
              className="w-full h-10 bg-[#18181b] hover:bg-[#27272a] text-[#fafafa] text-xs border-[#27272a] gap-2"
            >
              {isRefreshing ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa] shrink-0" />
              ) : (
                <RefreshCw className="w-4 h-4 text-[#a78bfa] shrink-0" />
              )}
              <span>
                {isPatientPrimaryView
                  ? "Mantener sesión activa"
                  : "Probar Renovación de Token (/auth/refresh)"}
              </span>
            </Button>

            <div className="grid grid-cols-1 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleLogout(false)}
                disabled={isLoggingOut}
                className="w-full min-h-10 h-auto py-2 px-3 bg-[#18181b] hover:bg-[#27272a] text-[#ef4444] hover:text-[#fca5a5] text-xs border-[#ef4444]/30 gap-1.5 whitespace-normal text-center leading-snug"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Cerrar Sesión</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmAction({ type: "logout-all" })}
                disabled={isLoggingOut}
                className="w-full min-h-10 h-auto py-2 px-3 bg-[#3b1111]/30 hover:bg-[#3b1111]/50 text-[#fca5a5] hover:text-[#fafafa] text-xs border-[#ef4444]/40 gap-1.5 whitespace-normal text-center leading-snug"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isPatientPrimaryView ? "Cerrar en todos mis dispositivos" : "Cerrar en Todos"}
                </span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Active Sessions Card (GET /auth/sessions & DELETE /auth/sessions/{id}) */}
      {user && (
        <div className="bg-[#121215] border border-[#27272a] p-5 sm:p-6 rounded-2xl space-y-4 text-left">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#27272a]">
            <div className="flex items-center gap-2 text-xs font-mono text-[#a78bfa]">
              <MonitorSmartphone className="w-4 h-4 shrink-0" />
              <span>
                {isPatientPrimaryView
                  ? `DISPOSITIVOS CONECTADOS (${activeSessionsCount})`
                  : `SESIONES ACTIVAS Y DISPOSITIVOS (${activeSessionsCount})`}
              </span>
            </div>
            <button
              type="button"
              onClick={fetchSessions}
              disabled={isLoadingSessions}
              className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#a1a1aa] hover:text-[#fafafa] transition-colors disabled:opacity-50 rounded px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingSessions ? "animate-spin text-[#a78bfa]" : ""}`}
              />
              <span>Actualizar</span>
            </button>
          </div>

          {sessionsErrorMessage ? (
            <Alert
              variant="destructive"
              className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
            >
              <AlertCircle className="h-4 w-4 text-[#ef4444]" />
              <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 w-full">
                <span>{sessionsErrorMessage}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={fetchSessions}
                  disabled={isLoadingSessions}
                  className="h-7 px-3 border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] text-xs self-start sm:self-auto shrink-0"
                >
                  Reintentar
                </Button>
              </AlertDescription>
            </Alert>
          ) : isLoadingSessions && sessions.length === 0 ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs font-mono text-[#a1a1aa]">
              <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />
              <span>
                {isPatientPrimaryView
                  ? "Consultando dispositivos activos..."
                  : "Cargando sesiones..."}
              </span>
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-[#71717a] py-2">
              No se encontraron sesiones registradas para esta cuenta.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {sessions.map((sessionItem) => {
                const isRevoked = Boolean(sessionItem.revoked_at);
                const deviceLabel =
                  sessionItem.user_agent ||
                  (isPatientPrimaryView ? "Navegador web autorizado" : "Navegador / Cliente HTTP");
                return (
                  <div
                    key={sessionItem.id}
                    className={`p-3.5 rounded-xl bg-[#09090b] border flex flex-col justify-between gap-3 ${
                      sessionItem.is_current ? "border-[#a78bfa]/40" : "border-[#27272a]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#fafafa] truncate">
                            {sessionItem.ip_address || "IP desconocida"}
                          </span>
                          {sessionItem.is_current && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#a78bfa]/20 text-[#c4b5fd] border border-[#a78bfa]/30">
                              {isPatientPrimaryView ? "Este dispositivo" : "Sesión actual"}
                            </span>
                          )}
                          {isRevoked && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#3b1111]/40 text-[#fca5a5] border border-[#ef4444]/30">
                              Revocada
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-[#71717a] break-all">{deviceLabel}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#18181b] text-[10px] font-mono text-[#71717a]">
                      <div className="flex flex-col">
                        <span>Iniciada: {formatDateTime(sessionItem.created_at, "-")}</span>
                        <span>Expira: {formatDateTime(sessionItem.expires_at, "-")}</span>
                      </div>

                      {!isRevoked && (
                        <button
                          type="button"
                          disabled={revokingSessionId === sessionItem.id}
                          onClick={() =>
                            setConfirmAction({ type: "revoke-session", session: sessionItem })
                          }
                          aria-label={`Revocar sesión de ${deviceLabel}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#18181b] hover:bg-[#3b1111]/40 border border-[#ef4444]/30 text-[#fca5a5] text-[11px] transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                        >
                          {revokingSessionId === sessionItem.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Trash2 className="w-3 h-3" />
                          )}
                          <span>Revocar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Footer Box: Patient Privacy Notice vs Clinical Technical Diagnostics */}
      {isPatientPrimaryView ? (
        <div className="bg-[#121215] border border-[#27272a] p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-[#a1a1aa]">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#34d399] shrink-0" />
            <span>
              Portal del Paciente LungSeg · Tu cuenta y tus accesos están protegidos de forma privada.
            </span>
          </div>
          <span className="text-[11px] font-mono text-[#71717a]">
            {healthQuery.isError ? "Servicio con incidencia temporal" : "Conexión segura activa"}
          </span>
        </div>
      ) : (
        <div className="bg-[#121215] border border-[#27272a] p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[#71717a]">
          <div className="flex items-center gap-2 min-w-0">
            <Server className="w-4 h-4 text-[#a78bfa] shrink-0" />
            <span className="break-all">
              API Clínica LungSeg · Endpoint base /api/v1 ({apiHealth ? apiHealth.toUpperCase() : "VERIFICANDO..."})
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Activity
              className={`w-4 h-4 ${
                dbReady === "unavailable" ? "text-[#ef4444]" : "text-[#34d399]"
              }`}
            />
            <span>
              PostgreSQL Neon: {dbReady ? dbReady.toUpperCase() : "VERIFICANDO..."}
            </span>
          </div>
        </div>
      )}

      {/* AlertDialog Confirmation for Revoking Individual Session or Closing All Sessions */}
      <AlertDialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open && !isConfirmBusy) {
            setConfirmAction(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.type === "logout-all"
                ? isPatientPrimaryView
                  ? "¿Cerrar sesión en todos tus dispositivos?"
                  : "¿Cerrar todas las sesiones activas?"
                : confirmAction?.session.is_current
                ? isPatientPrimaryView
                  ? "¿Cerrar tu sesión en este dispositivo?"
                  : "¿Revocar la sesión actual?"
                : isPatientPrimaryView
                ? "¿Cerrar el acceso en este dispositivo?"
                : "¿Revocar sesión remota?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.type === "logout-all" ? (
                "Se cerrará tu sesión tanto en este navegador como en cualquier otro dispositivo conectado. Tendrás que volver a iniciar sesión para acceder."
              ) : confirmAction?.type === "revoke-session" ? (
                <>
                  Estás por cerrar el acceso correspondiente a{" "}
                  <strong className="text-[#fafafa]">
                    {confirmAction.session.user_agent || "Dispositivo conectado"}
                  </strong>{" "}
                  ({confirmAction.session.ip_address || "IP desconocida"}).{" "}
                  {confirmAction.session.is_current
                    ? "Como corresponde a tu sesión actual, saldrás de la aplicación y deberás volver a iniciar sesión."
                    : "Ese dispositivo perderá el acceso de inmediato."}
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isConfirmBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isConfirmBusy}
              onClick={() => void handleConfirmAction()}
            >
              {isConfirmBusy ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Procesando...
                </span>
              ) : confirmAction?.type === "logout-all" ? (
                isPatientPrimaryView ? (
                  "Cerrar en todos"
                ) : (
                  "Confirmar cierre global"
                )
              ) : isPatientPrimaryView ? (
                "Confirmar cierre de acceso"
              ) : (
                "Confirmar revocación"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
