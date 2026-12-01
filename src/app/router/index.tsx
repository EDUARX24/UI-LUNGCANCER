import { lazy, type ComponentType } from "react";
import { createBrowserRouter } from "react-router-dom";
import App from "@/App";
import { AuthLayout } from "@/app/layouts/AuthLayout";
import { ClinicalLayout } from "@/app/layouts/ClinicalLayout";
import { RouteSuspense } from "@/components/shared/RouteSuspenseFallback";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";
import { PublicOnlyRoute } from "@/features/auth/components/PublicOnlyRoute";
import { RootRedirect } from "./RootRedirect";

function lazyPage<TModule>(
  loader: () => Promise<TModule>,
  selector: (module: TModule) => ComponentType
) {
  return lazy(() =>
    loader().then((module) => ({
      default: selector(module),
    }))
  );
}

// Public & auth pages (loaded on demand)
const LoginPage = lazyPage(
  () => import("@/features/auth/pages/LoginPage"),
  (m) => m.LoginPage
);
const ForgotPasswordPage = lazyPage(
  () => import("@/features/auth/pages/ForgotPasswordPage"),
  (m) => m.ForgotPasswordPage
);
const ResetPasswordPage = lazyPage(
  () => import("@/features/auth/pages/ResetPasswordPage"),
  (m) => m.ResetPasswordPage
);
const ActivateAccountPage = lazyPage(
  () => import("@/features/auth/pages/ActivateAccountPage"),
  (m) => m.ActivateAccountPage
);
const SessionPage = lazyPage(
  () => import("@/features/auth/pages/SessionPage"),
  (m) => m.SessionPage
);
const ForbiddenPage = lazyPage(
  () => import("@/features/auth/pages/ForbiddenPage"),
  (m) => m.ForbiddenPage
);
const NotFoundPage = lazyPage(
  () => import("@/features/auth/pages/NotFoundPage"),
  (m) => m.NotFoundPage
);

// ADMIN portal pages
const AdminDashboardPage = lazyPage(
  () => import("@/features/admin/pages/AdminDashboardPage"),
  (m) => m.AdminDashboardPage
);
const UsersDirectoryPage = lazyPage(
  () => import("@/features/admin/pages/UsersDirectoryPage"),
  (m) => m.UsersDirectoryPage
);
const UserDetailPage = lazyPage(
  () => import("@/features/admin/pages/UserDetailPage"),
  (m) => m.UserDetailPage
);
const RolesPermissionsPage = lazyPage(
  () => import("@/features/admin/pages/RolesPermissionsPage"),
  (m) => m.RolesPermissionsPage
);
const AuditEventsPage = lazyPage(
  () => import("@/features/admin/pages/AuditEventsPage"),
  (m) => m.AuditEventsPage
);
const PatientsDirectoryPage = lazyPage(
  () => import("@/features/patient/pages/PatientsDirectoryPage"),
  (m) => m.PatientsDirectoryPage
);
const PatientCreatePage = lazyPage(
  () => import("@/features/patient/pages/PatientCreatePage"),
  (m) => m.PatientCreatePage
);
const PatientEditPage = lazyPage(
  () => import("@/features/patient/pages/PatientEditPage"),
  (m) => m.PatientEditPage
);

// PATIENT portal pages
const MyPatientRecordPage = lazyPage(
  () => import("@/features/patient/pages/MyPatientRecordPage"),
  (m) => m.MyPatientRecordPage
);
const PatientStudiesPage = lazyPage(
  () => import("@/features/patient/pages/PatientStudiesPage"),
  (m) => m.PatientStudiesPage
);

// RADIOLOGIST portal pages
const RadiologistWelcomePage = lazyPage(
  () => import("@/features/radiology/pages/RadiologistWelcomePage"),
  (m) => m.RadiologistWelcomePage
);

export const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      {
        index: true,
        element: <RootRedirect />,
      },
      {
        element: <ClinicalLayout />,
        children: [
          {
            path: "admin",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando consola administrativa...">
                  <AdminDashboardPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "radiologist",
            element: (
              <ProtectedRoute requiredRoles={["RADIOLOGIST"]}>
                <RouteSuspense label="Cargando estación radiológica...">
                  <RadiologistWelcomePage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "admin/users",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando directorio de usuarios...">
                  <UsersDirectoryPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "admin/users/:userId",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando detalle de usuario...">
                  <UserDetailPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "admin/roles",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando matriz de roles...">
                  <RolesPermissionsPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "admin/audit",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando auditoría del sistema...">
                  <AuditEventsPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "admin/patients",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando directorio de pacientes...">
                  <PatientsDirectoryPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "admin/patients/new",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando registro de paciente...">
                  <PatientCreatePage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "admin/patients/:patientId",
            element: (
              <ProtectedRoute requiredRoles={["ADMIN"]}>
                <RouteSuspense label="Cargando expediente clínico...">
                  <PatientEditPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "my-record",
            element: (
              <ProtectedRoute requiredRoles={["PATIENT"]}>
                <RouteSuspense label="Cargando expediente personal...">
                  <MyPatientRecordPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "my-studies",
            element: (
              <ProtectedRoute requiredRoles={["PATIENT"]}>
                <RouteSuspense label="Cargando portal de estudios...">
                  <PatientStudiesPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
          {
            path: "session",
            element: (
              <ProtectedRoute>
                <RouteSuspense label="Cargando seguridad de sesión...">
                  <SessionPage />
                </RouteSuspense>
              </ProtectedRoute>
            ),
          },
        ],
      },
      {
        element: <AuthLayout />,
        children: [
          {
            path: "login",
            element: (
              <PublicOnlyRoute>
                <RouteSuspense variant="auth" label="Cargando inicio de sesión...">
                  <LoginPage />
                </RouteSuspense>
              </PublicOnlyRoute>
            ),
          },
          {
            path: "forgot-password",
            element: (
              <PublicOnlyRoute>
                <RouteSuspense variant="auth" label="Cargando recuperación de acceso...">
                  <ForgotPasswordPage />
                </RouteSuspense>
              </PublicOnlyRoute>
            ),
          },
          {
            path: "reset-password",
            element: (
              <RouteSuspense variant="auth" label="Cargando restablecimiento...">
                <ResetPasswordPage />
              </RouteSuspense>
            ),
          },
          {
            path: "activate",
            element: (
              <RouteSuspense variant="auth" label="Cargando activación de cuenta...">
                <ActivateAccountPage />
              </RouteSuspense>
            ),
          },
          {
            path: "forbidden",
            element: (
              <RouteSuspense variant="auth" label="Cargando página de acceso...">
                <ForbiddenPage />
              </RouteSuspense>
            ),
          },
          {
            path: "*",
            element: (
              <RouteSuspense variant="auth" label="Cargando vista...">
                <NotFoundPage />
              </RouteSuspense>
            ),
          },
        ],
      },
    ],
  },
]);
