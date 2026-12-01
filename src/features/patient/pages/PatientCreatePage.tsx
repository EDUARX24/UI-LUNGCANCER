import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ShieldAlert, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/context/AuthContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PatientForm } from "../components/PatientForm";
import { useCreatePatientMutation } from "../hooks/usePatients";
import { formatPatientErrorMessage } from "../schemas/patient.schemas";
import type { PatientCreateRequest } from "../types";

export function PatientCreatePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = Boolean(user?.roles?.includes("ADMIN"));

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const createMutation = useCreatePatientMutation();

  if (!isAdmin) {
    return (
      <div className="flex flex-col w-full gap-5">
        <Alert
          variant="destructive"
          className="bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]"
        >
          <ShieldAlert className="h-4 w-4 text-[#ef4444]" />
          <AlertDescription className="text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Acceso restringido: se requiere el rol administrativo (ADMIN) con permiso{" "}
              <code className="font-mono">patients:create</code> para registrar pacientes.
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

  const handleCreate = async (payload: PatientCreateRequest) => {
    setErrorMessage(null);
    try {
      const created = await createMutation.mutateAsync(payload);
      toast.success(`Paciente ${created.patient_code} registrado correctamente.`);
      navigate(`/admin/patients/${created.id}`);
    } catch (err) {
      const message = formatPatientErrorMessage(err, "No se pudo registrar el paciente.");
      setErrorMessage(message);
      toast.error(message);
    }
  };

  return (
    <div className="flex flex-col w-full max-w-4xl gap-5 pb-8">
      {/* Top Breadcrumb & Back Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0c0c0f] border border-[#27272a] rounded-xl px-4 sm:px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tracking-wider text-[#71717a] uppercase">
          <span>SISTEMA</span>
          <span>/</span>
          <Link to="/admin/patients" className="text-[#a1a1aa] hover:text-[#a78bfa]">
            DIRECTORIO DE PACIENTES
          </Link>
          <span>/</span>
          <span className="text-[#a78bfa] font-medium">NUEVO REGISTRO</span>
        </div>

        <Link
          to="/admin/patients"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#18181b] hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa] text-xs font-medium transition-colors self-start sm:self-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver al Directorio</span>
        </Link>
      </div>

      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shrink-0">
          <UserPlus className="w-5 h-5" />
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
              Registrar Nuevo Paciente
            </h1>
            <Badge variant="clinical" className="rounded px-2 py-0.5 text-[10px] font-mono">
              POST /patients
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#a1a1aa]">
            Crea un expediente administrativo inicial en LungSeg. El código clínico (PAT-...) y el
            estado activo inicial son asignados automáticamente por el servidor.
          </p>
        </div>
      </div>

      <PatientForm
        mode="create"
        showSensitiveFields={true}
        isSubmitting={createMutation.isPending}
        errorMessage={errorMessage}
        submitLabel="Registrar paciente"
        onCancel={() => navigate("/admin/patients")}
        onSubmitPayload={(payload) => handleCreate(payload as PatientCreateRequest)}
      />
    </div>
  );
}
