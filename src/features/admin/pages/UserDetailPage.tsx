import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  History,
  Loader2,
  Mail,
  Plus,
  PowerOff,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  UserCog,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/context/AuthContext";
import {
  useAdminUserDetailQuery,
  useAssignUserRoleMutation,
  useRevokeUserRoleMutation,
  useRolesCatalogQuery,
  useUpdateAdminUserMutation,
  useUpdateAdminUserStatusMutation,
  useUserAuditEventsQuery,
} from "../hooks/useAdmin";
import {
  formatAdminErrorMessage,
  userUpdateSchema,
  type UserUpdateFormData,
} from "../schemas/admin.schemas";
import type { UpdatableUserStatus } from "../types";
import { formatDateTime } from "@/lib/formatters";
import { EntityProfileAvatar } from "@/features/profile/components/EntityProfileAvatar";
import { UserStatusBadge } from "../components/UserStatusBadge";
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

type DossierTab = "overview" | "rbac" | "audit";

type UserConfirmAction =
  | { type: "status"; targetStatus: "suspended" | "disabled" }
  | { type: "revoke-role"; roleCode: string }
  | null;

const DOSSIER_TABS: ReadonlyArray<{ id: DossierTab; label: string }> = [
  { id: "overview", label: "Información General & Perfil" },
  { id: "rbac", label: "Roles & Permisos Clínicos (RBAC)" },
  { id: "audit", label: "Auditoría del Usuario" },
];

const STATUS_MENU_OPTIONS: ReadonlyArray<{
  value: UpdatableUserStatus;
  label: string;
  dot: string;
  text: string;
}> = [
  { value: "active", label: "Activo", dot: "bg-[#34d399]", text: "text-[#34d399]" },
  { value: "suspended", label: "Suspendido", dot: "bg-[#ef4444]", text: "text-[#fca5a5]" },
  { value: "disabled", label: "Deshabilitado", dot: "bg-[#71717a]", text: "text-[#a1a1aa]" },
];

