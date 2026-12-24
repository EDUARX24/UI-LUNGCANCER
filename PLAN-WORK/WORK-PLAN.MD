# LUNGSEG UI — PLAN DE TRABAJO
## Etapa AUTH: React + shadcn/ui + FastAPI Render

### 1. Objetivo

Desarrollar el módulo frontend de autenticación de LungSeg, utilizando React, TypeScript y shadcn/ui, consumiendo exclusivamente los endpoints AUTH del backend FastAPI publicado en Render.

El desarrollo se realizará localmente en:

`http://localhost:5173`

No implementar todavía módulos clínicos ni dashboards administrativos.

### 2. Contexto

Frontend editable:

`UI-LUNGCANCER`

Backend de referencia, exclusivamente lectura:

`C:\Users\Eduar Garcia\Desktop\BACKEND-LUNGCANCER-API\src`

Backend publicado:

FastAPI alojado en Render.

Diseños:

Google Stitch mediante MCP.

Proyecto visual principal:

`projects/10649889997717986912`

Nombre: Lung AI Segmentation UI - REACT.

Plan de trabajo:

`PLAN-WORK/WORK-PLAN.MD`

### 3. Restricciones obligatorias

El único repositorio que puedes modificar es `UI-LUNGCANCER`.

Está prohibido:

- Modificar archivos del backend.
- Ejecutar migraciones Alembic.
- Modificar Neon PostgreSQL.
- Cambiar configuraciones de Render.
- Modificar diseños originales de Stitch.
- Exponer credenciales o secretos.
- Crear endpoints ficticios.
- Implementar lógica de autenticación exclusivamente en React.
- Utilizar credenciales administrativas reales para pruebas automatizadas.
- Deshabilitar controles de seguridad para solucionar errores de integración.

Si existe una incompatibilidad con FastAPI, documentarla y detener solamente la funcionalidad afectada.

### 4. Tecnologías

Utilizar versiones estables compatibles de:

- React.
- TypeScript.
- Vite.
- Tailwind CSS v4.
- shadcn/ui.
- React Router.
- TanStack Query.
- Axios.
- React Hook Form.
- Zod.
- Lucide React.
- Sonner.
- Vitest.
- React Testing Library.
- MSW.

Utilizar TypeScript estricto y npm con lockfile.

---

# FASE AUTH-01 — AUDITORÍA DE API Y DISEÑOS [ESTADO: COMPLETED]

> **Informe detallado:** Ver [AUTH-01-ANALISIS-API-DISENOS.md](../docs/analysis/AUTH-01-ANALISIS-API-DISENOS.md)

## Actividades

1. [x] Inspeccionar el proyecto frontend existente.
2. [x] Revisar `PLAN-WORK/WORK-PLAN.MD`.
3. [x] Consultar mediante Stitch MCP las pantallas de autenticación (`projects/10649889997717986912`).
4. [x] Identificar sus colores, tipografías, espaciados y componentes (Geist, JetBrains Mono, Dark-Field palette).
5. [x] Inspeccionar los routers AUTH del backend local (`lungseg_api/modules/auth/router.py`).
6. [x] Identificar los schemas Pydantic (`lungseg_api/schemas/auth.py`, `lungseg_api/core/responses.py`).
7. [x] Identificar constantes y códigos de error (`ErrorCode`, `ErrorMessage`).
8. [x] Revisar los mecanismos de cookies (`refresh_token`, `csrf_token`), JWT y CSRF (HMAC).
9. [x] Consultar OpenAPI del backend publicado en Render (`https://api-lungcancer-ai.onrender.com/openapi.json`).
10. [x] Comparar los contratos publicados con el código local.

Consultar los endpoints reales correspondientes a:

```text
/api/v1/auth/login             [Publicado: POST /api/v1/auth/login]
/api/v1/auth/refresh           [Publicado: POST /api/v1/auth/refresh]
/api/v1/auth/logout            [Publicado: POST /api/v1/auth/logout]
/api/v1/auth/logout-all        [Publicado: POST /api/v1/auth/logout-all]
/api/v1/auth/activate-account  [Publicado: POST /api/v1/auth/activate-account (Nota: no es /auth/activate)]
/api/v1/auth/forgot-password   [Publicado: POST /api/v1/auth/forgot-password]
/api/v1/auth/reset-password    [Publicado: POST /api/v1/auth/reset-password]
/api/v1/auth/me                [Publicado: GET /api/v1/auth/me (Nota: no es /me)]
/api/v1/auth/csrf              [Publicado: GET /api/v1/auth/csrf]
```

No asumir que todas esas rutas coinciden literalmente con las publicadas.

Verificar métodos, cuerpos, cabeceras, respuestas y códigos HTTP.

## Entregables

- [x] Inventario de endpoints AUTH.
- [x] Contratos de entrada y salida.
- [x] Análisis de sesiones y cookies.
- [x] Inventario de pantallas Stitch.
- [x] Identificación de bloqueos y retos de integración.
- [x] Matriz de correspondencia pantalla-endpoint.

No modificar el backend.

---

# FASE AUTH-02 — PREPARACIÓN TÉCNICA DE REACT [ESTADO: COMPLETED]

## Actividades

1. [x] Inicializar Vite con React y TypeScript.
2. [x] Mantener el directorio actual `UI-LUNGCANCER` (preservados `.agents`, `docs`, `PLAN-WORK`).
3. [x] Instalar y configurar Tailwind CSS v4 (`@tailwindcss/vite` + `globals.css` Dark-Field).
4. [x] Instalar shadcn/ui (`components.json`, `cn` helper, componentes `Button`, `Input`, `Label`, `Card`).
5. [x] Configurar alias `@/` en `tsconfig.app.json` y `vite.config.ts`.
6. [x] Configurar React Router v6 con rutas de autenticación.
7. [x] Configurar TanStack Query v5 (`QueryProvider`).
8. [x] Configurar Axios (`apiClient` con `baseURL` y `withCredentials: true`).
9. [x] Configurar React Hook Form y Zod.
10. [x] Configurar Vitest y Testing Library (`vitest.config.ts`, `tests/setup.ts`, smoke test pasando).
11. [x] Definir scripts de ejecución (`dev`, `build`, `lint`, `test`).
12. [x] Configurar ESLint y formato (0 errores, 0 warnings).

No sobrescribir `.agents` ni `PLAN-WORK`.

## Variables de entorno

- [x] Crear `.env.example`: `VITE_API_BASE_URL=https://api-lungcancer-ai.onrender.com/api/v1`
- [x] Crear `.env.development`: `VITE_API_BASE_URL=https://api-lungcancer-ai.onrender.com/api/v1`

No incluir contraseñas, tokens ni secretos.

## Vite

Configurar el servidor local para usar el puerto 5173:

```typescript
server: {
  port: 5173,
  strictPort: true,
  proxy: {
    '/api/v1': {
      target: 'https://api-lungcancer-ai.onrender.com',
      changeOrigin: true,
      secure: true,
    },
  },
}
```

Esto evitará que Vite cambie silenciosamente a otro puerto y genere diferencias con el origen permitido en CORS.

## Criterios de aceptación

- [x] React inicia correctamente.
- [x] `http://localhost:5173` configurado estrictamente.
- [x] TypeScript compila (`npm run build` OK).
- [x] shadcn/ui funciona.
- [x] Tailwind está configurado.
- [x] Pruebas unitarias pasan (`npm run test` OK).
- [x] Linter limpio (`npm run lint` OK).
- [x] No se alteró el backend.

---

# FASE AUTH-03 — DISEÑO DE LAS PANTALLAS [ESTADO: COMPLETED]

## Objetivo

Implementar las pantallas de autenticación tomando como referencia visual principal Google Stitch.

## Pantallas Implementadas

### Login (`src/features/auth/pages/LoginPage.tsx`)
- [x] Correo electrónico institucional.
- [x] Contraseña con alternancia de visibilidad (mostrar/ocultar).
- [x] Enlace a recuperación de contraseña.
- [x] Checkbox para persistencia de sesión.
- [x] Botón de inicio de sesión con estado de carga interactivo (`Loader2`).
- [x] Manejo de errores de validación de Zod y de servidor FastAPI (`401`, `403`, `429`).
- [x] Pie de tarjeta con estado del nodo PACS DICOM y cifrado TLS 1.3.

### Activación de cuenta (`src/features/auth/pages/ActivateAccountPage.tsx`)
- [x] Validación de token de invitación hospitalaria (parámetro query `?token=` o manual).
- [x] Nueva contraseña clínica y confirmación.
- [x] Matriz de políticas de seguridad en tiempo real (Argon2id / ENS Alta Disponibilidad).
- [x] Notificaciones para enlace inválido o expirado.
- [x] Confirmación de activación y enlace directo al login.
- [x] Riel lateral de soporte de emergencia clínica 24/7 (Ext. 4402).

### Recuperación de contraseña (`src/features/auth/pages/ForgotPasswordPage.tsx`)
- [x] Campo de correo con etiqueta ID CLÍNICO.
- [x] Validación Zod de correo institucional.
- [x] Envío de solicitud con indicador de progreso.
- [x] Mensaje neutral para mitigar enumeración de cuentas.
- [x] Vista de confirmación con instrucción de 15 minutos de validez y opción de reintento.

### Restablecimiento de contraseña (`src/features/auth/pages/ResetPasswordPage.tsx`)
- [x] Detección y validación de token desde URL `?token=...`.
- [x] Nueva contraseña y confirmación de contraseña.
- [x] Medidor de fortaleza de contraseña en 4 niveles (Débil, Aceptable, Fuerte, Excelente).
- [x] Lista de comprobación criptográfica en tiempo real (4 parámetros).
- [x] Manejo de errores para token inválido o expirado.
- [x] Pantalla de éxito con redirección guiada al portal seguro.

### Sesión autenticada (`src/features/auth/pages/SessionPage.tsx`)
- [x] Identidad del usuario autenticado (nombre, email, ID) vía `GET /api/v1/auth/me`.
- [x] Roles clínicos asignados (`RADIOLOGIST`, `ADMIN`).
- [x] Diagnóstico de tokens en tiempo de ejecución (JWT en memoria, CSRF Token y Cookies).
- [x] Botón interactivo de prueba de renovación de sesión (`POST /api/v1/auth/refresh`).
- [x] Botones de cierre de sesión local y remota en todos los dispositivos (`POST /api/v1/auth/logout` y `/logout-all`).
- [x] Monitor de telemetría de salud de la API (`GET /api/v1/health`).

