import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Clock, FileText, ShieldAlert, ShieldCheck } from "lucide-react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function PatientStudiesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isPatient = Boolean(user?.roles?.includes("PATIENT"));

  if (!isPatient) {
    return (
      <div className="flex flex-col w-full max-w-4xl gap-5">
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <ShieldAlert className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: esta sección es exclusiva para usuarios autenticados con el rol{" "}
              <code className="font-mono">PATIENT</code>.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate("/forbidden")}
              className="border-[#ef4444]/40 bg-[#121215] hover:bg-[#18181b] text-[#fafafa] self-start sm:self-auto"
            >
              Ver detalles de acceso
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const patientName =
    user?.first_name || user?.last_name
      ? `${user.first_name || ""} ${user.last_name || ""}`.trim()
      : "Paciente";

  return (
    <div className="flex flex-col w-full gap-6 lg:gap-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#fafafa]">
              Mis Estudios TC e Informes Clínicos
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono tracking-wider bg-[#18181b] border border-[#27272a] text-[#a78bfa] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#a78bfa]" />
              MÓDULO EN PREPARACIÓN
            </span>
          </div>
          <p className="text-xs text-[#a1a1aa] max-w-2xl">
            Bienvenido/a, <strong className="text-[#fafafa]">{patientName}</strong>. En esta
            sección podrás consultar tus exploraciones tomográficas de tórax e informes clínicos
            cuando el módulo de estudios esté habilitado.
          </p>
        </div>
      </div>

      {/* Unavailable Clinical Studies Container */}
      <div className="rounded-xl bg-[#0c0c0f] border border-[#27272a] flex flex-col overflow-hidden shadow-sm">
        <div className="p-4 sm:p-5 bg-[#121215]/60 border-b border-[#27272a] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-[#fafafa]">
                Exploraciones Tomográficas de Tórax
              </h2>
              <p className="text-[11px] text-[#8b8b94] font-mono">
                Integración clínica de estudios TC e informes médicos
              </p>
            </div>
          </div>
        </div>

        <div className="p-8 sm:p-10 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa]">
            <Clock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-lg">
            <h3 className="text-sm sm:text-base font-semibold text-[#fafafa]">
              Los estudios e informes clínicos todavía no están disponibles
            </h3>
            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              El portal aún no cuenta con conexión activa al servicio de estudios TC ni a la
              descarga de informes médicos en PDF. Mientras tanto, puedes consultar tu expediente
              administrativo real desde la sección Mi expediente.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 px-4 bg-[#121215] hover:bg-[#18181b] border-[#27272a] text-xs text-[#fafafa]"
            >
              <Link to="/my-record" className="inline-flex items-center gap-1.5">
                <span>Consultar mi expediente</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#a78bfa]" />
              </Link>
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
        </div>
      </div>

      {/* Security & Privacy Notice */}
      <div className="p-4 rounded-xl bg-[#0c0c0f] border border-[#27272a] flex items-start sm:items-center gap-3">
        <div className="p-2 rounded-lg bg-[#18181b] text-[#34d399] shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-semibold text-[#fafafa]">
            Privacidad y Confidencialidad de tus Datos
          </span>
          <span className="text-[11px] text-[#a1a1aa]">
            El acceso a tu portal está protegido mediante verificación de cuenta activa y control
            estricto de permisos para resguardar tu información médica.
          </span>
        </div>
      </div>
    </div>
  );
}