export function UserDetailPage() {
  const { userId = "" } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const statusMenuId = useId();
  const statusMenuContainerRef = useRef<HTMLDivElement>(null);
  const statusTriggerRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Record<DossierTab, HTMLButtonElement | null>>({
    overview: null,
    rbac: null,
    audit: null,
  });

  const [activeTab, setActiveTab] = useState<DossierTab>("overview");
  const [isStatusMenuOpen, setIsStatusMenuOpen] = useState(false);
  const [selectedRoleToAdd, setSelectedRoleToAdd] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<UserConfirmAction>(null);

  const userQuery = useAdminUserDetailQuery(userId);

  const rolesCatalogQuery = useRolesCatalogQuery(1, 50, {
    staleTime: 5 * 60 * 1000,
  });

  const userAuditQuery = useUserAuditEventsQuery(userId, {
    page: 1,
    size: 15,
    enabled: activeTab === "audit",
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<UserUpdateFormData>({
    resolver: zodResolver(userUpdateSchema),
    defaultValues: {
      first_name: "",
      last_name: "",
      email: "",
    },
  });

  useEffect(() => {
    if (userQuery.data) {
      reset({
        first_name: userQuery.data.first_name ?? "",
        last_name: userQuery.data.last_name ?? "",
        email: userQuery.data.email ?? "",
      });
    }
  }, [userQuery.data, reset]);

  // Close status dropdown on Escape key or click outside
  useEffect(() => {
    if (!isStatusMenuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsStatusMenuOpen(false);
        statusTriggerRef.current?.focus();
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (
        statusMenuContainerRef.current &&
        !statusMenuContainerRef.current.contains(event.target as Node)
      ) {
        setIsStatusMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [isStatusMenuOpen]);

  const baseUpdateMutation = useUpdateAdminUserMutation(userId);
  const updateMutation = {
    isPending: baseUpdateMutation.isPending,
    mutate: (payload: UserUpdateFormData) =>
      baseUpdateMutation.mutate(payload, {
        onSuccess: () => {
          setFormError(null);
          const msg = "Datos del usuario actualizados correctamente.";
          setActionError(null);
          setActionSuccess(msg);
          toast.success(msg);
        },
        onError: (err) => {
          const message = formatAdminErrorMessage(
            err,
            "No se pudieron guardar los cambios del usuario."
          );
          setFormError(message);
          toast.error(message);
        },
      }),
  };

  const baseStatusMutation = useUpdateAdminUserStatusMutation();
  const statusMutation = {
    isPending: baseStatusMutation.isPending,
    mutate: (status: UpdatableUserStatus) =>
      baseStatusMutation.mutate(
        { userId, status },
        {
          onSuccess: (updated) => {
            setIsStatusMenuOpen(false);
            setPendingConfirm(null);
            setActionError(null);
            const msg = `Estado de la cuenta actualizado a "${updated.status}".`;
            setActionSuccess(msg);
            toast.success(msg);
          },
          onError: (err) => {
            setPendingConfirm(null);
            const message = formatAdminErrorMessage(
              err,
              "No se pudo cambiar el estado de la cuenta."
            );
            setActionError(message);
            toast.error(message);
          },
        }
      ),
  };

  const baseAssignRoleMutation = useAssignUserRoleMutation(userId);
  const assignRoleMutation = {
    isPending: baseAssignRoleMutation.isPending,
    mutate: (roleCode: string) =>
      baseAssignRoleMutation.mutate(roleCode, {
        onSuccess: () => {
          setSelectedRoleToAdd("");
          setActionError(null);
          const msg = `Rol ${roleCode} asignado correctamente.`;
          setActionSuccess(msg);
          toast.success(msg);
        },
        onError: (err) => {
          const message = formatAdminErrorMessage(err, "No se pudo asignar el rol.");
          setActionError(message);
          toast.error(message);
        },
      }),
  };

  const baseRevokeRoleMutation = useRevokeUserRoleMutation(userId);
  const revokeRoleMutation = {
    isPending: baseRevokeRoleMutation.isPending,
    mutate: (roleCode: string) =>
      baseRevokeRoleMutation.mutate(roleCode, {
        onSuccess: () => {
          setPendingConfirm(null);
          setActionError(null);
          const msg = `Rol ${roleCode} revocado correctamente.`;
          setActionSuccess(msg);
          toast.success(msg);
        },
        onError: (err) => {
          setPendingConfirm(null);
          const message = formatAdminErrorMessage(err, "No se pudo revocar el rol.");
          setActionError(message);
          toast.error(message);
        },
      }),
  };

  const isAnyMutationPending =
    updateMutation.isPending ||
    statusMutation.isPending ||
    assignRoleMutation.isPending ||
    revokeRoleMutation.isPending;

  const user = userQuery.data;
  const safeUserId = typeof user?.id === "string" ? user.id : userId;
  const shortUserId = safeUserId ? `${safeUserId.slice(0, 8)}...` : "N/D";
  const userRoles = Array.isArray(user?.roles) ? user.roles : [];
  const isSelf = Boolean(safeUserId && currentUser?.id === safeUserId);
  const fullName = user
    ? `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim() || user.email || safeUserId || "Usuario"
    : "";
  const availableRolesToAssign = (rolesCatalogQuery.data?.data ?? []).filter(
    (role) => !userRoles.includes(role.code)
  );

  const handleCopyId = async () => {
    if (!safeUserId) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(safeUserId);
      toast.success("ID de usuario copiado al portapapeles");
    } catch {
      toast.error("No se pudo copiar automáticamente el ID. Puedes seleccionarlo manualmente.");
    }
  };

  const requestStatusChange = (targetStatus: UpdatableUserStatus) => {
    setIsStatusMenuOpen(false);
    if (!user || user.status === targetStatus || isAnyMutationPending) return;
    setActionError(null);
    setActionSuccess(null);

    if (targetStatus === "suspended" || targetStatus === "disabled") {
      setPendingConfirm({ type: "status", targetStatus });
      return;
    }

    statusMutation.mutate("active");
  };

  const handleConfirmPendingAction = () => {
    if (!pendingConfirm || isAnyMutationPending) return;
    if (pendingConfirm.type === "status") {
      statusMutation.mutate(pendingConfirm.targetStatus);
      return;
    }
    revokeRoleMutation.mutate(pendingConfirm.roleCode);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % DOSSIER_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + DOSSIER_TABS.length) % DOSSIER_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = DOSSIER_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = DOSSIER_TABS[nextIndex];
      setActiveTab(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  };

  if (userQuery.isLoading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs font-mono text-[#a1a1aa]">
        <Loader2 className="w-7 h-7 animate-spin text-[#a78bfa]" />
        <span>Cargando expediente de usuario clínico...</span>
      </div>
    );
  }

  if (userQuery.isError || !user) {
    const message = formatAdminErrorMessage(
      userQuery.error,
      "No se encontró el expediente del usuario solicitado."
    );
    return (
      <div className="max-w-3xl mx-auto py-8 space-y-4">
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-[#a1a1aa] hover:text-[#fafafa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Directorio Clínico</span>
        </Link>
        <Alert variant="destructive" className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]">
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>{message}</span>
            <button
              type="button"
              onClick={() => userQuery.refetch()}
              className="underline font-medium text-[#fafafa] self-start sm:self-auto rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              Reintentar
            </button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full gap-6 pb-8">
      {/* Top Command & Breadcrumb Navigation Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#0c0c0f] border border-[#27272a] rounded-xl px-4 sm:px-6 py-4">
        <div className="flex flex-col gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tracking-wider text-[#71717a] uppercase">
            <span>SISTEMA</span>
            <span>/</span>
            <span>ACCESO &amp; IDENTIDAD</span>
            <span>/</span>
            <Link
              to="/admin/users"
              className="text-[#a1a1aa] hover:text-[#a78bfa] transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              DIRECTORIO CLÍNICO
            </Link>
            <span>/</span>
            <span className="text-[#a78bfa] font-medium truncate">
              EXPEDIENTE: {fullName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/admin/users"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#18181b] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver al Directorio</span>
            </Link>
            <span className="text-[#27272a] hidden sm:inline">|</span>
            <span className="inline-flex items-start gap-1.5 text-xs text-[#8b8b94] font-mono break-all">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34d399] shrink-0 mt-1.5" />
              <span>UUID: {safeUserId}</span>
            </span>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate(`/admin/audit?target_user_id=${encodeURIComponent(user.id)}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#121215] border border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#18181b] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
          >
            <History className="w-4 h-4" />
            <span>Auditoría de Actividad</span>
          </button>

          {/* Accessible Status Dropdown */}
          <div ref={statusMenuContainerRef} className="relative">
            <button
              ref={statusTriggerRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={isStatusMenuOpen}
              aria-controls={statusMenuId}
              aria-label="Cambiar estado de usuario"
              onClick={() => setIsStatusMenuOpen((prev) => !prev)}
              disabled={isAnyMutationPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#121215] border border-[#27272a] text-[#fafafa] hover:bg-[#18181b] text-xs font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <UserStatusBadge status={user.status} />
              <ChevronDown className="w-3.5 h-3.5 text-[#71717a]" />
            </button>

            {isStatusMenuOpen && (
              <div
                id={statusMenuId}
                role="menu"
                aria-label="Opciones de estado de cuenta"
                className="absolute right-0 mt-1.5 w-52 bg-[#18181b] border border-[#27272a] shadow-xl rounded-lg py-1 z-30 text-xs"
              >
                <div className="px-3 py-1.5 text-[10px] font-mono uppercase text-[#71717a]">
                  Cambiar Estado Clínico
                </div>
                {STATUS_MENU_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={user.status === opt.value}
                    disabled={isAnyMutationPending || (isSelf && opt.value !== "active")}
                    onClick={() => requestStatusChange(opt.value)}
                    className={`w-full flex items-center justify-between px-3 py-2 text-left hover:bg-[#27272a] ${opt.text} disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:bg-[#27272a] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#a78bfa]`}
                  >
                    <span className="flex items-center gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full ${opt.dot}`} />
                      {opt.label}
                    </span>
                    {user.status === opt.value && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            form="user-profile-form"
            disabled={isAnyMutationPending || !isDirty}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#a78bfa] text-[#0a0012] hover:bg-[#c4b5fd] text-xs font-semibold shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]"
          >
            {updateMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Guardar Cambios</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Alerts */}
      {actionError && (
        <Alert variant="destructive" className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]">
          <AlertCircle className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex items-center justify-between gap-2">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="underline text-[#fafafa] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              Cerrar
            </button>
          </AlertDescription>
        </Alert>
      )}

      {actionSuccess && (
        <Alert variant="success" className="bg-[#065f46]/25 border-[#34d399]/40 text-[#34d399]">
          <CheckCircle2 className="h-4 w-4 text-[#34d399]" />
          <AlertDescription className="text-xs">{actionSuccess}</AlertDescription>
        </Alert>
      )}

      {/* Hero Profile Dossier Card */}
      <div className="relative overflow-hidden rounded-xl bg-[#121215] border border-[#27272a] p-5 sm:p-6 shadow-md">
        <div
          aria-hidden="true"
          className="absolute -right-16 -top-16 w-64 h-64 bg-[#a78bfa]/5 rounded-full blur-3xl pointer-events-none"
        />
        <div className="relative flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5 min-w-0 w-full">
            <div className="relative shrink-0">
              <EntityProfileAvatar
                kind="user"
                entityId={user.id}
                hasProfilePhoto={user.has_profile_photo}
                firstName={user.first_name}
                lastName={user.last_name}
                email={user.email}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl text-xl sm:text-2xl font-bold shadow-inner font-mono"
                fallbackClassName="bg-[#18181b] border-[#27272a] text-[#a78bfa]"
              />
              <div
                className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#121215] flex items-center justify-center border border-[#27272a]"
                title={`Estado: ${user.status}`}
              >
                <span
                  className={`w-3 h-3 rounded-full ${
                    user.status === "active"
                      ? "bg-[#34d399]"
                      : user.status === "pending"
                      ? "bg-amber-400"
                      : "bg-[#ef4444]"
                  }`}
                />
              </div>
            </div>

            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#fafafa]">
                  {fullName}
                </h1>
                <UserStatusBadge status={user.status} />
                {isSelf && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#a78bfa]/15 text-[#a78bfa] text-[11px] font-mono border border-[#a78bfa]/30">
                    Tu cuenta actual
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-[#a1a1aa] font-mono">
                <div className="inline-flex items-start gap-1.5 bg-[#09090b] border border-[#27272a] px-2.5 py-1.5 rounded max-w-full">
                  <span className="text-[#8b8b94] shrink-0">ID:</span>
                  <span className="text-[#fafafa] font-medium break-all leading-snug">
                    {safeUserId}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyId()}
                    aria-label="Copiar ID de usuario"
                    className="text-[#8b8b94] hover:text-[#a78bfa] ml-1 shrink-0 mt-0.5 transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                    title="Copiar ID"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="inline-flex items-center gap-1.5 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-[#a78bfa] shrink-0" />
                  <span className="text-[#fafafa] break-all">{user.email}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start lg:items-end w-full lg:w-auto shrink-0 bg-[#09090b]/70 border border-[#27272a] p-3.5 rounded-lg gap-1.5 text-[11px] font-mono">
            <span className="text-[#71717a]">
              Último login:{" "}
              <strong className="text-[#fafafa]">{formatDateTime(user.last_login_at)}</strong>
            </span>
            <span className="text-[#71717a]">
              Correo verificado:{" "}
              <strong className="text-[#34d399]">
                {formatDateTime(user.email_verified_at, "Pendiente")}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs with ARIA Tablist Semantics */}
      <div
        role="tablist"
        aria-label="Secciones del expediente de usuario"
        className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 bg-[#0c0c0f] border border-[#27272a] p-1.5 rounded-lg text-xs font-medium"
      >
        {DOSSIER_TABS.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`user-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`user-tabpanel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`px-3 py-2 rounded-md text-left sm:whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] ${
                isSelected
                  ? "bg-[#18181b] text-[#fafafa] shadow-sm font-semibold border border-[#27272a]"
                  : "text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#121215]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`user-tabpanel-${activeTab}`}
        aria-labelledby={`user-tab-${activeTab}`}
      >
        {activeTab === "audit" ? (
          /* User Audit Tab */
          <div className="rounded-xl bg-[#0c0c0f] border border-[#27272a] p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#fafafa]">
                  Eventos de Auditoría sobre este Usuario
                </h2>
                <p className="text-[11px] text-[#71717a] font-mono">
                  GET /api/v1/audit/events?target_user_id={user.id}
                </p>
              </div>
              <Link
                to={`/admin/audit?target_user_id=${encodeURIComponent(user.id)}`}
                className="text-xs font-mono text-[#a78bfa] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                Abrir en visor completo &rarr;
              </Link>
            </div>

            {userAuditQuery.isError ? (
              <Alert
                variant="destructive"
                className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
              >
                <AlertCircle className="h-4 w-4 text-[#ef4444]" />
                <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    {formatAdminErrorMessage(
                      userAuditQuery.error,
                      "No se pudieron consultar los eventos de auditoría del usuario."
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => userAuditQuery.refetch()}
                    className="underline font-medium text-[#fafafa] self-start sm:self-auto rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Reintentar
                  </button>
                </AlertDescription>
              </Alert>
            ) : userAuditQuery.isLoading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs font-mono text-[#a1a1aa]">
                <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />
                <span>Cargando eventos...</span>
              </div>
            ) : (userAuditQuery.data?.data ?? []).length === 0 ? (
              <p className="text-xs text-[#71717a] py-6 text-center">
                No hay eventos registrados para este usuario.
              </p>
            ) : (
              <div className="divide-y divide-[#18181b]">
                {(userAuditQuery.data?.data ?? []).map((ev) => (
                  <div
                    key={ev.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#fafafa]">
                          {ev.event_type}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                            ev.outcome === "success"
                              ? "bg-[#065f46]/30 text-[#34d399]"
                              : "bg-[#3b1111]/40 text-[#fca5a5]"
                          }`}
                        >
                          {ev.outcome}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#71717a]">
                        IP: {ev.ip_address || "N/A"} · Request: {ev.request_id || "N/A"}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[#a1a1aa] shrink-0">
                      {formatDateTime(ev.occurred_at, "-")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Main Grid Content (2/3 + 1/3) */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Column (2/3) */}
            <div className="lg:col-span-2 flex flex-col gap-6 min-w-0">
              {activeTab === "overview" && (
                /* Panel 1: Personal Data (PATCH /api/v1/users/{user_id}) */
                <div className="rounded-xl bg-[#121215] border border-[#27272a] p-5 shadow-sm flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#27272a]/70">
                    <div className="flex items-center gap-2.5">
                      <UserCog className="w-5 h-5 text-[#a78bfa]" />
                      <h2 className="text-sm font-semibold tracking-tight text-[#fafafa]">
                        Datos Personales y Credencial de Acceso
                      </h2>
                    </div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#71717a] px-2 py-0.5 bg-[#18181b] rounded border border-[#27272a]">
                      PATCH /api/v1/users/{shortUserId}
                    </span>
                  </div>

                  {formError && (
                    <Alert
                      variant="destructive"
                      className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
                    >
                      <AlertCircle className="h-4 w-4 text-[#ef4444]" />
                      <AlertDescription className="text-xs">{formError}</AlertDescription>
                    </Alert>
                  )}

                  <form
                    id="user-profile-form"
                    onSubmit={handleSubmit((data) => updateMutation.mutate(data))}
                    noValidate
                    className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                  >
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="edit-first-name"
                        className="text-[11px] font-mono text-[#a1a1aa] uppercase"
                      >
                        Nombre
                      </label>
                      <input
                        id="edit-first-name"
                        type="text"
                        {...register("first_name")}
                        className={`w-full bg-[#09090b] text-xs text-[#fafafa] px-3 py-2 rounded-lg border focus-visible:outline-none focus-visible:ring-2 ${
                          errors.first_name
                            ? "border-[#ef4444] focus-visible:ring-[#ef4444]/40"
                            : "border-[#27272a] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]/40"
                        }`}
                      />
                      {errors.first_name && (
                        <span className="text-[11px] text-[#ef4444]">
                          {errors.first_name.message}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="edit-last-name"
                        className="text-[11px] font-mono text-[#a1a1aa] uppercase"
                      >
                        Apellidos
                      </label>
                      <input
                        id="edit-last-name"
                        type="text"
                        {...register("last_name")}
                        className={`w-full bg-[#09090b] text-xs text-[#fafafa] px-3 py-2 rounded-lg border focus-visible:outline-none focus-visible:ring-2 ${
                          errors.last_name
                            ? "border-[#ef4444] focus-visible:ring-[#ef4444]/40"
                            : "border-[#27272a] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]/40"
                        }`}
                      />
                      {errors.last_name && (
                        <span className="text-[11px] text-[#ef4444]">
                          {errors.last_name.message}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                      <label
                        htmlFor="edit-email"
                        className="text-[11px] font-mono text-[#a1a1aa] uppercase"
                      >
                        Correo Electrónico Institucional
                      </label>
                      <input
                        id="edit-email"
                        type="email"
                        {...register("email")}
                        className={`w-full bg-[#09090b] text-xs text-[#fafafa] px-3 py-2 rounded-lg border focus-visible:outline-none focus-visible:ring-2 ${
                          errors.email
                            ? "border-[#ef4444] focus-visible:ring-[#ef4444]/40"
                            : "border-[#27272a] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]/40"
                        }`}
                      />
                      {errors.email && (
                        <span className="text-[11px] text-[#ef4444]">{errors.email.message}</span>
                      )}
                    </div>

                    <div className="sm:col-span-2 flex flex-wrap items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={!isDirty || isAnyMutationPending}
                        onClick={() => reset()}
                        className="px-3 py-2 rounded-lg bg-[#18181b] hover:bg-[#27272a] text-xs text-[#a1a1aa] hover:text-[#fafafa] border border-[#27272a] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                      >
                        Descartar
                      </button>
                      <button
                        type="submit"
                        disabled={!isDirty || isAnyMutationPending}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#a78bfa] hover:bg-[#c4b5fd] text-[#0a0012] text-xs font-semibold transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]"
                      >
                        {updateMutation.isPending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Actualizar Datos</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Panel 2: RBAC Roles & Management */}
              <div className="rounded-xl bg-[#121215] border border-[#27272a] p-5 shadow-sm flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#27272a]/70">
                  <div className="flex items-center gap-2.5">
                    <Shield className="w-5 h-5 text-[#a78bfa] shrink-0" />
                    <div>
                      <h2 className="text-sm font-semibold tracking-tight text-[#fafafa]">
                        Roles Asignados &amp; Control RBAC
                      </h2>
                      <p className="text-[11px] text-[#71717a]">
                        PUT / DELETE /api/v1/users/{shortUserId}/roles
                      </p>
                    </div>
                  </div>

                  {/* Assign Role Inline Control */}
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Seleccionar rol para asignar"
                      value={selectedRoleToAdd}
                      onChange={(e) => setSelectedRoleToAdd(e.target.value)}
                      disabled={availableRolesToAssign.length === 0 || isAnyMutationPending}
                      className="bg-[#09090b] text-xs text-[#fafafa] border border-[#27272a] rounded-lg px-2.5 py-1.5 focus-visible:outline-none focus-visible:border-[#a78bfa] focus-visible:ring-2 focus-visible:ring-[#a78bfa]/40"
                    >
                      <option value="">
                        {availableRolesToAssign.length === 0
                          ? "Todos los roles asignados"
                          : "Seleccionar rol..."}
                      </option>
                      {availableRolesToAssign.map((r) => (
                        <option key={r.id} value={r.code}>
                          {r.code} · {r.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedRoleToAdd || isAnyMutationPending}
                      onClick={() => {
                        if (selectedRoleToAdd) {
                          assignRoleMutation.mutate(selectedRoleToAdd);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#18181b] hover:bg-[#27272a] border border-[#27272a] text-[#a78bfa] text-xs font-medium transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                    >
                      {assignRoleMutation.isPending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>Asignar Rol</span>
                    </button>
                  </div>
                </div>

                {isSelf && (
                  <p className="text-[11px] font-mono text-amber-300 bg-amber-950/30 border border-amber-800/40 px-3 py-2 rounded-lg">
                    Por seguridad, el backend impide modificar o revocar tus propios roles desde
                    esta sesión.
                  </p>
                )}

                {userRoles.length === 0 ? (
                  <div className="p-4 rounded-lg bg-[#09090b] border border-[#27272a] text-xs text-[#71717a] text-center">
                    Este usuario aún no tiene roles clínicos asignados.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {userRoles.map((roleCode, index) => {
                      const catalogMatch = rolesCatalogQuery.data?.data.find(
                        (r) => r.code === roleCode
                      );
                      return (
                        <div
                          key={roleCode}
                          className="p-4 rounded-lg bg-[#0f0f12] border border-[#27272a] flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-xs text-[#fafafa]">
                                  {catalogMatch?.name || roleCode}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                                    index === 0
                                      ? "bg-[#a78bfa] text-[#0a0012]"
                                      : "bg-[#18181b] text-[#a1a1aa] border border-[#27272a]"
                                  }`}
                                >
                                  {index === 0 ? "PRIMARIO" : "ASIGNADO"}
                                </span>
                              </div>
                              <span className="text-[11px] font-mono text-[#a78bfa] mt-0.5">
                                {roleCode}
                              </span>
                            </div>
                            <ShieldCheck className="w-4 h-4 text-[#34d399] shrink-0" />
                          </div>

                          <p className="text-[11px] text-[#a1a1aa] leading-relaxed">
                            {catalogMatch?.description ||
                              "Rol de identidad registrado en el catálogo RBAC del sistema."}
                          </p>

                          <div className="flex items-center justify-between pt-2 border-t border-[#18181b] text-[10px] font-mono text-[#71717a]">
                            <span>{catalogMatch?.is_system ? "Rol de Sistema" : "Rol Clínico"}</span>
                            <button
                              type="button"
                              disabled={isSelf || isAnyMutationPending}
                              onClick={() => {
                                setActionError(null);
                                setActionSuccess(null);
                                setPendingConfirm({ type: "revoke-role", roleCode });
                              }}
                              aria-label={`Revocar rol ${roleCode}`}
                              className="inline-flex items-center gap-1 text-[#ef4444] hover:underline disabled:opacity-40 disabled:cursor-not-allowed rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Revocar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="p-3 rounded-lg bg-[#09090b] border border-[#27272a] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[#fafafa]">
                    <CheckCircle2 className="w-4 h-4 text-[#34d399] shrink-0" />
                    <span>Consulta los permisos disponibles en el catálogo RBAC</span>
                  </div>
                  <Link
                    to="/admin/roles"
                    className="text-xs text-[#a78bfa] hover:underline font-mono rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    Ver matriz RBAC &rarr;
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Column (1/3) */}
            <div className="flex flex-col gap-6 min-w-0">
              {/* Operational Access Control */}
              <div className="rounded-xl bg-[#121215] border border-[#27272a] p-5 shadow-sm flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#27272a]/70">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#fafafa]">
                    Control de Acceso Operativo
                  </h3>
                  <span className="text-[9px] font-mono text-[#71717a]">PATCH /status</span>
                </div>

                <div className="p-3 rounded-lg bg-[#09090b] border border-[#27272a] flex items-center justify-between gap-2">
                  <span className="text-xs text-[#a1a1aa]">Estado actual:</span>
                  <UserStatusBadge status={user.status} />
                </div>

                <p className="text-[11px] text-[#71717a] leading-relaxed">
                  Suspender o deshabilitar una cuenta revoca de inmediato todas sus sesiones activas
                  en el servidor.
                </p>

                <div className="flex flex-col gap-2">
                  {user.status !== "active" && (
                    <button
                      type="button"
                      disabled={isAnyMutationPending}
                      onClick={() => requestStatusChange("active")}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#065f46]/30 text-[#34d399] hover:bg-[#065f46]/50 border border-[#065f46]/50 text-xs font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Activar / Reactivar Cuenta</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSelf || user.status === "suspended" || isAnyMutationPending}
                    onClick={() => requestStatusChange("suspended")}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#3b1111]/40 text-[#fca5a5] hover:bg-[#3b1111]/70 border border-[#ef4444]/30 text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    <Ban className="w-4 h-4" />
                    <span>Suspender Acceso Inmediato</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSelf || user.status === "disabled" || isAnyMutationPending}
                    onClick={() => requestStatusChange("disabled")}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#18181b] hover:bg-[#27272a] border border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                  >
                    <PowerOff className="w-4 h-4" />
                    <span>Deshabilitar Cuenta</span>
                  </button>
                </div>
              </div>

              {/* Metadata Card */}
              <div className="rounded-xl bg-[#121215] border border-[#27272a] p-5 shadow-sm flex flex-col gap-3 text-xs">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#fafafa] pb-2 border-b border-[#27272a]/70">
                  Trazabilidad de Cuenta
                </h3>
                <div className="space-y-2.5 font-mono text-[11px]">
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-[#71717a]">Creada:</span>
                    <span className="text-[#fafafa]">{formatDateTime(user.created_at, "-")}</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-[#71717a]">Actualizada:</span>
                    <span className="text-[#fafafa]">{formatDateTime(user.updated_at, "-")}</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-[#71717a]">Verificación email:</span>
                    <span className="text-[#34d399]">
                      {formatDateTime(user.email_verified_at, "Pendiente")}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-[#71717a]">Último acceso:</span>
                    <span className="text-[#fafafa]">{formatDateTime(user.last_login_at)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* AlertDialog Confirmation for Destructive Status Changes & Role Revocation */}
      <AlertDialog
        open={Boolean(pendingConfirm)}
        onOpenChange={(open) => {
          if (!open && !isAnyMutationPending) {
            setPendingConfirm(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingConfirm?.type === "revoke-role"
                ? `Confirmar revocación del rol ${pendingConfirm.roleCode}`
                : pendingConfirm?.targetStatus === "disabled"
                ? "Confirmar deshabilitación de cuenta"
                : "Confirmar suspensión de cuenta"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingConfirm?.type === "revoke-role" ? (
                <>
                  El usuario perderá de inmediato los privilegios asociados al rol{" "}
                  <strong className="text-[#fafafa] font-mono">{pendingConfirm.roleCode}</strong>.
                  Esta modificación quedará registrada en el log de auditoría.
                </>
              ) : pendingConfirm?.targetStatus === "disabled" ? (
                "Deshabilitar la cuenta bloqueará su inicio de sesión de forma administrativa y revocará de inmediato todas las sesiones activas en el servidor."
              ) : (
                "Suspender la cuenta revocará de inmediato todas sus sesiones activas en el servidor e impedirá el acceso hasta que un administrador la reactive."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="p-3 rounded-lg bg-[#121215] border border-[#27272a] text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#a1a1aa]">Usuario afectado:</span>
              <strong className="text-[#fafafa]">{fullName}</strong>
            </div>
            {pendingConfirm?.type === "status" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <span className="text-[#71717a]">Cambio de estado:</span>
                <span className="text-[#fca5a5]">
                  {user.status} &rarr; {pendingConfirm.targetStatus}
                </span>
              </div>
            ) : pendingConfirm?.type === "revoke-role" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <span className="text-[#71717a]">Rol a revocar:</span>
                <span className="text-[#fca5a5]">{pendingConfirm.roleCode}</span>
              </div>
            ) : null}
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isAnyMutationPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isAnyMutationPending}
              onClick={handleConfirmPendingAction}
            >
              {statusMutation.isPending || revokeRoleMutation.isPending ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Procesando...
                </span>
              ) : pendingConfirm?.type === "revoke-role" ? (
                "Revocar rol"
              ) : pendingConfirm?.targetStatus === "disabled" ? (
                "Deshabilitar cuenta"
              ) : (
                "Suspender cuenta"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