## Diseño visual y accesibilidad
- [x] Tema Dark-Field obsidian fiel a Stitch (`#09090b` / `#121215`).
- [x] Paleta violeta / cian / esmeralda de Google Stitch MCP (`projects/10649889997717986912`).
- [x] Tipografías Geist y JetBrains Mono.
- [x] Layout unificado (`AuthLayout.tsx`) con cabecera de versión y pie de cumplimiento RGPD/HIPAA.
- [x] Suite de tests unitarios completa (11/11 tests pasando en Vitest).
- [x] Compilación limpia (`npm run build`) y linter sin advertencias (`npm run lint`).

---

# FASE AUTH-04 — CLIENTE HTTP E INTEGRACIÓN [ESTADO: COMPLETED]

## Objetivo

Conectar React con FastAPI en Render.

## Entregables Completados

### Cliente Axios (`src/lib/api/client.ts`)
- [x] Configuración de `baseURL` (`import.meta.env.VITE_API_BASE_URL || "/api/v1"`).
- [x] Timeout de 20,000ms con `withCredentials: true` para cookies `HttpOnly` (`refresh_token`, `csrf_token`).
- [x] Interceptor de petición para inyección automática de cabecera `Authorization: Bearer <access_token>`.
- [x] Inyección de cabecera `X-CSRF-Token` en solicitudes de renovación `/auth/refresh`.
- [x] Interceptor de respuesta con Mutex y Cola de Espera (`failedQueue`) para evitar múltiples peticiones concurrentes a `/auth/refresh`.
- [x] Normalización de respuestas y desacoplamiento para evitar bucles infinitos en 401 de login/refresh.

### Servicio de Autenticación (`src/features/auth/services/auth.service.ts`)
- [x] `login(payload)` &rarr; `POST /api/v1/auth/login` (recibe y resguarda tokens).
- [x] `refreshToken()` &rarr; `POST /api/v1/auth/refresh` (renovación silenciosa con HMAC CSRF).
- [x] `getCsrfToken()` &rarr; `GET /api/v1/auth/csrf` (recuperación de token CSRF ligado a cookie).
- [x] `getCurrentUser()` &rarr; `GET /api/v1/auth/me` (perfil clínico del usuario autenticado).
- [x] `logout()` &rarr; `POST /api/v1/auth/logout` (revocación de sesión actual en backend).
- [x] `logoutAll()` &rarr; `POST /api/v1/auth/logout-all` (revocación en todos los dispositivos).
- [x] `forgotPassword(payload)` &rarr; `POST /api/v1/auth/forgot-password` (emisión de enlace de recuperación).
- [x] `resetPassword(payload)` &rarr; `POST /api/v1/auth/reset-password` (establecimiento de nueva contraseña con token firmado).
- [x] `activateAccount(payload)` &rarr; `POST /api/v1/auth/activate-account` (activación de credencial inicial para nuevos especialistas).
- [x] `checkHealth()` &rarr; `GET /api/v1/health` (monitor de telemetría y disponibilidad de Render).

### Tipado y Manejo de Errores
- [x] Esquemas Pydantic replicados como interfaces TypeScript en `src/features/auth/types/index.ts`.
- [x] Errores categorizados (400, 401, 403, 422, 429, red) con mensajes legibles para el clínico sin exposición de stack traces.
- [x] Tests de integración y cliente HTTP pasando (14/14 tests en Vitest).

---

# FASE AUTH-05 — AUTENTICACIÓN Y SESIONES [ESTADO: COMPLETED]

## Login e Integración de Sesión
- [x] Formularios validados estrictamente con React Hook Form y Zod (`loginSchema`).
- [x] Gestión de tokens en memoria y sincronización no bloqueante con `sessionStorage`.
- [x] Delegación de cookies de sesión segura (`refresh_token`, `csrf_token`) como First-Party gracias al proxy de Vite.
- [x] Contexto global y hook `useAuth()` con TanStack Query (`src/features/auth/context/AuthContext.tsx`).
- [x] Recuperación y caché de perfil (`/api/v1/auth/me`) con invalidación tras 5 minutos o logout.

## Renovación de Sesión y Logout
- [x] Renovación silenciosa con protección anti-bucles y mutex/cola de espera en peticiones concurrentes (`src/lib/api/client.ts`).
- [x] Implementación de logout unitario (`/auth/logout`) y global en todos los dispositivos (`/auth/logout-all`).
- [x] Limpieza completa de caché médica en TanStack Query (`queryClient.clear()`) para prevenir exposición de datos sensibles.

## Rutas Protegidas y Control de Acceso
- [x] Guardián de rutas protegidas (`src/features/auth/components/ProtectedRoute.tsx`) con preservación de ruta de origen y soporte opcional de roles.
- [x] Guardián de rutas públicas (`src/features/auth/components/PublicOnlyRoute.tsx`) que redirige a `/session` si el usuario ya está autenticado.
- [x] Pantalla técnica de Acceso Denegado 403 (`src/features/auth/pages/ForbiddenPage.tsx`).
- [x] Soporte de roles clínicos reales recibidos de FastAPI (`ADMIN`, `RADIOLOGIST`, `PATIENT`).

---

# FASE AUTH-06 — PRUEBAS Y VALIDACIÓN [ESTADO: COMPLETED]

## Pruebas de Componentes y Páginas
- [x] Cobertura unitaria y de renderizado para `LoginPage`: correo, contraseña, toggle mostrar/ocultar, checkbox remember, estados de carga y validaciones.
- [x] Cobertura para `ForgotPasswordPage`: envío de correo, validación y confirmación.
- [x] Cobertura para `ResetPasswordPage`: checklist criptográfico, medidor de entropía y actualización con token.
- [x] Cobertura para `ActivateAccountPage`: activación con código hospitalario, validación y confirmación.
- [x] Cobertura de guardianes de ruta (`ProtectedRoute`, `PublicOnlyRoute`, redirección a `/forbidden`).

## Pruebas de Integración con Mock Service Worker (MSW)
- [x] Configuración de MSW en `tests/mocks/handlers.ts` y `tests/mocks/server.ts` simulando todos los endpoints FastAPI.
- [x] Handshake de login exitoso (200), credenciales inválidas (401), cuenta inactiva (403).
- [x] Renovación con validación CSRF HMAC exitosa y fallida.
- [x] Consulta de perfil médico `/auth/me` con roles.
- [x] Cierre de sesión individual y global.
- [x] Solicitud de restablecimiento, activación de cuenta y telemetría de salud (`/health`).

## Verificación de Calidad
- [x] `npm run test`: **28 pruebas pasando (8 suites de test, 0 fallos)** en Vitest.
- [x] `npm run lint`: **0 errores, 0 advertencias** en ESLint.
- [x] `npm run build`: **Compilación de producción exitosa en Vite + TypeScript estricto** en dist/.
- [x] Servidor de desarrollo preparado en puerto 5173 con proxy transparente hacia Render (`https://api-lungcancer-ai.onrender.com`).

---

# ESTRUCTURA OBJETIVO

```text
UI-LUNGCANCER/
├── .agents/
├── PLAN-WORK/
│   └── WORK-PLAN.MD
├── public/
├── src/
│   ├── app/
│   │   ├── layouts/
│   │   │   └── AuthLayout.tsx
│   │   ├── providers/
│   │   └── router/
│   ├── components/
│   │   ├── ui/
│   │   └── shared/
│   ├── features/
│   │   └── auth/
│   │       ├── components/
│   │       ├── pages/
│   │       ├── hooks/
│   │       ├── services/
│   │       ├── schemas/
│   │       └── types/
│   ├── lib/
│   │   ├── api/
│   │   │   ├── client.ts
│   │   │   ├── errors.ts
│   │   │   └── generated/
│   │   ├── constants/
│   │   └── utils.ts
│   ├── styles/
│   ├── App.tsx
│   └── main.tsx
├── tests/
├── .env.example
├── .env.development
├── package.json
├── package-lock.json
├── vite.config.ts
└── README.md
```

Adaptar esta estructura cuando las necesidades reales del código lo justifiquen. No crear archivos vacíos innecesarios.

---

# CRITERIOS DE ACEPTACIÓN

- [x] React funcional en localhost:5173.
- [x] TypeScript configurado.
- [x] shadcn/ui integrado.
- [x] Diseño AUTH basado en Stitch.
- [x] Formularios funcionales.
- [x] Validaciones Zod.
- [x] Cliente Axios centralizado.
- [x] Integración con Render.
- [x] CORS verificado.
- [x] Cookies y CSRF verificados.
- [x] Login real.
- [x] Consulta del usuario autenticado.
- [x] Renovación de sesión.
- [x] Logout.
- [x] Activación de cuentas.
- [x] Recuperación de contraseña.
- [x] Rutas protegidas.
- [x] Errores HTTP controlados.
- [x] Pruebas automatizadas (42/42 tests passing en 12 suites).
- [x] Build satisfactorio (Vite dist).
- [x] Backend sin modificaciones.
- [x] Documentación actualizada.

---

# ETAPA ADMIN — PANEL DE CONTROL CLÍNICO & INVITACIONES (`/admin`) [ESTADO: COMPLETED]

Implementación completada según el diseño Stitch `c802af66366345dfb91ac6ed083a38e2` (*PulmoScan AI - Panel de Administración Clínica*).

### Subfases Realizadas:
1. **ADMIN-01: Contratos y Schemas**
   - Interfaces `AccountInvitationPayload` y `RoleAssignmentPayload`.
   - Schema Zod `inviteClinicianSchema` y tipos inferidos.
   - Métodos `authService.inviteAccount` y `authService.assignUserRole`.
2. **ADMIN-02: Shell y Layout de Estación Clínica (`ClinicalLayout.tsx`)**
   - Sidebar interactivo (ancho 72 / 18rem) con navegación por módulos clínicos.
   - Telemetría de hardware en tiempo real: CPU EPYC 28%, VRAM GPU 64% (51.2 GB), Cluster A100.
   - Topbar clínica fija con selector de hospital, estado de red PACS (TLS 1.3), buscador y chip de usuario autenticado con botón de logout.
