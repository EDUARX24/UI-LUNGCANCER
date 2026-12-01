# UI-07.7 — Auditoría Integral e Informe de Integración del Módulo de Pacientes

## 1. Resumen Ejecutivo

Se auditó integralmente la integración del módulo de pacientes (`UI-07.1` a `UI-07.7`) sobre `UI-LUNGCANCER`, validando contratos contra el esquema OpenAPI publicado en Render (`https://api-lungcancer-ai.onrender.com/openapi.json`), reutilización exclusiva del cliente HTTP centralizado (`src/lib/api/client.ts`), seguridad de campos sensibles, control de acceso RBAC, manejo de errores, accesibilidad, diseño responsive y cobertura de pruebas automatizadas.

- **TypeScript (`tsconfig.app.json` y `tsconfig.node.json`):** 0 errores.
- **ESLint (`npm.cmd run lint`):** 0 errores, 0 advertencias.
- **Vitest (`npm.cmd test`):** **23 archivos aprobados, 119 pruebas aprobadas** (con MSW en memoria; sin mutaciones sobre Render).
- **Build de producción (`npm.cmd run build`):** `tsc -b && vite build` exitoso (`dist/index.html`, `dist/assets/index-ClBCTttG.css`, `dist/assets/index-C8QdG1uo.js`).

---

## 2. Auditoría del Módulo de Pacientes (`UI-07.1` – `UI-07.6`)

### 2.1 Cliente HTTP único y flujo AUTH/JWT/Cookies/CSRF/Silent Refresh
- Todas las operaciones de pacientes residen exclusivamente en `src/features/patient/services/patients.service.ts` y utilizan `apiClient` (`src/lib/api/client.ts`), sin crear una segunda instancia Axios ni duplicar servicios.
- Las 8 operaciones REST implementadas coinciden con OpenAPI:
  1. `GET /api/v1/patients` (`listPatients`)
  2. `POST /api/v1/patients` (`createPatient`)
  3. `GET /api/v1/patients/me` (`getMyPatient`)
  4. `GET /api/v1/patients/{patient_id}` (`getPatient`)
  5. `PATCH /api/v1/patients/{patient_id}` (`updatePatient`)
  6. `PATCH /api/v1/patients/{patient_id}/status` (`updatePatientStatus`)
  7. `PUT /api/v1/patients/{patient_id}/user` (`linkPatientUser`)
  8. `DELETE /api/v1/patients/{patient_id}/user` (`unlinkPatientUser`)
- El interceptor de request adjunta `Authorization: Bearer <access_token>` y `X-CSRF-Token` en `/auth/refresh` con `withCredentials: true`.
- El interceptor de response ante `401` ejecuta `POST /auth/refresh` bajo mutex/cola, renueva `access_token` + `csrf_token` y reintenta la petición original; si falla, limpia los tokens en memoria y `sessionStorage`. Verificado mediante `PatientModuleIntegration.test.tsx`.

### 2.2 Protección de datos sensibles (`identification_number`, `identification_type`, `research_code`)
- `PatientPublicResponse` excluye explícitamente `identification_type`, `identification_number` y `research_code`.
- `PatientCreateRequest` y `PatientUpdateRequest` no incluyen `research_code`, `user_id`, `patient_code`, `status`, `created_at` ni `updated_at`.
- `PatientsDirectoryPage` y `MyPatientRecordPage` consumen exclusivamente `PatientPublicResponse`.
- En `PatientEditPage`, la sección de identificación civil exige verificación explícita (`hasVerifiedPatientPermission(user, "patients:read_sensitive") && isSensitivePatientResponse(patient)`); cuando el permiso no puede verificarse desde `/auth/me`, la sección se oculta y `PatientForm` omite `identification_type` e `identification_number` del payload `PATCH` para no sobrescribir datos existentes.

