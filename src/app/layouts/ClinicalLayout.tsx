import { useState, useEffect } from "react";
import { Outlet, NavLink, Link, useNavigate, useLocation } from "react-router-dom";
import {
  Activity,
  LayoutDashboard,
  Users,
  Terminal,
  LogOut,
  ShieldCheck,
  FileText,
  Menu,
  X,
  Shield,
  History,
  ClipboardList,
  FileBadge2,
  Database,
  BrainCircuit,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useApiHealthQuery, useApiReadinessQuery } from "@/features/auth/hooks/useAuthQueries";
import { resolvePrimaryRole } from "@/features/auth/utils/roleNavigation";
import { ProfileAvatar } from "@/features/profile/components/ProfileAvatar";
import { useProfilePhoto } from "@/features/profile/hooks/useProfilePhoto";
import { canAccessAIModelRegistry, hasAIModelPermission } from "@/features/ai-models/utils/aiModels.utils";
import {
  RADIOLOGY_PRIMARY_NAV_ITEMS,
  RADIOLOGY_RESERVED_NAV_ITEMS,
} from "@/features/radiology/config/radiologyNavigation";

const NAV_LINK_BASE =
  "flex items-center gap-3 px-3 py-2 text-xs rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]";

function navLinkClassName({ isActive }: { isActive: boolean }) {
  return `${NAV_LINK_BASE} ${
    isActive
      ? "bg-[#18181b] text-[#fafafa] border-l-2 border-[#a78bfa] font-medium"
      : "text-[#a1a1aa] hover:bg-[#121215] hover:text-[#fafafa]"
  }`;
}