3. **ADMIN-03: Panel de Control de Administración (`AdminDashboardPage.tsx`)**
   - Command Bar con badge animado "ENLACE DICOM ACTIVO" y botones de acción rápida.
   - 4 Tarjetas de KPIs clínicos (Estudios TC procesados hoy con +12.4% y 99.4% precisión, Nódulos detectados con conteo de malignidad crítica, Latencia media PACS DICOM 18.2ms y Carga GPU Cluster 68%).
   - Gráfico SVG vectorial de rendimiento en 24h (`InferencePerformanceChart.tsx`) con filtros Hoy/7D/30D, gradientes violeta y esmeralda.
   - Cola de Trabajo TC en tiempo real (`StudiesQueueTable.tsx`) con 5 casos clínicos anonimizados, badges de severidad y acciones (Visor 3D, cancelación, priorización).
   - Tarjetas de salud de Infraestructura DICOM (`InfrastructureStatusCard.tsx`) y flujo de auditoría clínica en tiempo real (`AuditStreamCard.tsx`).
4. **ADMIN-04: Diálogo Modal de Invitación a Facultativos (`InviteClinicianDialog.tsx`)**
   - Modal accesible con selección de rol clínico (`RADIOLOGIST`, `ADMIN`, `PATIENT`).
   - Envío asíncrono a `/api/v1/auth/invitations` con spinner y alerta de errores.
   - Visualización y copia del token de activación generado.
5. **ADMIN-05: Enrutamiento y Verificación de Calidad**
   - Configuración en `src/app/router/index.tsx` montando `/admin` bajo `ClinicalLayout` y `ProtectedRoute`.
   - Redirección inteligente post-login hacia la estación clínica `/admin`.
   - Cobertura de pruebas unitarias completa con 40 pruebas pasando exitosamente en 11 suites.
   - ESLint con 0 errores y 0 warnings.
   - Compilación exitosa en Vite production build.
6. **ADMIN-06: Control de Acceso Basado en Roles (RBAC) & Portal de Paciente**
   - Diferenciación visual y operativa completa en `ClinicalLayout.tsx` según `user.roles`:
     - Para `PATIENT`: Subtítulo "Portal del Paciente", menú simplificado ("Mis Estudios e Informes TC", "Mi Perfil & Seguridad"), insignia de "Cifrado E2EE Activo", y ocultamiento total de telemetría de GPUs y consolas de infraestructura PACS.
     - Para `ADMIN` / `RADIOLOGIST`: Subtítulo "Admin Console" / "Estación Radiológica", telemetría de hardware A100 y administración de nodos.
   - Creación de la vista dedicada `PatientStudiesPage.tsx` (`/my-studies`) con exploraciones, informes validados y descarga de PDFs.
   - Redirección dinámica basada en roles (`RootRedirect.tsx`): los pacientes van automáticamente a `/my-studies` y los administradores a `/admin`.
   - Adaptación de `SessionPage.tsx` mostrando dinámicamente "PERFIL DEL PACIENTE" o "PERFIL DE FACULTATIVO".
   - Blindaje de la ruta `/admin` restringida exclusivamente a `ADMIN` y `RADIOLOGIST`.
   - Suite de pruebas ampliada a 42/42 tests pasando (12 suites).

---

# ETAPA UI-07 — MÓDULO DE PACIENTES (`/admin/patients`, `/my-record`) [ESTADO: COMPLETED]

> **Informe de cierre:** Ver [UI-07-CIERRE-PACIENTES.md](../docs/analysis/UI-07-CIERRE-PACIENTES.md)

- [x] `UI-07.1` – `UI-07.7`: CRUD administrativo de pacientes, transiciones de estado (`active`/`inactive`/`archived`), vinculación/desvinculación 1:1 con cuenta `PATIENT`, vista de solo lectura `/my-record`, protección de campos sensibles y 119/119 pruebas aprobadas en 23 suites (Vitest + MSW).

---

# ETAPA UI-09 — AUDITORÍA Y REFINAMIENTO DE INTERFACES POR ROL (`ADMIN`, `RADIOLOGIST`, `PATIENT`)

> **Informe de auditoría:** Ver [UI-09.1-AUDITORIA-REFINAMIENTO-UI.md](../docs/analysis/UI-09.1-AUDITORIA-REFINAMIENTO-UI.md)

## FASE UI-09.1 — Auditoría y Planificación [ESTADO: COMPLETED]
- [x] Inspección de todas las rutas, layouts, páginas y componentes actuales (`src/app`, `src/features/{auth,admin,patient}`, `src/components`).
- [x] Consulta de diseños y design systems en Google Stitch MCP (`projects/10649889997717986912`: *Obsidian* y *Clinical Diagnostic Precision*).
- [x] Contraste de contratos OpenAPI reales publicados en Render (`https://api-lungcancer-ai.onrender.com/openapi.json`, 32 endpoints).
- [x] Inventario completo de pantallas, matriz por rol, análisis de consistencia Dark-Field, responsive, accesibilidad y propuesta de navegación.
- [x] Definición del plan incremental `UI-09.1` a `UI-09.7` sin modificar backend, Neon, Render ni pantallas funcionales todavía.

## FASE UI-09.2 — Unificación Dark-Field (Obsidian), Primitives UI, Foco y Rutas de Error [ESTADO: COMPLETED]
- [x] Alinear `src/styles/globals.css`, `src/App.tsx`, `index.html` y `src/components/ui/{button,input,label,card,badge,alert}.tsx` con el sistema Obsidian (`#09090b`, `#0c0c0f`, `#121215`, `#27272a`, `#a78bfa`, `#34d399`, `#ef4444`).
- [x] Estandarizar anillos `focus-visible`, tecla `Escape`, focus trap, foco inicial y retorno de foco en modales (`useDialogAccessibility`, `InviteClinicianDialog`, `PatientUserLinkDialog`, `AlertDialog`).
- [x] Mejorar `ForbiddenPage.tsx` con retorno seguro según rol/sesión (`resolveSafeHomeDestination`) y agregar ruta catch-all `*` (`NotFoundPage.tsx`).

## FASE UI-09.3 — Reorganización de Navegación y Shell (`ClinicalLayout`, `AuthLayout`, `RootRedirect`) [ESTADO: COMPLETED]
- [x] Eliminar enlaces bloqueados con `toast` (`/studies`, `/segmentation`, `/pacs`), buscador sin acción, campana con alertas simuladas, selector decorativo de hospital y telemetría hardware `A100` hardcodeada.
- [x] Conectar el estado de API y BD en `ClinicalLayout.tsx` y `AuthLayout.tsx` con `GET /api/v1/health` y `GET /api/v1/ready` reales, y hacer clickable el chip de usuario hacia `/session`.
- [x] Separar la navegación por rol (`ADMIN`, `RADIOLOGIST`, `PATIENT`) con prioridad determinista (`resolvePrimaryRole`), crear `/radiologist` (`RadiologistWelcomePage.tsx`), restringir `/admin` a `ADMIN` y actualizar `RootRedirect.tsx`, `PublicOnlyRoute.tsx` y `resolveSafeHomeDestination`.

## FASE UI-09.4 — Dashboard Administrativo Real (`/admin`, solo `ADMIN`) [ESTADO: COMPLETED]
- [x] Restringir `/admin` al rol `ADMIN` y validar permisos por endpoint con `hasAdminPermission` evitando peticiones sin autorización.
- [x] Sustituir KPIs ficticios, gráfico SVG estático (`InferencePerformanceChart.tsx` retirado), cola de estudios TC simulada (`StudiesQueueTable.tsx` retirado), infraestructura ficticia (`InfrastructureStatusCard.tsx`) y `AuditStreamCard.tsx` mockeado por métricas reales obtenidas de `GET /api/v1/users`, `GET /api/v1/patients` (totales del servidor por filtro `status`), `GET /api/v1/roles`, `GET /api/v1/permissions`, `GET /api/v1/audit/events` (con paginación de servidor), `GET /api/v1/health` y `GET /api/v1/ready`.
- [x] Retirar botones simulados (`Reiniciar Inferencia`, `Exportar Informe de Auditoría`), conservar `InviteClinicianDialog` e indicar de forma honesta los módulos clínicos pendientes (DICOM / U-Net) y el alcance real de `/ready`.

## FASE UI-09.5 — Estación Radiológica Dedicada (`/radiologist`) [ESTADO: COMPLETED]
- [x] Crear la pantalla inicial dedicada para `RADIOLOGIST` (`/radiologist`) con bienvenida personalizada, identidad y resumen de cuenta real desde `/auth/me`, estado real e independiente de plataforma (`/health`, `/ready` con carga, error y reintento) y acceso directo a `/session` (más accesos multirrol condicionales a `/admin` o `/my-record` sin ampliar permisos).
- [x] Diferenciar claramente las capacidades activas de las futuras (Estudios Tomográficos TC/DICOM e Inferencia IA U-Net 3D marcadas como no disponibles) sin simular resultados médicos ni dar acceso a `/patients` o gestión de usuarios, validado con pruebas unitarias/integración (`135 passed`), TypeScript, ESLint y build de producción.

## FASE UI-09.6 — Refinamiento del Portal `PATIENT` y `SessionPage` [ESTADO: COMPLETED]
- [x] Adaptar `SessionPage.tsx` según `resolvePrimaryRole`: experiencia clara y no técnica para `PATIENT` ("Mi Perfil y Seguridad", sin exponer JWT, CSRF, HMAC, Vite Proxy, PostgreSQL ni nombres de fase), manteniendo la vista técnica para `ADMIN`/`RADIOLOGIST` y soporte multirrol sin ampliar permisos.
- [x] Añadir confirmación con `AlertDialog` al revocar sesiones individuales o cerrar todas las sesiones (`logoutAll`), actualizar caché y estado de la UI tras revocar, y mostrar mensajes comprensibles ante respuestas `401`, `403` y errores de red.
- [x] Restringir `/my-studies` exclusivamente al rol `PATIENT` en `ProtectedRoute`, añadir navegación rápida entre `/my-record`, `/my-studies` y `/session`, y actualizar la referencia «U-Net 3D» en `RadiologistWelcomePage.tsx` a «Segmentación de nódulos pulmonares mediante IA» (`144` pruebas aprobadas en Vitest).