### 2.3 Caché de TanStack Query y manejo de errores HTTP
- `useCreatePatientMutation` invalida `patientQueryKeys.lists()`.
- `useUpdatePatientMutation`, `useUpdatePatientStatusMutation`, `useLinkPatientUserMutation` y `useUnlinkPatientUserMutation` invalidan `patientQueryKeys.detail(patientId)`, `patientQueryKeys.lists()` y `patientQueryKeys.me()` (y `PatientEditPage` invalida `["patient-linked-user"]` al vincular/desvincular).
- `formatPatientErrorMessage` y `formatPatientLinkErrorMessage` (sobre `extractApiError`) manejan los códigos HTTP `400`, `401`, `403` (incluyendo `ACCOUNT_INACTIVE` vs `FORBIDDEN`), `404`, `409` (`RESOURCE_CONFLICT`), `422` (`VALIDATION_ERROR`) y `500` sin exponer valores sensibles.

---

## 3. Auditoría de Contenido Simulado y Dashboard Administrativo

### 3.1 Módulo de pacientes (`/admin/patients/*`, `/my-record`, `/my-studies`)
- No existen estudios, diagnósticos, métricas ni descargas simuladas presentadas como reales dentro del módulo de pacientes.
- `PatientStudiesPage.tsx` (`/my-studies`) indica explícitamente `MÓDULO EN PREPARACIÓN` y que los estudios e informes clínicos todavía no están disponibles, sin botones falsos de descarga PDF ni datos clínicos simulados.

### 3.2 Indicadores simulados detectados en el Dashboard Administrativo (`/admin`)
Se identificaron los siguientes elementos estáticos/simulados en el módulo administrativo preexistente (`/admin`), fuera del alcance de `UI-07`, que podrían confundirse con datos reales si no se conectan a futuros módulos clínicos:
- `src/features/admin/pages/AdminDashboardPage.tsx`: KPIs estáticos (`1,428 Estudios TC Procesados Hoy`, `99.4% Precisión Inferencia`, `384 Nódulos Detectados`, `48 Malignidad >65%`, `Latencia Media PACS DICOM 18.2 ms`, `GPU Cluster 4x A100 68%`), badge `ENLACE DICOM ACTIVO` y botones simulados (`Reiniciar Inferencia`, `Exportar Informe de Auditoría`).
- `src/features/admin/components/InferencePerformanceChart.tsx`: curvas SVG estáticas y métricas fijas (`3.2 seg`, `99.8% paquetes válidos DICOM`).
- `src/features/admin/components/StudiesQueueTable.tsx`: listado `INITIAL_STUDIES` con estudios simulados (`TC-2024-8901` a `TC-2024-8896`).
- `src/features/admin/components/InfrastructureStatusCard.tsx`: estado estático de `PACS Central Hospitalario`, `Motor ResNet-UNet 3D`, `Filtro Anonimizador RGPD/HIPAA` y `Almacenamiento NVMe Tier-1`.
- `src/features/admin/components/AuditStreamCard.tsx`: eventos estáticos de actividad clínica y banner `C-ECHO Diagnostic Sweep`.
- `src/app/layouts/ClinicalLayout.tsx`: widget inferior de telemetría de nodo (`A100 ON`, `CPU EPYC`, `VRAM GPU`).

---

## 4. Evaluación de Limitaciones de Permisos y Contratos en Frontend

1. **Ausencia de arreglo `permissions` en `GET /api/v1/auth/me`:**
   - El schema `UserProfile` de `/auth/me` devuelve `id`, `email`, `first_name`, `last_name` y `roles: string[]`, sin lista de permisos granulares.
   - **Impacto en `patients:read_sensitive`:** Como el frontend no puede verificar `patients:read_sensitive` desde `/auth/me`, `PatientEditPage` aplica principio de mínimo privilegio ocultando la sección de identificación civil en edición y omitiéndola del `PATCH` para evitar sobrescritura.
   - **Impacto en `patients:link` y `patients:change_status`:** Cuando `permissions` no está presente en sesión, la UI habilita las acciones para el rol `ADMIN` y el backend valida los permisos reales (`403 FORBIDDEN` si faltan). Si en una evolución futura `/auth/me` expone `permissions: string[]`, los helpers `hasVerifiedPatientPermission`, `canUserChangePatientStatus`, `canUserLinkPatient` y `canUserReadUsers` ya están preparados para evaluarlos automáticamente.
