import { Link } from "react-router-dom";
import { ArrowLeft, Loader2, ShieldAlert, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "../context/AuthContext";
import { resolveSafeHomeDestination } from "../utils/roleNavigation";

export function ForbiddenPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const safeHome = resolveSafeHomeDestination(user, isAuthenticated);
  const activeRoles = user?.roles?.length ? user.roles.join(", ") : null;

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col items-center text-center py-8 px-1">
      <Card className="w-full bg-[#121215] border-[#ef4444]/40 rounded-2xl shadow-2xl">
        <CardContent className="p-6 sm:p-8 flex flex-col items-center gap-5">
          <div className="w-14 h-14 rounded-2xl bg-[#3b1111]/40 border border-[#ef4444]/50 flex items-center justify-center text-[#ef4444]">
            <ShieldAlert className="w-7 h-7" />
          </div>

          <div className="space-y-1.5">
            <Badge variant="destructive" className="font-mono text-[10px] tracking-widest uppercase">
              ERROR 403 // ACCESO DENEGADO
            </Badge>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
              Permisos Clínicos Insuficientes
            </h1>
          </div>

          <p className="text-xs sm:text-sm text-[#a1a1aa] leading-relaxed max-w-md">
            Tu cuenta actual no dispone de los privilegios RBAC necesarios para acceder a esta
            sección. {safeHome.description}
          </p>

          {isAuthenticated && activeRoles && (
            <div className="w-full rounded-xl bg-[#09090b] border border-[#27272a] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-[#71717a]">Rol activo verificado:</span>
              <span className="text-[#a78bfa] font-semibold">{activeRoles}</span>
            </div>
          )}

          {isLoading ? (
            <div className="py-2 inline-flex items-center gap-2 text-xs font-mono text-[#a1a1aa]">
              <Loader2 className="w-4 h-4 animate-spin text-[#a78bfa]" />
              <span>Comprobando rol autorizado...</span>
            </div>
          ) : (
            <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
              <Button asChild size="sm" className="h-9 px-4 text-xs">
                <Link to={safeHome.to} className="inline-flex items-center justify-center gap-2">
                  <ArrowLeft className="w-4 h-4" />
                  <span>{safeHome.label}</span>
                </Link>
              </Button>

              {isAuthenticated && safeHome.to !== "/session" && (
                <Button asChild variant="outline" size="sm" className="h-9 px-4 text-xs font-mono">
                  <Link to="/session" className="inline-flex items-center justify-center gap-2">
                    <Terminal className="w-3.5 h-3.5 text-[#34d399]" />
                    <span>Mi Sesión</span>
                  </Link>
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