## FASE UI-09.7 — Refinamiento de Flujos Admin (`Users`, `Audit`, `Roles`, `Patients`) y Cierre de Calidad [ESTADO: COMPLETED]
- [x] Añadir confirmación `AlertDialog` en cambios de estado destructivos (`Suspender`, `Deshabilitar`, `Revocar rol`) en `UsersDirectoryPage` y `UserDetailPage`, deshabilitando acciones en curso y normalizando mensajes HTTP (`formatAdminErrorMessage`).
- [x] Mejorar accesibilidad ARIA (`role="tablist"`, `role="tab"`, `role="tabpanel"`, navegación con flechas, `role="menu"`, `role="menuitemradio"`, cierre por `Escape`/clic externo y retorno de foco) en `UserDetailPage`, junto con enlaces cruzados desde `AuditEventsPage` / `PatientEditPage` hacia `/admin/users/:userId`.
- [x] Validar suite completa en Vitest + MSW (`152` pruebas aprobadas en `25` archivos), ESLint, TypeScript y build de producción sin regresiones, generando informe de cierre `docs/analysis/UI-09-CIERRE-REFINAMIENTO.md`.

## FASE UI-10.1 — Validación de Aceptación Funcional y Visual [ESTADO: COMPLETED]
- [x] Auditar rutas, matriz de aceptación por rol (`ADMIN`, `RADIOLOGIST`, `PATIENT`), flujos AUTH/sesiones, responsive, contraste y accesibilidad sin modificar código de aplicación (`docs/analysis/UI-10.1-VALIDACION-ACEPTACION.md`).

## FASE UI-10.2A — Corrección de Hallazgos Críticos (`F-01`, `F-02`, `F-03`, `F-04`) [ESTADO: COMPLETED]
- [x] Retirar telemetría PACS/DICOM/IA ficticia y el checkbox `remember` sin efecto en `LoginPage.tsx` y `auth.schemas.ts`.
- [x] Eliminar afirmaciones ficticias de `PACS Gateway`, `Inferencia IA ONLINE (0.04s)` y `ENCLAVE SINCRO` en `ActivateAccountPage.tsx`, manteniendo Dark-Field Obsidian con guía institucional neutra.
- [x] Sustituir la referencia `U-Net 3D` en `AdminDashboardPage.tsx` por `Segmentación de nódulos pulmonares mediante IA` y simplificar el pie de `AuthLayout.tsx` retirando `JWT + CSRF`.
- [x] Actualizar y ampliar pruebas Vitest (`153` pruebas aprobadas en `25` archivos), validar TypeScript, ESLint y build de producción (`docs/analysis/UI-10.2A-CORRECCION-HALLAZGOS.md`).

## FASE UI-10.2B — Accesibilidad, Coherencia Visual y Referencias Residuales [ESTADO: COMPLETED]
- [x] Retirar las últimas referencias engañosas (`Nodo DICOM PACS · Conectado` en `ForgotPasswordPage.tsx` y `ResetPasswordPage.tsx`, `ADMIN · Administrador TI / Nodo PACS` en `InviteClinicianDialog.tsx`).
- [x] Añadir enlace `Saltar al contenido` (`#main-content`) y corregir truncado del subtítulo móvil en `ClinicalLayout.tsx`; añadir guardia defensiva `PATIENT` en `PatientStudiesPage.tsx`.
- [x] Elevar contrastes WCAG AA (>= 4.5:1) en `globals.css` (`#8b8b94` sobre superficies `#09090b`/`#0c0c0f`/`#121215`/`#18181b`), botón `destructive` (`#dc2626` + `#fafafa`, `4.63:1`), unificar `focus-visible`, manejar fallos de portapapeles (`UserDetailPage`, `InviteClinicianDialog`) y añadir expansión controlada de metadatos en `AuditEventsPage.tsx`.
- [x] Validar TypeScript, ESLint, Vitest (`156` pruebas en `25` archivos) y build de producción, generando `docs/analysis/UI-10.2B-ACCESIBILIDAD.md`.