2. **Ausencia de disponibilidad de vinculación en `GET /api/v1/users`:**
   - `UserAdminResponse` no indica si una cuenta `PATIENT` ya está vinculada a otro paciente. `PatientUserLinkDialog` informa esta limitación y delega la validación de unicidad 1:1 al backend (`409 RESOURCE_CONFLICT`).

---

## 5. Revisión Responsive y de Accesibilidad

- **Navegación y tablas (`PatientsDirectoryPage`):** tarjetas apiladas con etiquetas visibles en móvil (`< md`) y tabla con `md:overflow-x-auto` en escritorio; inputs y selects con `aria-label`.
- **Formularios (`PatientForm`):** grilla responsive (`grid-cols-1 sm:grid-cols-2`), `<Label htmlFor>` emparejado con cada control, mensajes de error con `role="alert"` y prevención de doble envío.
- **Diálogos (`AlertDialog`, `PatientUserLinkDialog`):** `role="alertdialog"` / `role="dialog"`, `aria-modal="true"`, soporte de tecla `Escape`, cierre deshabilitado durante mutaciones en curso, `role="listbox"` / `role="option"` / `aria-selected` en el selector de cuentas.
- **Portal (`MyPatientRecordPage`):** uso semántico de `<dl>`, `<dt>`, `<dd>`, jerarquía de encabezados (`h1`, `h2`) y diseño adaptable `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`.

---

## 6. Estado de Integración Real con Render vs Validación con MSW

| Flujo / Operación | Validado con MSW + Vitest | Requiere verificación en vivo contra Render | Usuarios de prueba / Permisos necesarios en Render |
| :--- | :--- | :--- | :--- |
| Contrato OpenAPI (`paths` y `schemas` de pacientes y usuarios) | Consultado directamente contra `https://api-lungcancer-ai.onrender.com/openapi.json` | — | Público (`/openapi.json`) |
| `GET /api/v1/patients` (listado, búsqueda, filtros, paginación) | Sí (`patientsService.test.ts`, `PatientsDirectoryPage.test.tsx`) | Sí | Usuario con rol `ADMIN` + permiso `patients:read` |
| `POST /api/v1/patients` (alta, `409` duplicado, `422` validación) | Sí (`patientsService.test.ts`, `PatientCreateAndEditPages.test.tsx`) | Sí | Usuario con rol `ADMIN` + permiso `patients:create` |
| `GET /api/v1/patients/{patient_id}` (proyección pública vs sensible) | Sí (`patientsService.test.ts`, `PatientCreateAndEditPages.test.tsx`) | Sí | Usuario `ADMIN` (`patients:read`; opcional `patients:read_sensitive`) |
| `PATCH /api/v1/patients/{patient_id}` (edición parcial) | Sí (`patientsService.test.ts`, `PatientCreateAndEditPages.test.tsx`) | Sí | Usuario `ADMIN` + permiso `patients:update` |
| `PATCH /api/v1/patients/{patient_id}/status` (`active`/`inactive`/`archived`) | Sí (`patientsService.test.ts`, `PatientCreateAndEditPages.test.tsx`) | Sí | Usuario `ADMIN` + permiso `patients:change_status` |
| `PUT` y `DELETE /api/v1/patients/{patient_id}/user` + `GET /users` | Sí (`patientsService.test.ts`, `PatientUserLink.test.tsx`) | Sí | Usuario `ADMIN` + `patients:link` + `users:read`, y cuenta de prueba `active` con rol `PATIENT` |
| `GET /api/v1/patients/me` (vinculado, `404` no vinculado/archivado, `401` refresh) | Sí (`patientsService.test.ts`, `MyPatientRecordPage.test.tsx`, `PatientModuleIntegration.test.tsx`) | Sí | Usuario con rol `PATIENT` + permiso `patients:read_own` (con y sin expediente vinculado) |
| Bloqueo RBAC en rutas (`/admin/patients*` vs `/my-record`) | Sí (`PatientModuleIntegration.test.tsx`, `PatientsDirectoryPage.test.tsx`, `MyPatientRecordPage.test.tsx`) | Sí (prueba manual end-to-end) | Cuentas separadas de `ADMIN`, `RADIOLOGIST` y `PATIENT` |
