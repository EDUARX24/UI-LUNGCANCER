import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, type LoginInput } from "../schemas/auth.schemas";
import { useAuth } from "../context/AuthContext";
import { Activity, Mail, Lock, Eye, EyeOff, LogIn, Loader2, AlertCircle, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import axios from "axios";

interface LoginPageProps {
  onSuccess?: () => void;
  onSubmitMock?: (data: LoginInput) => Promise<void>;
}

export function LoginPage({ onSuccess, onSubmitMock }: LoginPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (data: LoginInput) => {
    setErrorMessage(null);
    try {
      if (onSubmitMock) {
        await onSubmitMock(data);
      } else {
        await login({
          email: data.email,
          password: data.password,
        });
      }

      toast.success("Autenticación exitosa", {
        description: "Accediendo a la estación clínica...",
      });

      if (onSuccess) {
        onSuccess();
      } else {
        const from = (location.state as { from?: { pathname?: string } })?.from?.pathname;
        if (from && from !== "/login" && from !== "/forbidden") {
          navigate(from, { replace: true });
        } else {
          navigate("/", { replace: true });
        }
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 401) {
          setErrorMessage("Credenciales inválidas. Comprueba tu correo y contraseña.");
        } else if (err.response?.status === 403) {
          setErrorMessage("Tu cuenta está inactiva o requiere activación.");
        } else if (err.response?.status === 429) {
          setErrorMessage("Demasiados intentos fallidos. Por seguridad, espera unos minutos.");
        } else if (err.code === "ERR_NETWORK") {
          setErrorMessage("No se pudo conectar con el servidor médico. Verifica tu conexión de red.");
        } else {
          setErrorMessage(err.response?.data?.message || "Error al iniciar sesión. Inténtalo de nuevo.");
        }
      } else if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Ocurrió un error inesperado al autenticar.");
      }
    }
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center">
      {/* Card Container */}
      <div className="w-full bg-[#121215] border border-[#27272a]/70 rounded-2xl shadow-2xl shadow-black/80 p-5 sm:p-8 relative overflow-hidden backdrop-blur-xl">
        {/* Subtle decorative glow */}
        <div 
          aria-hidden="true" 
          className="absolute -top-24 -right-24 w-48 h-48 bg-[#a78bfa]/10 rounded-full blur-3xl pointer-events-none" 
        />
        <div 
          aria-hidden="true" 
          className="absolute -bottom-24 -left-24 w-48 h-48 bg-[#34d399]/5 rounded-full blur-3xl pointer-events-none" 
        />

        {/* Card Header */}
        <div className="flex flex-col items-center text-center pb-6">
          <div className="h-12 w-12 rounded-xl bg-[#18181b] border border-[#27272a] flex items-center justify-center text-[#a78bfa] shadow-inner mb-3 transition-transform duration-300 hover:scale-105">
            <Activity className="w-6 h-6" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#fafafa]">
            Iniciar Sesión
          </h1>
          <p className="text-xs text-[#a1a1aa] max-w-xs mt-1.5 leading-relaxed">
            Introduce tus credenciales institucionales para acceder a tu entorno autorizado en PulmoScan AI
          </p>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <Alert variant="destructive" className="mb-5 bg-[#3b1111]/70 border-[#ef4444]/40 text-[#fca5a5]">
            <AlertCircle className="h-4 w-4 text-[#ef4444]" />
            <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
          </Alert>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {/* Email field */}
          <div className="space-y-1.5 text-left">
            <label 
              htmlFor="email" 
              className="text-xs font-medium text-[#fafafa] tracking-wide block"
            >
              Correo electrónico
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8b8b94] pointer-events-none">
                <Mail className="w-4 h-4" />
              </span>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="usuario@institucion.org"
                {...register("email")}
                className={`w-full bg-[#09090b] text-[#fafafa] placeholder:text-[#8b8b94] text-sm rounded-lg pl-10 pr-3.5 py-2.5 border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 ${
                  errors.email
                    ? "border-[#ef4444] focus-visible:border-[#ef4444] focus-visible:ring-[#ef4444]/40"
                    : "border-[#27272a] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]/40"
                }`}
              />
            </div>
            {errors.email && (
              <p className="text-[11px] text-[#ef4444] mt-1">{errors.email.message}</p>
            )}
          </div>

          {/* Password field */}
          <div className="space-y-1.5 text-left">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label 
                htmlFor="password" 
                className="text-xs font-medium text-[#fafafa] tracking-wide block"
              >
                Contraseña
              </label>
              <Link
                to="/forgot-password"
                className="text-xs text-[#a78bfa] hover:text-[#c4b5fd] hover:underline transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8b8b94] pointer-events-none">
                <Lock className="w-4 h-4" />
              </span>
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••••••"
                {...register("password")}
                className={`w-full bg-[#09090b] text-[#fafafa] placeholder:text-[#8b8b94] text-sm rounded-lg pl-10 pr-10 py-2.5 border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 ${
                  errors.password
                    ? "border-[#ef4444] focus-visible:border-[#ef4444] focus-visible:ring-[#ef4444]/40"
                    : "border-[#27272a] focus-visible:border-[#a78bfa] focus-visible:ring-[#a78bfa]/40"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8b8b94] hover:text-[#fafafa] transition-colors p-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-[11px] text-[#ef4444] mt-1">{errors.password.message}</p>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-[#a78bfa] hover:bg-[#c4b5fd] text-[#0a0012] font-semibold text-sm py-2.5 px-4 rounded-lg transition-all duration-200 shadow-md hover:shadow-lg active:scale-[0.99] flex items-center justify-center gap-2 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121215] disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#0a0012]" />
                <span>Autenticando...</span>
              </>
            ) : (
              <>
                <span>Iniciar Sesión</span>
                <LogIn className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </button>
        </form>

        {/* Account activation invitation helper link */}
        <div className="mt-4 pt-3 border-t border-[#27272a]/30 text-center">
          <p className="text-xs text-[#8b8b94]">
            ¿Recibiste una invitación clínica?{" "}
            <Link
              to="/activate"
              className="text-[#a78bfa] hover:underline font-medium rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa]"
            >
              Activar cuenta
            </Link>
          </p>
        </div>

        {/* Neutral Institutional Footer */}
        <div className="mt-6 pt-4 bg-[#18181b]/50 -mx-5 -mb-5 sm:-mx-8 sm:-mb-8 px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#a1a1aa] border-t border-[#27272a]/40">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
            <span className="font-mono text-[11px]">Portal Clínico LungSeg · Acceso por rol</span>
          </div>
          <div className="flex items-center gap-1 font-mono text-[10px] text-[#a1a1aa]">
            <Lock className="w-3 h-3 text-[#34d399]" />
            <span>Conexión Segura</span>
          </div>
        </div>
      </div>
    </div>
  );
}