## FASE UI-10.2C — Optimización de Rendimiento, Carga Diferida y Regresiones [ESTADO: COMPLETED]
- [x] Implementar división de código por rutas con `React.lazy` e `import()` en `src/app/router/index.tsx` para portales `ADMIN`, `RADIOLOGIST`, `PATIENT`, `SessionPage` y vistas públicas/error (`LoginPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `ActivateAccountPage`, `ForbiddenPage`, `NotFoundPage`), manteniendo en el bundle inicial los proveedores, `apiClient`, guards y shells (`AuthLayout`, `ClinicalLayout`).
- [x] Incorporar `RouteSuspenseFallback` y `RouteSuspense` en `src/components/shared/RouteSuspenseFallback.tsx` dentro de `ProtectedRoute` / `PublicOnlyRoute` con soporte accesible (`role="status"`, `aria-live="polite"`, `aria-busy="true"`) y estilo Dark-Field Obsidian sin saltos visuales ni cargas de chunks restringidos ante redirecciones RBAC.
- [x] Validar TypeScript, ESLint, Vitest (`164` pruebas aprobadas en `26` archivos incluyendo `tests/app/LazyRouting.test.tsx`) y build de producción (`385.87 kB` JS inicial / `122.93 kB` gzip frente a `795.68 kB` / `207.32 kB`, `66` chunks JS, 0 advertencias), generando `docs/analysis/UI-10.2C-OPTIMIZACION-RENDIMIENTO.md`.

## FASE UI-10.3 — Validación Visual y Funcional en Navegador Real [ESTADO: COMPLETED]
- [x] Auditar los tres portales (`ADMIN`, `RADIOLOGIST`, `PATIENT`) y rutas públicas/error en Google Chrome y Microsoft Edge headless mediante CDP sobre `vite preview` en `375px`, `768px` y `1280px` (`0` errores de consola/red, `0` overflows globales, aislamiento de chunks `React.lazy` y recargas directas sin mutar Render), generando `docs/analysis/UI-10.3-VALIDACION-NAVEGADOR.md` con hallazgos `B-01` a `B-06`.

## FASE UI-10.4 — Cierre de Correcciones Visuales y Responsive [ESTADO: COMPLETED]
- [x] Corregir desbordamiento de botón `"Cerrar en todos mis dispositivos"` en `SessionPage.tsx`, truncados de `InfrastructureStatusCard.tsx` y KPI 4 de `AdminDashboardPage.tsx`, recorte de pestañas móviles (`375px`) en `UserDetailPage.tsx`, visualización completa/envuelta de UUID en `SessionPage.tsx` y `UserDetailPage.tsx`, cabeceras de `AdminDashboardPage.tsx` y `MyPatientRecordPage.tsx`, terminología neutral sin `"U-Net"` y guardas defensivas en `UserDetailPage.tsx`.
- [x] Validar regresiones con Vitest (`164/164` pruebas en `26/26` archivos), TypeScript, ESLint, build Vite (`385.87 kB` JS inicial, `0` advertencias) y re-auditoría Chrome + Edge CDP (`21/21` comprobaciones sin defectos), generando `docs/analysis/UI-10.4-CIERRE-CORRECCIONES-VISUALES.md`.

---

# ETAPA UI-11 — FOTOGRAFÍA DE PERFIL (`GET/PUT/DELETE /users/me/profile-photo`)

## FASE UI-11.1 — Contratos, Servicios y Hooks de Fotografía de Perfil [ESTADO: COMPLETED]
- [x] Contrastar contratos reales en OpenAPI de Render (`https://api-lungcancer-ai.onrender.com/openapi.json`: `ProfilePhotoDownloadResponse`, `ProfilePhotoMutationResponse`, `Body_upload_own_profile_photo_route_api_v1_users_me_profile_photo_put` y códigos `200`/`201`/`204`/`401`/`403`/`404`/`409`/`413`/`422`/`503`).
- [x] Implementar contratos TypeScript en `src/features/profile/types/index.ts` y utilidades de validación (`JPEG`/`PNG`/`WebP`, máximo 5 MiB), cálculo de renovación y clasificación de errores en `src/features/profile/utils/profilePhoto.utils.ts`.
- [x] Implementar servicio HTTP `profilePhotoService` (`GET`, `PUT` `multipart/form-data`, `DELETE`) reutilizando `apiClient` sin persistir URLs prefirmadas en `localStorage` ni `sessionStorage` (`src/features/profile/services/profilePhoto.service.ts`).
- [x] Implementar hooks de TanStack Query (`profilePhotoQueryKeys`, `useProfilePhotoQuery`, `useUploadProfilePhotoMutation`, `useDeleteProfilePhotoMutation`, `useProfilePhoto`) en `src/features/profile/hooks/useProfilePhoto.ts` con renovación proactiva previa a `expires_at`, invalidación post-mutación, limpieza por cierre de sesión o cambio de cuenta y protección anti-bucles ante errores de carga de imagen (`1` reintento reactivo máximo por versión).
- [x] Añadir handlers MSW en `tests/mocks/handlers.ts` y pruebas unitarias/integración en `tests/features/profile/{profilePhotoUtils.test.ts,profilePhotoService.test.ts,useProfilePhoto.test.tsx}` (`19` pruebas nuevas; suite completa `183/183` pruebas en `29/29` archivos, `tsc -b` y `eslint` limpios sin modificar componentes visuales ni AUTH).

## FASE UI-11.2 — Componentes Visuales e Integración de Avatar de Perfil [ESTADO: COMPLETED]
- [x] Crear `ProfileAvatar` (`src/features/profile/components/ProfileAvatar.tsx`) con estética Dark-Field Obsidian, soporte de tamaños (`sm`/`md`/`lg`/`xl`), eventos `onLoad`/`onError` y fallback a iniciales (`getInitials`).
- [x] Crear `ProfilePhotoManager` (`src/features/profile/components/ProfilePhotoManager.tsx`) con selector de archivos (`JPEG`/`PNG`/`WebP`, máx. `5 MiB`), validación previa, estados de carga/error (`409`/`413`/`422`/`503`), botón de reintento ante fallo de imagen y confirmación `AlertDialog` para eliminación (`204`), sin exponer credenciales de R2 ni jerga de almacenamiento.
- [x] Integrar `ProfileAvatar` en la barra superior de `src/app/layouts/ClinicalLayout.tsx` y `ProfilePhotoManager` en `src/features/auth/pages/SessionPage.tsx` para los tres roles (`ADMIN`, `RADIOLOGIST`, `PATIENT`).
- [x] Ampliar pruebas en `tests/features/profile/ProfilePhotoManager.test.tsx`, `tests/layouts/ClinicalLayout.test.tsx` y `tests/features/auth/SessionPage.test.tsx`, verificando `eslint .`, `tsc -b && vite build` (`1769` módulos) y `vitest run` (`190/190` pruebas aprobadas en `30/30` archivos).

---

# ETAPA UI-RAD — PORTAL DE RADIOLOGÍA (`RADIOLOGIST`)

## AUDITORÍA UI-RAD-00 — Inventario funcional y diseño del flujo de estudios [ESTADO: COMPLETED]

- [x] Inspeccionar `src/`, servicios, rutas, hooks, tipos, RBAC, duplicaciones, estado de ADMIN/RADIOLOGIST/PATIENT y plan vigente.
- [x] Confirmar las 12 operaciones de IA-06.2a mediante GET del OpenAPI publicado el 21/12/2026 y contrastar con router, esquemas, servicio, repositorio y migración RBAC locales de FastAPI en modo lectura.
- [x] Documentar flujo integral, matriz de permisos, navegación, pantallas, componentes reutilizables, estados independientes, trazabilidad, riesgos y pruebas por fase en [UI-RAD-AUDITORIA-FLUJO-ESTUDIOS.md](../docs/analysis/UI-RAD-AUDITORIA-FLUJO-ESTUDIOS.md).
- [x] Confirmar que ADMIN crea/asigna/archiva; RADIOLOGIST consulta y prepara series de estudios asignados; PATIENT consulta exclusivamente su proyección propia disponible. Aunque la migración concede `studies:create` a RADIOLOGIST, el router exige ADMIN para el alta.
- [x] Confirmar que la arquitectura visual UI-RAD-01 sigue reservada, salvo dashboard/perfil con API real y lectura del modelo predeterminado en Validación IA. La API de metadatos existe y aún no tiene consumidor frontend.

**Hito de revisión:** la auditoría finalizó en documentación. Posteriormente el usuario autorizó UI-RAD-03.1, limitada a lectura RADIOLOGIST y contratos de consulta. Las demás fases de implementación siguen pendientes de autorización. IA-06.2a permite avanzar con metadatos. IA-06.2b, IA-06.3, IA-06.4, IA-06.5 e IA-06.6 siguen pendientes. Las referencias históricas a estudios no publicados y Exp05 sin registrar deben leerse con su fecha original. El plan backend registra IA-06.2a publicada y Exp05 `0.5.0` disponible y predeterminado. La ejecución clínica permanece pendiente del pipeline.

## FASE UI-RAD-01 — Arquitectura Visual del Portal de Radiología [ESTADO: COMPLETED]
- [x] Inspeccionar la estructura actual (`ClinicalLayout`, `RadiologistWelcomePage`, `ProtectedRoute`, `SessionPage`, `ProfileAvatar`/`ProfilePhotoManager`) evitando duplicaciones y manteniendo el tema Dark-Field Obsidian y el rol RBAC real `RADIOLOGIST` (sin inventar permisos ni alterar `ADMIN`, `PATIENT` o el módulo de fotografías).
- [x] Definir mapa de rutas y configuración de navegación centralizada en `src/features/radiology/config/radiologyNavigation.ts` (`/radiologist`, `/radiologist/studies`, `/radiologist/evaluations`, `/radiologist/history`, `/session` como `Mi perfil`, más navegación reservada hacia `/radiologist/dicom-viewer` y `/radiologist/ai-validation`).
- [x] Definir fixtures locales de estructura claramente etiquetados como `MOCK` en `src/features/radiology/mocks/radiologyPortalMock.ts` sin simular pacientes, identificadores de estudios TC ni salidas de inferencia U-Net.
- [x] Implementar `RadiologyLayout` (`src/features/radiology/layouts/RadiologyLayout.tsx`) y la vista base reutilizable `RadiologySectionShellPage` (`src/features/radiology/pages/RadiologySectionShellPage.tsx`) con subnavegación responsive, breadcrumb contextual, guardas RBAC defensivas y carga diferida en `src/app/router/index.tsx`.
- [x] Actualizar el sidebar de `ClinicalLayout.tsx` para `RADIOLOGIST` (`Dashboard`, `Estudios`, `Evaluaciones`, `Historial`, `Mi perfil` y sección reservada `Visor DICOM` / `Validación IA`) preservando el drawer móvil y el comportamiento en escritorio, e integrar accesos directos desde `RadiologistWelcomePage.tsx`.
- [x] Validar navegación escritorio/móvil, estados 403 (`ForbiddenPage`), 404 (`/radiologist/ruta-inexistente` -> `NotFoundPage`), `tsc -b`, `eslint .`, `vite build` y suite de pruebas Vitest + MSW.

## FASE UI-RAD-02 — Bandeja y Gestión Base de Estudios Tomográficos (TC) [ESTADO: PENDING]
- [ ] UI-RAD-02A: completar alcance ADMIN y dashboard con métricas reales. La lectura RADIOLOGIST, detalle y series se realiza en la entrega específica UI-RAD-03.1 autorizada después de la auditoría; no implica completar toda UI-RAD-02A.
- [ ] UI-RAD-02B: alta de estudio ADMIN desde paciente activo, asignación de radiólogo activo, edición permitida y archivo/reactivación ADMIN. Mantener UUID único, bloquear doble envío, recuperar alta ante timeout y acordar idempotencia persistente con backend para garantizar deduplicación.
- [ ] UI-RAD-02C: integrar creación/edición de series CT en el mismo estudio, mostrar `ingestion_status` auténtico, consulta de archivados asignados y proyección `/studies/me` para PATIENT con vacío honesto hasta disponer de ingesta.
- [ ] Validar permisos por rol y recurso, incluyendo perfiles multirrol, paciente archivado, reasignación, series ajenas, errores de concurrencia, paginación y regresiones. No introducir filtros de servidor no soportados.

## FASE UI-RAD-03 — Evaluaciones Radiológicas e Historial Clínico [ESTADO: PENDING]

### UI-RAD-03.1 — Lectura de estudios CT asignados a RADIOLOGIST [ESTADO: COMPLETED]

- [x] Revisar auditoría, plan, navegación RADIOLOGIST y OpenAPI publicado el 21/12/2026. Confirmar que GET `/studies/me` y GET `/studies/me/{study_id}` son exclusivos del rol PATIENT; para RADIOLOGIST corresponden GET `/studies` y GET `/studies/{study_id}` con `studies:read`. GET `/studies/{study_id}/series` exige acceso al estudio padre. La API clínica filtra por asignación al usuario autenticado en RADIOLOGIST puro.
- [x] Implementar tipos de contratos, servicios y hooks de lectura en `src/features/studies/`, con Axios compartido, token Bearer, renovación, CSRF, cancelación, manejo de errores y claves de consulta por identidad y rol. Los hooks de proyección `/me` requieren PATIENT y quedan preparados para la futura pantalla propia.
- [x] Reemplazar el MOCK de `/radiologist/studies` por bandeja real de lectura, añadir `/radiologist/studies/:studyId` y paginación de series. Filtros admitidos para RADIOLOGIST: `status`, `page`, `size` (hasta 100). Conservar filtros al retornar desde el detalle; mostrar estados reales, fecha, referencia reducida de paciente y metadatos CT. Ajustar navegación y mensaje del dashboard a la disponibilidad de la lectura.
- [x] Verificar rol, permiso explícito cuando está presente y asignación antes de consultar series. ADMIN + RADIOLOGIST usa filtro administrativo `assigned_radiologist_id` igual a su propio ID; verifica también la asignación en el detalle y antes de leer series. FastAPI conserva el ámbito administrativo para multirrol, por lo que la comprobación contextual adicional del frontend complementa la autorización del servidor. Ocultar datos ante accesos denegados, no mostrar mensajes HTTP sin filtrar con posibles datos personales, cancelar consultas y no persistir datos clínicos en almacenamiento navegador.
- [x] Incorporar pruebas Vitest/MSW para navegación, filtros y paginación de estudios/series, proyección PATIENT, permisos, asignación, casos inaccesibles, fallo/reintento, revocación, vínculo cruzado y renovación de sesión. Fixtures exclusivamente en `tests/`.
- [x] Completar validación local el 21/12/2026. `tsc -b` y `npm run lint` aprobados. `npm test -- --maxWorkers=2 --minWorkers=1`: 273/273 pruebas aprobadas en 35/35 archivos, incluidas 15 pruebas nuevas de lectura y una ampliación de la matriz de rutas protegidas. `npm run build`: TypeScript y Vite aprobados (1793 módulos, páginas de estudios separadas mediante lazy loading). Persisten avisos de migración React Router v7 de la suite existente.

Archivos nuevos: `src/features/studies/types/index.ts`, `services/studies.service.ts`, `hooks/useStudies.ts`, `components/StudyReadUI.tsx` (bajo `src/features/studies/`), `src/features/radiology/pages/RadiologistStudiesPage.tsx`, `RadiologistStudyDetailPage.tsx` y `tests/features/radiology/RadiologistStudies.test.tsx`. Se actualizaron `src/app/router/index.tsx`, `src/features/auth/types/index.ts`, `src/features/radiology/config/radiologyNavigation.ts`, `mocks/radiologyPortalMock.ts`, `pages/RadiologistWelcomePage.tsx`, las pruebas `RadiologyPortalArchitecture.test.tsx`, `RadiologistWelcomePage.test.tsx` y `tests/features/auth/guards.test.tsx`.

Validación de integración mediante contrato público y MSW local. No se ejercitaron recursos clínicos autenticados de producción ni se realizó una prueba visual en navegador real. No se modificaron FastAPI, Neon ni Render y no hubo despliegue.

Alcance de UI-RAD-03.1 limitado a consultas. No incluye creación/edición/asignación/archivo, registro de series, portal de estudios PATIENT, visor, carga DICOM, evaluación, inferencia o despliegue. Finalizar tras validar la entrega.

### UI-RAD-03.2 — Creación y gestión clínica de estudios CT [ESTADO: IN_PROGRESS]

- [x] Diagnóstico previo a IA-06.2a.1: el POST `/studies` exigía ADMIN en router y servicio; `GET /patients` y su detalle administrativo no estaban disponibles para RADIOLOGIST puro. El permiso `studies:create` existía, pero todavía no habilitaba el alta efectiva.
- [x] Diagnóstico previo a IA-06.2a.1: ausencia de idempotencia persistente en POST de estudios y series. Los índices únicos de UID eran parciales y las peticiones repetidas podían producir otros UUID.
- [x] Documentar el plan de backend solicitado en [UI-RAD-03.2-PLAN-BACKEND.md](../docs/analysis/UI-RAD-03.2-PLAN-BACKEND.md), con autorización de paciente por concesión, selección clínica, autoasignación, idempotencia transaccional, contratos, migración, CORS y pruebas.
- [x] Dependencia de alta de estudios resuelta: IA-06.2a.1 publicada en Render y migración 20261221_08_clinical_access aplicada en Neon, según confirmación del usuario. GET de OpenAPI público verificado el 22 de diciembre de 2026.
- [ ] Gestión de series y demás mutaciones clínicas, pendientes de su fase correspondiente.

#### UI-RAD-03.2A — Creación de estudios RADIOLOGIST [ESTADO: COMPLETED]

- [x] Revisar UI-RAD-03.1 y confirmar los contratos publicados `GET /api/v1/studies/eligible-patients` y `POST /api/v1/studies` mediante OpenAPI de Render.
- [x] Añadir botón Nuevo estudio y ruta protegida `/radiologist/studies/new`, con permiso `studies:create` y rol RADIOLOGIST.
- [x] Implementar selector paginado de pacientes autorizados, con estados de carga, error, reintento y vacío. El formulario React Hook Form/Zod valida UUID del paciente, título de 1–120 caracteres y fecha opcional `YYYY-MM-DD`.
- [x] Enviar únicamente `patient_id`, `title` y `study_date` (nullable). El backend asigna el radiólogo. HTTP 201 devuelve `StudyResponse[StudyView]`.
- [x] Enviar `Idempotency-Key` UUID por intención de creación. Conservar la clave y una huella SHA-256 del contenido en `sessionStorage` de la pestaña, aisladas por usuario, y mantener el cuerpo original en memoria mientras el formulario esté abierto. Al recargar o volver a la ruta, se exige introducir los mismos datos para recuperar la solicitud sin persistir el contenido clínico. Se bloquean envíos simultáneos y se gestionan estados HTTP 400, 401, 403, 404, 409 (incluidos `IDEMPOTENCY_CONFLICT` e `IDEMPOTENCY_IN_PROGRESS`), 422, 429 y 5xx, errores de red y timeout. El contrato documenta `Idempotency-Replayed` en respuestas exitosas repetidas. Un rechazo definitivo del primer envío permite una nueva intención. Si hubo un resultado incierto previo, se conserva la clave hasta confirmar el resultado.
- [x] Invalidar las consultas de estudios y redirigir al detalle `/radiologist/studies/:studyId` tras el éxito. Mantener diseño Dark-Field Obsidian, etiquetas accesibles y disposición adaptable.
- [x] Validación final local del 22/12/2026 mediante `npm run build` (TypeScript `tsc -b` y Vite, 1795 módulos) y `npm run lint` (sin advertencias). Vitest/MSW con `npm test -- --maxWorkers=2 --minWorkers=1 --reporter=dot` aprobó 291/291 pruebas en 35/35 archivos, incluidas 33 del módulo de estudios (18 de creación). Las pruebas cubren selección paginada, campos y formatos, permisos, errores, doble envío, recuperación con verificación de la huella, timeout simulado después de la respuesta del servidor, invalidación y navegación. Una ejecución inicial sin limitar workers presentó un fallo de espera en AIModelsPortal; la ejecución final con dos workers aprobó toda la suite. Persisten avisos de migración de React Router v7.

Archivos de esta entrega: `src/app/router/index.tsx`, `src/features/radiology/pages/RadiologistStudiesPage.tsx`, `src/features/radiology/pages/RadiologistStudyCreatePage.tsx`, `src/features/studies/{types/index.ts,services/studies.service.ts,hooks/useStudies.ts,schemas/study.schemas.ts}`, `tests/features/radiology/RadiologistStudies.test.tsx` y este plan.

**Corrección posterior a la validación (22/12/2026).** El selector de pacientes podía perder la selección al desmontarse durante una revalidación de TanStack Query provocada por el foco de la ventana. Se mantiene el selector montado y controlado, se desactiva la revalidación automática por foco únicamente para pacientes elegibles y se ofrece actualización manual. La fecha inicia con la fecha local actual y tiene un límite máximo tanto en el control HTML como en Zod; la API conserva su fecha opcional. Se añadieron pruebas de selección durante revalidación, envío correcto y rechazo de fechas futuras. Verificación local: 293/293 pruebas en 35 archivos (35 pruebas del módulo de estudios), TypeScript, ESLint y Vite aprobados. CORS preflight de producción comprobado para el origen localhost y `Idempotency-Key`, y GET del selector sin autenticación devuelve 401 como corresponde.

Prueba adicional en Microsoft Edge headless con la compilación Vite y una API local simulada: selección por teclado nativo, conservación de la selección durante actualización, fecha inicial y máxima del día, POST con UUID y navegación al detalle aprobados. Los datos utilizados fueron ficticios.

La validación usa solicitudes de escritura simuladas por MSW. La consulta productiva se limita al GET del OpenAPI público. El alcance de UI-RAD-03.2A termina con la creación de estudios; series, DICOM, visor, inferencia y evaluaciones quedan pendientes. No se modifica backend, base de datos ni portales ADMIN/PATIENT y no se despliega el frontend.

#### UI-RAD-03.2B — Autorización clínica de pacientes desde ADMIN [ESTADO: COMPLETED]

- [x] Ampliación autorizada por el usuario el 22/12/2026 para gestionar las concesiones requeridas por el selector de Nuevo estudio de RADIOLOGIST.
- [x] Confirmar en OpenAPI de Render las operaciones GET `/api/v1/patients/{patient_id}/radiologists` (paginación), PUT `/api/v1/patients/{patient_id}/radiologists/{radiologist_id}` (200, concesión en `data`, sin cuerpo) y DELETE de la misma ruta (204, sin cuerpo). Confirmar la selección de cuentas por GET `/api/v1/users` con `role=RADIOLOGIST`, `status=active`, paginación y búsqueda. El contrato OpenAPI no publica el código concreto de permiso de concesión; el frontend restringe el acceso a ADMIN y respeta las respuestas de autorización del servidor.
- [x] Incorporar la tarjeta Autorizaciones clínicas de radiólogos al expediente existente `/admin/patients/:patientId`, con consulta bajo demanda, listado de concesiones vigentes o revocadas según resultado de API, búsqueda y selección de radiólogos activos, confirmación previa a conceder/revocar, estados de carga, vacío, error y reintento. Bloquear nuevas concesiones a pacientes inactivos o archivados; el servidor revalida el estado y los permisos en cada operación.
- [x] Invalidar las consultas de autorizaciones, auditoría y estudios RADIOLOGIST tras las operaciones. En otra sesión del radiólogo se puede actualizar el selector de pacientes elegibles mediante su acción de actualización.
- [x] Validación final local el 23/12/2026: `npm run lint` y `npm run build` (TypeScript `tsc -b` y Vite, 1796 módulos) aprobados. Suite Vitest/MSW con `npm test -- --maxWorkers=2 --minWorkers=1 --reporter=dot`: 299/299 pruebas en 36 archivos, incluidas seis pruebas nuevas de autorización, filtrado de radiólogos, concesión, revocación, cancelación, permisos, paciente inactivo, errores y elegibilidad posterior. Persisten los avisos de migración de React Router v7.

Archivos de esta entrega: `src/features/patient/components/PatientRadiologistAccessCard.tsx`, `pages/PatientEditPage.tsx`, `types/index.ts`, `services/patients.service.ts`, `hooks/usePatients.ts` y `tests/features/patient/PatientRadiologistAccess.test.tsx`. Se conserva la creación de estudios del portal RADIOLOGIST y las demás fases clínicas pendientes. Pruebas de escritura exclusivamente con MSW y datos ficticios. Sin cambios de backend, base de datos ni despliegue.

#### UI-RAD-03.2C — Edición de metadatos de estudios RADIOLOGIST [ESTADO: COMPLETED]

- [x] Confirmar por GET el OpenAPI de Render del 23/12/2026 y contrastar `PATCH /api/v1/studies/{study_id}` con el esquema, router, servicio y permisos locales del backend en modo lectura. `StudyUpdate` acepta `title` de 1–120 caracteres, no nulo cuando se incluye, y `study_date` ISO o null. Requiere `studies:update`, estudio activo y asignación clínica vigente para RADIOLOGIST. El servidor verifica que el paciente no esté archivado y bloquea cambios de fecha con UID DICOM vinculado. Backend suficiente para esta fase.
- [x] Añadir acción Editar estudio y ruta protegida `/radiologist/studies/:studyId/edit`, con control de rol, asignación, estado y permisos explícitos cuando están presentes. El perfil publicado de sesión contiene roles y la API realiza la autorización definitiva. Formulario precargado con React Hook Form/Zod, título y fecha como campos editables, fecha de solo lectura con UID y paciente en texto.
- [x] Integrar PATCH con Axios y AUTH existentes. Enviar únicamente campos modificados, comprobar estado y valores actuales antes de guardar o reintentar, prevenir envíos simultáneos, manejar errores 400/401/403/404/409/422/5xx y red. La comprobación previa reduce conflictos, sin control optimista atómico en el contrato actual.
- [x] Implementar guardado, cancelación, confirmación de descarte al navegar y advertencia al recargar. Invalidar las consultas de detalle y listado RADIOLOGIST mediante TanStack Query y volver al detalle con confirmación, valores persistidos y filtros de navegación conservados. Reutilizar componentes accesibles y adaptables Dark-Field Obsidian.
- [x] Añadir 20 pruebas Vitest/MSW de edición. Verificación final local: TypeScript, ESLint y Vite (1797 módulos) aprobados, 319/319 pruebas en 36 archivos, incluidas 55 del módulo de estudios y las seis de autorizaciones clínicas ADMIN. Pruebas con datos ficticios y sin escrituras reales. Persisten los avisos de migración a React Router v7.

Informe de contrato, archivos y validación: [UI-RAD-03.2C-CIERRE.md](../docs/analysis/UI-RAD-03.2C-CIERRE.md). Se completa exclusivamente la edición de estudios. La gestión de series CT, DICOM, visor, inferencia y evaluaciones continúa pendiente. Sin cambios de backend, Neon, Render, Cloudflare R2, portales ADMIN/PATIENT ni despliegue frontend.

#### UI-RAD-03.2D — Interfaz de importación DICOM a almacenamiento privado [ESTADO: IN_PROGRESS]

- [x] Consultar el OpenAPI de Render y revisar el router, schemas, servicios, permisos y adaptador R2 locales del backend. Confirmar nueve operaciones REST: POST/GET de sesiones, GET/DELETE de sesión, POST/GET de inventario, POST authorize, POST confirm y POST cleanup. Las operaciones de lectura requieren `studies:read`; escritura requiere `studies:update`, rol ADMIN/RADIOLOGIST con ámbito de estudio y creador de sesión (ADMIN puede administrar). La sesión tiene TTL 24 h, inventario de 1–10 000 archivos, lotes de registro de hasta 100, tamaño individual hasta 512 MiB y total hasta 50 GiB sujeto a configuración efectiva.
- [x] Confirmar estados exactos de sesión (`created`, `uploading`, `validating`, `needs_review`, `ready`, `publishing`, `published`, `failed`, `cancelled`, `expired`) y archivo (`pending`, `uploading`, `uploaded`, `verified`, `duplicate`, `excluded`, `promoted`, `failed`), y `dicom_status` (`pending`, `valid`, `invalid`, `undetermined`). IA-06.2b.3 confirma transporte con HEAD y lectura GET SHA-256 en el servidor; `uploaded` sigue con clasificación pendiente y no crea series.
- [x] Integrar las nueve operaciones en `dicomImportsService`, tipos exactos del contrato, selección múltiple y directorio con subdirectorios, hash SHA-256 en el cliente, sesión idempotente, registro de slots idempotente por lotes, PUT directo a URL R2, progreso individual/global, concurrencia máxima de tres PUT y confirmación serial para respetar el lease único de verificación de sesión.
- [x] Implementar recuperación de sesiones e inventarios, reintentos tras confirmar primero PUTs inciertos, recuperación de registros incompletos mediante la selección del inventario original, cancelación por revisión, limpieza diferida y tratamiento de expiración, errores HTTP, autorización y pérdida del ámbito. No se guardan URLs ni se registran cabeceras, rutas, archivos o datos clínicos.
- [x] Añadir pruebas MSW con objetos sintéticos. La simulación cubre UI, selección por bytes sin depender de nombre/extensión/MIME, SHA-256, destino R2, cabeceras condicionales, ausencia de Authorization/CSRF en el PUT, progreso, concurrencia, recuperación, idempotencia, cancelación, limpieza, permisos, expiración y errores.
- [x] Validación local final: Vitest/MSW 330/330 pruebas en 37 archivos, incluidas 11 nuevas de DICOM; TypeScript, ESLint y build Vite con 1800 módulos aprobados. Sin escrituras reales ni despliegue.
- [ ] Validar firma PUT, cabeceras firmadas y CORS contra R2 real mediante una carga autorizada de un objeto sintético. Las pruebas locales verifican el contrato y flujo contra MSW. La confirmación por HEAD/GET-SHA real de R2 continúa pendiente.

- [ ] UI-RAD-03A: acordar contrato de evaluación y firma clínica (IA-06.6), integrar borrador, observaciones y finalización manual con imágenes verificadas cuando exista UI-RAD-04B. La disponibilidad del worker no condiciona la lectura manual.
- [ ] UI-RAD-03B: historial clínico, adendas, trazabilidad de revisión IA y evaluación, auditoría contextual y publicación explícita de informes al paciente según permisos. Diferenciar evaluación finalizada de archivo administrativo.

## FASE UI-RAD-04 — Integración de Visor DICOM [ESTADO: PENDING]
- [ ] UI-RAD-04A: integrar carga privada tras IA-06.2b, conciliación de identidad/UID, progreso, validación de geometría/integridad y recuperación de lotes dentro de la serie original.
- [ ] UI-RAD-04B: integrar visor contextual por studyId/seriesId cuando esté disponible el acceso autorizado a imágenes. Seleccionar y validar motor DICOM, navegación multicorte, ventanas, orientación y escala; limpiar memoria/URLs al salir o perder acceso.

## FASE UI-RAD-05 — Validación Clínica de Segmentación IA (U-Net) [ESTADO: PENDING]
- [ ] UI-RAD-05A: confirmar contratos IA-06.3/4, seleccionar versión compatible con serie verificada mediante proyección clínica, solicitar análisis y seguir estado real del worker. Snapshot inmutable de versión, manifiesto, checkpoint, parámetros e instancias; reintentos seguros y modo manual.
- [ ] UI-RAD-05B: tras IA-06.5/6, cargar resultados privados, verificar alineación de máscaras y serie, mostrar procedencia experimental, revisar/aceptar/corregir/rechazar con persistencia y vincular análisis exacto a evaluación.

**Orden de integración propuesto para revisión:** UI-RAD-02A → 02B → 02C → 04A → 04B; 03A cuando el contrato clínico y el visor estén disponibles, en paralelo al desarrollo de 05A cuando IA-06.3/4 esté disponible; posteriormente 05B y 03B. Los números históricos de fase se conservan y el orden deriva de las dependencias técnicas descritas. Cada entrega contempla pruebas Vitest/MSW, RBAC real en entorno aislado, TypeScript, lint y build según corresponda. Las pruebas DICOM, worker y evaluación se detallan en el informe. Durante UI-RAD-00 no se ejecutaron pruebas funcionales autenticadas, no se crearon datos clínicos ni se modificó código o infraestructura.

---

# ETAPA UI-IA — MODEL REGISTRY

## FASE UI-IA-01 — Contratos y conexión del Model Registry [ESTADO: COMPLETED]

- [x] Inspeccionar la arquitectura frontend, apiClient, AUTH/RBAC y el OpenAPI publicado de Render.
- [x] Definir contratos TypeScript de modelos, versiones, artefactos, modelo predeterminado, estados, filtros y paginación.
- [x] Implementar las cinco operaciones GET de /ai-models y sus query keys y hooks TanStack Query, con controles de acceso ai_models:read y ai_models:read_default.
- [x] Reutilizar autenticación, refresh, CSRF y extractApiError. Manejar colecciones vacías, ausencia de predeterminado y errores 401/403.
- [x] Preparar etiquetas de estado y verificar los contratos con Vitest + MSW (11 pruebas), TypeScript y ESLint. Suite completa: 217/217 pruebas en 33/33 archivos.
- [x] Documentar el contrato y los archivos en `docs/analysis/UI-IA-01-CONTRATOS-MODEL-REGISTRY.md`.

## FASE UI-IA-02 — Directorio y detalle de modelos IA [ESTADO: COMPLETED]

- [x] Implementar el directorio `/admin/ai-models` con diseño Dark-Field, filtros por código exacto, tipo de tarea y estado, paginación real y conteo de versiones mediante el total de la consulta de versiones de cada modelo visible (size=1).
- [x] Consultar el modelo predeterminado mediante el hook de UI-IA-01, con estado explícito cuando no hay configuración y acceso independiente ai_models:read_default.
- [x] Implementar `/admin/ai-models/:modelId` y el listado de versiones con filtros por versión exacta y estado y paginación real.
- [x] Implementar `/admin/ai-models/:modelId/versions/:versionId` con arquitectura, canales, dimensiones, pipeline, umbral, compatibilidad y verificación. Mostrar únicamente campos técnicos identificados del contrato y omitir artefactos y metadatos privados de almacenamiento.
- [x] Integrar el acceso Modelos IA en el menú ADMIN, con carga diferida, ProtectedRoute y comprobación de ai_models:read cuando el perfil incluye permisos explícitos. La API aplica el control RBAC definitivo.
- [x] Reutilizar componentes shadcn/ui, PaginationBar, servicios, hooks y query keys de UI-IA-01. Implementar tablas adaptables a tarjetas en móvil, etiquetas, estados de carga, vacío, errores y reintento.
- [x] Añadir `tests/features/ai-models/AIModelsPortal.test.tsx` con 15 pruebas Vitest + MSW de navegación, menú móvil, filtros, paginación, detalle, catálogo vacío, permisos, errores y protección de campos sensibles.
- [x] Verificar `tsc -b`, `eslint .`, las 26 pruebas del módulo Model Registry, suite completa (232/232 pruebas en 34/34 archivos) y compilación local `npm run build` (1783 módulos).

Archivos nuevos de UI-IA-02 en `src/features/ai-models`: `pages/AIModelsDirectoryPage.tsx`, `pages/AIModelDetailPage.tsx`, `pages/AIModelVersionDetailPage.tsx`, `components/AIModelsAccess.tsx`, `components/AIRegistryUI.tsx` y `components/DefaultModelCard.tsx`. Integración en `src/app/router/index.tsx` y `src/app/layouts/ClinicalLayout.tsx`.

La validación de navegación y acceso utiliza respuestas simuladas mediante MSW. El catálogo real permanece vacío y la incorporación de Exp05 sigue pendiente. Compilación local solamente, sin despliegue.

## FASE UI-IA-03 — Administración del Model Registry [ESTADO: COMPLETED]

- [x] Confirmar OpenAPI publicado. En la reanudación del 17 de diciembre de 2026 se obtuvo correctamente `https://api-lungcancer-ai.onrender.com/openapi.json` mediante GET. Se contrastaron las rutas, métodos, esquemas de entrada y respuestas con el router, los modelos Pydantic y el servicio locales del backend en modo lectura.
- [x] Extender los servicios de UI-IA-01 con POST /ai-models, POST /ai-models/{model_id}/versions, POST /ai-models/{model_id}/versions/{version_id}/verify y PATCH /ai-models/{model_id}/versions/{version_id}/status.
- [x] Implementar hooks de mutación con permiso ADMIN + ai_models:manage e invalidación de colecciones y detalles afectados.
- [x] Añadir formulario Zod y React Hook Form para crear familias.
- [x] Añadir formulario para registrar metadatos de versiones. Valida arquitectura, pipeline, dimensiones, umbral, compatibilidad, formato, SHA-256 y clave canónica. No carga checkpoints.
- [x] Implementar confirmaciones de verificación, activación, desactivación y retiro. Aplicar las transiciones del backend, exigir evidencia técnica y bloquear la desactivación o el retiro de la versión predeterminada.
- [x] Manejar errores de API a través del extractor existente y mostrar estados de envío, éxito y reintento.
- [x] Agregar pruebas Vitest/MSW para payloads, formularios, validaciones, permisos y transición de estados. No se ejecutan escrituras contra producción.
- [x] Verificar TypeScript, ESLint sin advertencias, 32 pruebas del Model Registry, suite completa (238/238 pruebas en 34/34 archivos, `npm test -- --maxWorkers=2 --minWorkers=1`) y build local (1786 módulos). Tras los últimos ajustes se repitieron ESLint, build y las pruebas del Model Registry y ClinicalLayout (38/38 pruebas en 3/3 archivos). Vitest conserva avisos de migración a React Router v7 y un aviso de red de jsdom en pruebas existentes.

Rutas confirmadas en el OpenAPI publicado y router local (prefijo `/api/v1`): POST /ai-models (`ModelCreate`, 201), POST /ai-models/{model_id}/versions (`VersionCreate`, 201), POST /ai-models/{model_id}/versions/{version_id}/verify (sin cuerpo, 200) y PATCH /ai-models/{model_id}/versions/{version_id}/status (`VersionStatusChange`, 200). Las cuatro operaciones usan HTTPBearer y requieren ADMIN y ai_models:manage según el router. El portal comprueba adicionalmente ai_models:read cuando está informado en el perfil, y el backend aplica los permisos definitivos. La protección del predeterminado utiliza ai_models:read_default y bloquea las operaciones correspondientes si la consulta falla.

La creación de versiones registra metadatos de un objeto privado que debe existir previamente, usando la clave determinista exigida por el backend, el código de la familia y las extensiones `.pt`, `.pth` o `.safetensors` según el formato. La verificación POST comprueba el almacenamiento y checksum de versiones registradas o verificadas de familias activas. La activación exige familia activa, estado verificado, fecha de verificación, evidencia de almacenamiento y runtime y un único checkpoint primario verificado. La interfaz queda a la espera de esa evidencia técnica del backend. Exp05 permanece sin registrar.

En la reanudación se revisaron los cambios de Git y especialmente `AIModelVersionDetailPage.tsx`, se completaron las validaciones anteriores y se añadieron pruebas de confirmación, bloqueo de activación y RBAC. Se ajustó la espera de una prueba de carga diferida que fallaba intermitentemente bajo concurrencia. Las mutaciones se validaron con MSW y la consulta a producción fue únicamente el GET de OpenAPI. No hubo escrituras ni despliegue.

## FASE UI-IA-04 — Modelo predeterminado e integración final [ESTADO: COMPLETED]

- [x] Revisar la implementación existente de UI-IA-01 a UI-IA-03 y conservar sus rutas, servicios, controles de acceso y diseño Dark-Field Obsidian.
- [x] Consultar por GET el OpenAPI de Render el 17 de diciembre de 2026 y contrastar `PUT /api/v1/ai-models/default` con el router y el servicio locales de FastAPI en modo lectura.
- [x] Incorporar `AIDefaultModelChangeRequest`, `aiModelsService.setDefaultModel` y `useSetAIDefaultModelMutation`, con validación de la revisión obligatoria en el cliente, control ADMIN + ai_models:manage y autorización definitiva en el backend.
- [x] Implementar la selección en `DefaultModelCard` con `DefaultModelSelection`, filtros por tarea `lung_nodule_segmentation`, familias activas y versiones `available`, paginación real, comprobación técnica y confirmación explícita.
- [x] Mostrar la familia, versión, umbral y revisión vigentes o la ausencia de configuración. Mantener consulta de solo lectura con ai_models:read_default para ADMIN y RADIOLOGIST (sección Validación IA), sin acceso administrativo al catálogo desde esa proyección.
- [x] Enviar `expected_revision: 0` para la configuración inicial y la revisión observada para cambios posteriores. Ante HTTP 409, invalidar y volver a consultar el catálogo y el predeterminado, descartar la confirmación anterior y exigir nueva selección y confirmación. Bloquear el reintento mientras la configuración no se haya consultado correctamente.
- [x] Invalidar las consultas de Model Registry, incluidas familias, versiones y predeterminado, tras el cambio exitoso. Mantener estados de carga, envío, éxito, error, vacío y reintento, con accesibilidad y diseño responsive.
- [x] Incorporar pruebas Vitest/MSW de selección y elegibilidad, paginación, confirmación y cancelación, permisos y solo lectura, revisión inicial y vigente, invalidación, conflictos y fallos de actualización posteriores al conflicto.
- [x] Completar la verificación final de TypeScript (`tsc -b`), ESLint (`npm run lint`, sin advertencias), Vitest (`npm test -- --maxWorkers=2 --minWorkers=1`, 249/249 pruebas en 34/34 archivos, incluidas 43 pruebas del Model Registry) y compilación Vite (`npm run build`, 1787 módulos). Se añadieron 11 pruebas a las 238 aprobadas de UI-IA-03 y se amplió la prueba de navegación de radiología. La suite conserva los avisos de migración de React Router v7.

Contrato verificado: `PUT /api/v1/ai-models/default` recibe `DefaultModelChange` con `task_type` (literal `lung_nodule_segmentation`), `model_version_id` (UUID), `expected_revision` (entero no negativo o null según OpenAPI) y `reason` opcional. Responde HTTP 200 con `RegistryResponse[DefaultModelView]` y HTTP 422 ante errores de validación. El servicio local confirma el bloqueo por tarea, las revisiones inicial 0/resultante 1 y el incremento posterior, y HTTP 409 ante una revisión distinta o una versión inelegible. El cliente siempre exige y envía `expected_revision`; no usa el valor null para omitir la concurrencia.

La selección exige una familia activa de la tarea indicada, una versión disponible perteneciente a esa familia, verificación `runtime_verified`, fecha de verificación, evidencias de almacenamiento y ejecución y checkpoint primario verificado. Se reutiliza esta comprobación técnica con UI-IA-03. La consulta de solo lectura utiliza exclusivamente la proyección `DefaultModelView` y se mantiene disponible con ai_models:read_default, sin presentar acciones de escritura ni metadatos privados. El acceso al catálogo administrativo conserva su protección previa.

Archivos de UI-IA-04: `src/features/ai-models/{types/index.ts,services/aiModels.service.ts,hooks/useAIModels.ts,utils/aiModels.utils.ts,components/DefaultModelCard.tsx,components/DefaultModelSelection.tsx,components/AIModelsAccess.tsx,pages/AIModelsDirectoryPage.tsx}`, `src/app/{router/index.tsx,layouts/ClinicalLayout.tsx}`, `src/features/radiology/pages/RadiologySectionShellPage.tsx`, `tests/features/ai-models/AIModelsPortal.test.tsx`, `tests/features/radiology/RadiologyPortalArchitecture.test.tsx` y este plan.

La comprobación de producción se limitó a GET de OpenAPI. Las escrituras de prueba se simularon mediante MSW. No se registró ni activó Exp05, no se seleccionaron versiones reales, no se modificaron FastAPI, Neon, Render, Cloudflare R2 ni se desplegó el frontend. Los flujos de DICOM e inferencia permanecen pendientes.

## Configuración dinámica del Model Registry — manifiesto v2 [ESTADO: COMPLETED]

- [x] Auditar los modelos, Pydantic, TypeScript, wizard y código local original de Exp05; comprobar el SHA-256 y tamaño de `best_model.pth` solo mediante lectura. Confirmar que los JSONB permiten el manifiesto completo sin nueva migración.
- [x] Implementar en el backend local el protocolo v2 `unet2d_ct_windowed_v2` y perfil `unet2d_ct_windowed_v1`, los validadores de cortes, ventanas, orden de canales, geometría, cobertura, cargador y huella del manifiesto. Mantener las peticiones v1 existentes y añadir GET `/api/v1/ai-models/capabilities` protegido por RBAC.
- [x] Ampliar los tipos y Zod, integrar el catálogo backend, adaptar el wizard de tres pasos a cortes/ventanas independientes y canales calculados, parche/stride, forma exacta opcional, compatibilidad y revisión completa. Mostrar el manifiesto v2 en los detalles y comprobar huella runtime antes de ofrecer activación o selección.
- [x] Crear [EXP05-MANIFEST-V2.json](../docs/analysis/EXP05-MANIFEST-V2.json) y [diagnóstico, contrato y procedimiento posterior](../docs/analysis/MODEL-REGISTRY-CONTRATO-V2.md). La versión propuesta no fue registrada y la clave R2 es declarativa.
- [x] Backend: Ruff check y format aprobados; 285 pruebas unitarias/HTTP y 10 pruebas PostgreSQL del Model Registry aprobadas en TEST_DATABASE_URL de Neon (endpoint distinto del productivo, esquemas temporales). El manifiesto persistido conserva sus campos, y modificar su configuración impide validar la huella y activar la versión.
- [x] TypeScript, ESLint y Vite (1788 módulos) aprobados. Suite Vitest completa 255/255 pruebas en 34 archivos, incluidas 49 del Model Registry. Chrome headless con servidor local simulado confirmó que los tres pasos de Exp05 caben en 1366×768 y 1280×720 sin scroll de contenido; en 390×844 y 375×667 solo se desplaza el contenido, con cabecera y navegación visibles y sin scroll horizontal. Cero solicitudes de escritura durante la medición.

El worker integrado y la verificación runtime siguen pendientes. El manifiesto v1 no se convierte automáticamente. La UI exige la capacidad v2 para registrar; desplegar primero el backend y comprobar su contrato antes de publicar el frontend. Las operaciones en MSW y PostgreSQL de prueba son sintéticas. No se modificó Neon producción, Render ni Cloudflare R2, ni se registró/activó Exp05 o ejecutó inferencia clínica.

---

# CONTROL DE EJECUCIÓN

Actualizar `PLAN-WORK/WORK-PLAN.MD` con los estados:

- PENDING
- IN_PROGRESS
- BLOCKED
- COMPLETED

Ejecutar las fases en orden.

Antes de iniciar implementaciones que dependan de la API, verificar los contratos reales publicados.

La restricción de no avanzar a pacientes, estudios, dashboards o modelos de IA correspondía al alcance original de AUTH. Las etapas posteriores documentadas tienen su propio alcance. Después de UI-RAD-00 se completó UI-RAD-03.1 de lectura de estudios y series RADIOLOGIST. IA-06.2a.1 habilitó UI-RAD-03.2A de creación de estudios. Las demás funcionalidades requieren autorización de su fase correspondiente.

Al finalizar AUTH-01, entregar los hallazgos y continuar con AUTH-02 únicamente si el contrato publicado y los requisitos de integración están claros.

Al finalizar toda la etapa AUTH, entregar:

1. Resumen de funcionalidades.
2. Archivos creados.
3. Endpoints integrados.
4. Pantallas implementadas.
5. Pruebas ejecutadas.
6. Resultado de integración con Render.
7. Problemas de CORS o cookies.
8. Funcionalidades bloqueadas.
9. Recomendaciones para la siguiente etapa.

**Objetivo final: un frontend AUTH profesional, basado en Stitch, conectado a FastAPI Render y sin modificar el backend.**
