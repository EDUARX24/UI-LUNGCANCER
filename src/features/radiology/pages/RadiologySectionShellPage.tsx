import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Info,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/context/AuthContext";
import { DefaultModelCard } from "@/features/ai-models/components/DefaultModelCard";
import {
  RADIOLOGY_NAV_ITEMS,
  RADIOLOGY_ROUTES,
  type RadiologyReservedSectionId,
} from "../config/radiologyNavigation";
import {
  RADIOLOGY_PORTAL_MOCK_BANNER,
  RADIOLOGY_SECTION_BLUEPRINTS_MOCK,
} from "../mocks/radiologyPortalMock";

interface RadiologySectionShellPageProps {
  sectionId: RadiologyReservedSectionId;
}

export function RadiologySectionShellPage({ sectionId }: RadiologySectionShellPageProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isRadiologist = Boolean(user?.roles?.includes("RADIOLOGIST"));

  if (!isRadiologist) {
    return (
      <div className="flex flex-col w-full max-w-4xl gap-5">
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: se requiere el rol clínico RADIOLOGIST para consultar esta
              sección del portal radiológico.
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

  const blueprint = RADIOLOGY_SECTION_BLUEPRINTS_MOCK[sectionId];
  const navConfig = RADIOLOGY_NAV_ITEMS.find((item) => item.id === sectionId);
  const Icon = navConfig?.icon ?? Clock;
  const isReservedTool = navConfig?.group === "reserved";

  return (
    <div className="flex flex-col w-full gap-6 pb-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
                {blueprint.title}
              </h1>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {blueprint.badgeText}
              </Badge>
              <Badge variant="clinical" className="font-mono text-[10px]">
                RADIOLOGIST
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[#a1a1aa] max-w-2xl">{blueprint.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button asChild variant="outline" size="sm" className="h-9 px-3 text-xs">
            <Link to={RADIOLOGY_ROUTES.root} className="inline-flex items-center gap-1.5">
              <ArrowLeft className="w-3.5 h-3.5 text-[#a78bfa]" />
              <span>Volver al Dashboard</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="h-9 px-3 text-xs">
            <Link to={RADIOLOGY_ROUTES.profile} className="inline-flex items-center gap-1.5">
              <UserRound className="w-3.5 h-3.5 text-[#34d399]" />
              <span>Mi perfil</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Explicit Local Mock & API Availability Banner */}
      <div className="p-3.5 rounded-xl bg-[#121215] border border-[#27272a] flex items-start gap-2.5 text-xs text-[#a1a1aa]">
        <Info className="w-4 h-4 text-[#a78bfa] shrink-0 mt-0.5" />
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[11px] text-[#fafafa]">
            {RADIOLOGY_PORTAL_MOCK_BANNER}
          </span>
          <span>{blueprint.backendDependency}</span>
        </div>
      </div>

      {sectionId === "ai-validation" && <DefaultModelCard readOnly />}

      {/* Base Structural Preview Card (MOCK) */}
      <Card className="bg-[#0c0c0f] border-[#27272a]">
        <CardHeader className="pb-4 border-b border-[#18181b]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#8b8b94] shrink-0">
                {isReservedTool ? <Lock className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
              </div>
              <div>
                <CardTitle className="text-base">
                  Arquitectura Base Reservada ({blueprint.plannedPhase})
                </CardTitle>
                <CardDescription>
                  Definición estructural local (<code className="font-mono">MOCK</code>) sin
                  llamadas HTTP ficticias ni datos clínicos simulados.
                </CardDescription>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px] text-[#a78bfa]">
              MOCK // SIN DATOS CLÍNICOS
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {blueprint.structuralSlots.map((slot) => (
              <div
                key={slot.id}
                className="p-4 rounded-xl bg-[#09090b] border border-dashed border-[#27272a] flex flex-col gap-1.5"
              >
                <span className="text-xs font-semibold text-[#fafafa]">{slot.label}</span>
                <p className="text-xs text-[#a1a1aa] leading-relaxed">{slot.detail}</p>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-[#18181b] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#a1a1aa]">
              <ShieldCheck className="w-4 h-4 text-[#34d399] shrink-0" />
              <span>
                Ruta protegida mediante <code className="font-mono text-[#fafafa]">RADIOLOGIST</code>
              </span>
            </div>

            {blueprint.reservedActionTo && blueprint.reservedActionLabel && (
              <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                <Link
                  to={blueprint.reservedActionTo}
                  className="inline-flex items-center gap-1.5"
                >
                  <span>{blueprint.reservedActionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#a78bfa]" />
                </Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