export function ClinicalLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const healthQuery = useApiHealthQuery({ staleTime: 60 * 1000 });
  const readinessQuery = useApiReadinessQuery({ staleTime: 60 * 1000 });
  const profilePhoto = useProfilePhoto({
    userId: user?.id ?? null,
    enabled: Boolean(user?.id),
  });

  // Close mobile drawer on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  // Close mobile drawer on Escape key
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileMenuOpen]);

  const roles = user?.roles ?? [];
  const hasAdminRole = roles.includes("ADMIN");
  const hasRadiologistRole = roles.includes("RADIOLOGIST");
  const hasPatientRole = roles.includes("PATIENT");
  const primaryRole = resolvePrimaryRole(roles);
  const isPatientOnly = hasPatientRole && !hasAdminRole && !hasRadiologistRole;

  const portalSubtitle =
    primaryRole === "ADMIN"
      ? "Consola Administrativa"
      : primaryRole === "RADIOLOGIST"
      ? "Estación Radiológica"
      : primaryRole === "PATIENT"
      ? "Portal del Paciente"
      : "Sesión Clínica";

  const handleLogoutClick = async () => {
    try {
      await logout();
      toast.success("Sesión cerrada correctamente");
    } finally {
      navigate("/login");
    }
  };

  const displayName =
    user?.first_name || user?.last_name
      ? `${user.first_name || ""} ${user.last_name || ""}`.trim()
      : user?.email?.split("@")[0] || (isPatientOnly ? "Paciente" : "Facultativo");

  const badgeRole = primaryRole === "USER" ? roles[0] || "USUARIO" : primaryRole;

  const apiStatusLabel = healthQuery.isLoading
    ? "Verificando..."
    : healthQuery.isError
    ? "No disponible"
    : (healthQuery.data?.status || "healthy").toUpperCase();

  const dbStatusLabel = readinessQuery.isLoading
    ? "Verificando..."
    : readinessQuery.isError
    ? "No disponible"
    : (readinessQuery.data?.status || "ready").toUpperCase();

  const serviceHasError = healthQuery.isError || readinessQuery.isError;
  const serviceIsLoading = healthQuery.isLoading || readinessQuery.isLoading;

  return (
    <div className="min-h-screen bg-[#09090b] text-[#fafafa] flex font-sans antialiased selection:bg-[#a78bfa]/25 selection:text-[#c4b5fd] overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-3.5 focus:py-2 focus:rounded-lg focus:bg-[#a78bfa] focus:text-[#0a0012] focus:text-xs focus:font-semibold focus:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fafafa]"
      >
        Saltar al contenido
      </a>
      {/* Mobile Drawer Backdrop */}
      {isMobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
        />
      )}

      {/* Sidebar (Desktop fixed w-72, Mobile/Tablet slide-over drawer) */}
      <aside
        aria-label="Navegación clínica"
        className={`fixed left-0 top-0 h-full w-72 max-w-[85vw] bg-[#0c0c0f] border-r border-[#27272a] z-50 flex flex-col justify-between select-none overflow-y-auto transition-transform duration-200 ease-out lg:translate-x-0 ${
          isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col">
          {/* Brand Header */}
          <div className="h-16 px-4 sm:px-5 flex items-center gap-3 border-b border-[#27272a] bg-[#09090b]/60 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shadow-sm shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-[#fafafa] truncate">
                  PulmoScan <span className="text-[#a78bfa]">AI</span>
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#18181b] text-[#a78bfa] border border-[#27272a] shrink-0">
                  v2.4
                </span>
              </div>
              <span className="text-[10px] font-mono text-[#a1a1aa] truncate uppercase tracking-wider">
                {portalSubtitle}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label="Cerrar menú de navegación"
              className="lg:hidden p-1.5 rounded-lg text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#18181b] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Role-Scoped Navigation Links */}
          <div className="px-3 py-4 flex flex-col gap-5">
            {hasAdminRole && (
              <div>
                <div className="px-3 pb-2 text-[10px] font-mono uppercase tracking-wider text-[#8b8b94]">
                  Administración Clínica
                </div>
                <nav aria-label="Navegación administrativa" className="flex flex-col gap-1">
                  <NavLink to="/admin" end className={navLinkClassName}>
                    <LayoutDashboard className="w-4 h-4 text-[#a78bfa]" />
                    <span>Panel Administrativo</span>
                  </NavLink>

                  <NavLink to="/admin/users" className={navLinkClassName}>
                    <Users className="w-4 h-4 text-[#a78bfa]" />
                    <span>Usuarios &amp; Roles Clínicos</span>
                  </NavLink>

                  <NavLink to="/admin/patients" className={navLinkClassName}>
                    <ClipboardList className="w-4 h-4 text-[#a78bfa]" />
                    <span>Directorio de Pacientes</span>
                  </NavLink>

                  <NavLink to="/admin/roles" className={navLinkClassName}>
                    <Shield className="w-4 h-4 text-[#34d399]" />
                    <span>Catálogo RBAC</span>
                  </NavLink>

                  {(canAccessAIModelRegistry(user) || hasAIModelPermission(user, "ai_models:read_default")) && (
                    <NavLink to="/admin/ai-models" className={navLinkClassName}>
                      <BrainCircuit className="w-4 h-4 text-[#a78bfa]" aria-hidden="true" />
                      <span>Modelos IA</span>
                    </NavLink>
                  )}

                  <NavLink to="/admin/audit" className={navLinkClassName}>
                    <History className="w-4 h-4 text-[#a78bfa]" />
                    <span>Auditoría &amp; Seguridad</span>
                  </NavLink>
                </nav>
              </div>
            )}

            {hasRadiologistRole && (
              <div className="flex flex-col gap-4">
                <div>
                  <div className="px-3 pb-2 text-[10px] font-mono uppercase tracking-wider text-[#8b8b94]">
                    Radiología
                  </div>
                  <nav aria-label="Navegación radiológica" className="flex flex-col gap-1">
                    {RADIOLOGY_PRIMARY_NAV_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.id}
                          to={item.to}
                          end={item.end}
                          className={navLinkClassName}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              item.id === "profile" ? "text-[#34d399]" : "text-[#a78bfa]"
                            }`}
                          />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </nav>
                </div>

                <div>
                  <div className="px-3 pb-2 text-[10px] font-mono uppercase tracking-wider text-[#8b8b94]">
                    Diagnóstico (Reservado)
                  </div>
                  <nav
                    aria-label="Navegación reservada de radiología"
                    className="flex flex-col gap-1"
                  >
                    {RADIOLOGY_RESERVED_NAV_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink key={item.id} to={item.to} className={navLinkClassName}>
                          <Icon className="w-4 h-4 shrink-0 text-[#8b8b94]" />
                          <span className="flex-1 truncate">{item.label}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase bg-[#18181b] text-[#8b8b94] border border-[#27272a] shrink-0">
                            {item.statusTag}
                          </span>
                        </NavLink>
                      );
                    })}
                  </nav>
                </div>
              </div>
            )}

            {hasPatientRole && (
              <div>
                <div className="px-3 pb-2 text-[10px] font-mono uppercase tracking-wider text-[#8b8b94]">
                  Servicios del Paciente
                </div>
                <nav aria-label="Navegación del paciente" className="flex flex-col gap-1">
                  <NavLink to="/my-record" end className={navLinkClassName}>
                    <FileBadge2 className="w-4 h-4 text-[#a78bfa]" />
                    <span>Mi expediente</span>
                  </NavLink>

                  <NavLink to="/my-studies" end className={navLinkClassName}>
                    <FileText className="w-4 h-4 text-[#a78bfa]" />
                    <span>Mis Estudios e Informes</span>
                  </NavLink>
                </nav>
              </div>
            )}

            <div>
              <div className="px-3 pb-2 text-[10px] font-mono uppercase tracking-wider text-[#8b8b94]">
                Cuenta y Seguridad
              </div>
              <nav aria-label="Navegación de cuenta" className="flex flex-col gap-1">
                <NavLink to="/session" className={navLinkClassName}>
                  <Terminal className="w-4 h-4 text-[#34d399]" />
                  <span>{isPatientOnly ? "Mi Perfil & Seguridad" : "Sesión y Seguridad"}</span>
                </NavLink>
              </nav>
            </div>
          </div>
        </div>

        {/* Bottom Verified Status Card */}
        <div className="p-3 border-t border-[#27272a] bg-[#09090b]/80">
          {isPatientOnly ? (
            <div className="p-3 rounded-xl bg-[#121215] border border-[#27272a] flex items-center gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-[#34d399] shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-medium text-[#fafafa] truncate">
                  Acceso Protegido
                </span>
                <span className="text-[10px] text-[#a1a1aa] font-mono truncate">
                  Sesión verificada · API {apiStatusLabel}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-[#121215] border border-[#27272a] flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[10px] uppercase tracking-wider text-[#a1a1aa]">
                  Estado Backend
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-medium ${
                    serviceHasError
                      ? "text-[#fca5a5]"
                      : serviceIsLoading
                      ? "text-[#a1a1aa]"
                      : "text-[#34d399]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      serviceHasError
                        ? "bg-[#ef4444]"
                        : serviceIsLoading
                        ? "bg-[#a1a1aa] animate-pulse"
                        : "bg-[#34d399]"
                    }`}
                  />
                  {serviceHasError ? "CON INCIDENCIA" : serviceIsLoading ? "VERIFICANDO" : "EN LÍNEA"}
                </span>
              </div>

              <div className="flex justify-between items-center text-[11px] font-mono pt-1 border-t border-[#27272a]/60">
                <span className="text-[#a1a1aa]">API (/health)</span>
                <span className={healthQuery.isError ? "text-[#fca5a5]" : "text-[#fafafa]"}>
                  {apiStatusLabel}
                </span>
              </div>

              <div className="flex justify-between items-center text-[11px] font-mono">
                <span className="text-[#a1a1aa]">Base de datos (/ready)</span>
                <span className={readinessQuery.isError ? "text-[#fca5a5]" : "text-[#fafafa]"}>
                  {dbStatusLabel}
                </span>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area (Offset by 72 = 18rem on lg+) */}
      <div className="lg:pl-72 flex-1 flex flex-col min-w-0 w-full">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-30 bg-[#0c0c0f]/90 backdrop-blur-xl border-b border-[#27272a]">
          <div className="min-h-16 py-2 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
            {/* Left Context: Mobile Menu Toggle, Portal Subtitle & Verified Service Status */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label="Abrir menú de navegación"
                aria-expanded={isMobileMenuOpen}
                className="lg:hidden p-2 rounded-lg bg-[#121215] border border-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#18181b] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <Menu className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#121215] border border-[#27272a] text-[11px] sm:text-xs min-w-0 flex-1 sm:flex-initial">
                <Activity className="w-3.5 h-3.5 text-[#a78bfa] shrink-0" />
                <span className="text-[#fafafa] font-medium leading-tight sm:truncate sm:max-w-xs md:max-w-none">
                  PulmoScan AI · {portalSubtitle}
                </span>
              </div>

              <div
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#18181b] border border-[#27272a] text-[10px] font-mono shrink-0 ${
                  serviceHasError
                    ? "text-[#fca5a5]"
                    : serviceIsLoading
                    ? "text-[#a1a1aa]"
                    : "text-[#34d399]"
                }`}
              >
                <Database className="w-3 h-3 shrink-0" />
                <span>
                  API: {apiStatusLabel} · BD: {dbStatusLabel}
                </span>
              </div>
            </div>

            {/* Right Context: Profile link & Logout */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <Link
                to="/session"
                aria-label="Ir a perfil y sesión"
                className="flex items-center gap-2 sm:gap-2.5 px-2 py-1 rounded-lg hover:bg-[#18181b] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                <ProfileAvatar
                  firstName={user?.first_name}
                  lastName={user?.last_name}
                  email={user?.email}
                  photoUrl={profilePhoto.photoUrl}
                  isLoading={profilePhoto.isLoading}
                  onImageLoad={profilePhoto.onImageLoad}
                  onImageError={profilePhoto.onImageError}
                  size="sm"
                />
                <div className="hidden sm:flex flex-col text-left">
                  <span className="text-xs font-medium text-[#fafafa] leading-tight truncate max-w-[140px]">
                    {displayName}
                  </span>
                  <span className="text-[10px] text-[#a1a1aa] font-mono leading-tight">
                    {badgeRole}
                  </span>
                </div>
              </Link>

              <div className="h-5 w-px bg-[#27272a]" />

              <button
                type="button"
                onClick={handleLogoutClick}
                aria-label="Cerrar sesión"
                className="p-2 rounded-lg text-[#ef4444] hover:bg-[#3b1111]/30 border border-transparent hover:border-[#ef4444]/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
                title="Cerrar Sesión"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Dynamic Main Body */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full bg-[#09090b] p-4 sm:p-6 lg:p-8 focus:outline-none"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
