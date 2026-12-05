import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, ShieldAlert, Stethoscope } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/context/AuthContext";
import {
  RADIOLOGY_NAV_ITEMS,
  resolveRadiologyNavItemByPath,
} from "../config/radiologyNavigation";

export function RadiologyLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isRadiologist = Boolean(user?.roles?.includes("RADIOLOGIST"));

  if (!isRadiologist) {
    return (
      <div className="flex flex-col w-full max-w-4xl gap-5">
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: se requiere el rol clínico RADIOLOGIST para acceder al portal de
              radiología.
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

  const activeItem = resolveRadiologyNavItemByPath(location.pathname);

  return (
    <div className="flex flex-col w-full max-w-6xl gap-5">
      {/* Contextual Portal Subheader & Responsive Section Strip */}
      <section
        aria-label="Contexto del portal radiológico"
        className="rounded-xl bg-[#0c0c0f] border border-[#27272a] p-3.5 sm:px-4 sm:py-3 flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[#a1a1aa] font-medium">
              <Stethoscope className="w-3.5 h-3.5 text-[#a78bfa] shrink-0" />
              <span>Portal de Radiología</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#52525b] shrink-0" aria-hidden="true" />
            <span className="font-semibold text-[#fafafa] truncate">{activeItem.label}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Badge variant="clinical" className="font-mono text-[10px]">
              RADIOLOGIST
            </Badge>
            {activeItem.status === "reserved" ? (
              <Badge variant="secondary" className="font-mono text-[10px]">
                RESERVADO
              </Badge>
            ) : activeItem.status === "pending" ? (
              <Badge variant="secondary" className="font-mono text-[10px]">
                ARQUITECTURA BASE
              </Badge>
            ) : (
              <Badge variant="success" className="font-mono text-[10px]">
                ACTIVO
              </Badge>
            )}
          </div>
        </div>

        <nav
          aria-label="Secciones del portal radiológico"
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-1 border-t border-[#18181b]"
        >
          {RADIOLOGY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isReserved = item.group === "reserved";
            return (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] ${
                    isActive
                      ? "bg-[#18181b] text-[#fafafa] border-[#a78bfa]/60 font-medium"
                      : isReserved
                      ? "bg-[#09090b] text-[#8b8b94] border-[#27272a]/70 hover:text-[#fafafa] hover:bg-[#121215]"
                      : "bg-[#09090b] text-[#a1a1aa] border-[#27272a] hover:text-[#fafafa] hover:bg-[#121215]"
                  }`
                }
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isReserved ? "text-[#8b8b94]" : "text-[#a78bfa]"
                  }`}
                />
                <span>{item.label}</span>
                {item.status === "reserved" && (
                  <span className="text-[9px] font-mono uppercase px-1 py-0.2 rounded bg-[#18181b] text-[#8b8b94] border border-[#27272a]">
                    Próx.
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </section>

      <Outlet />
    </div>
  );
}
