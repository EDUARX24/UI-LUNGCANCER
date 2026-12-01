# UI-09 — Cierre Integral de Refinamiento de Interfaces (`ADMIN`, `RADIOLOGIST`, `PATIENT`)

- **Fecha de cierre:** 2026-12-01
- **Fases completadas:** `UI-09.1` a `UI-09.7` (`COMPLETED`)
- **Stack verificado:** React + Vite + TypeScript + Tailwind CSS + shadcn/ui (tema **Dark-Field Obsidian** `#09090b`, `#0c0c0f`, `#121215`, `#18181b`, `#27272a`, primario `#a78bfa`)
- **Restricciones respetadas:** Sin cambios en FastAPI, Neon ni Render; sin modificar Axios ni flujos AUTH; sin simular estudios DICOM, nodos PACS ni inferencia IA.

---

## 1. Resumen Ejecutivo por Fase (`UI-09.1` – `UI-09.7`)

1. **`UI-09.1` (Auditoría):** Inventario completo de rutas/componentes, contraste con contratos OpenAPI de Render y Google Stitch MCP (`projects/10649889997717986912`) en [`UI-09.1-AUDITORIA-REFINAMIENTO-UI.md`](UI-09.1-AUDITORIA-REFINAMIENTO-UI.md).
2. **`UI-09.2` (Base Visual Dark-Field Obsidian, Accesibilidad y Errores):** Unificación de tokens Obsidian en estilos y componentes compartidos (`Button`, `Input`, `Card`, `Badge`, `Alert`, `AlertDialog`), hook `useDialogAccessibility`, `NotFoundPage` (`*`) y `ForbiddenPage` con retorno seguro (`resolveSafeHomeDestination`).
3. **`UI-09.3` (Shell y Navegación por Rol):** Limpieza de enlaces muertos (`/studies`, `/segmentation`, `/pacs`), buscador sin función, notificaciones/hospital decorativos y telemetría hardware ficticia en `ClinicalLayout`; estado real `/health` y `/ready`; separación por rol mediante `resolvePrimaryRole` (`ADMIN > RADIOLOGIST > PATIENT > USER`).
4. **`UI-09.4` (Dashboard Administrativo Real):** Sustitución completa de KPIs simulados, gráfico estático y tabla ficticia en `AdminDashboardPage` por totales reales de servidor (`GET /users`, `GET /patients`, `GET /roles`, `GET /permissions`, `GET /audit/events`, `GET /health`, `GET /ready`) respetando `hasAdminPermission`.
5. **`UI-09.5` (Estación Radiológica `/radiologist`):** Portal dedicado para `RADIOLOGIST` con bienvenida personalizada, resumen de cuenta desde `/auth/me`, salud independiente `/health` y `/ready` con reintento, acceso directo a `/session` y módulos futuros declarados honestamente sin datos simulados.
6. **`UI-09.6` (Portal `PATIENT` y `SessionPage`):** Adaptación de `SessionPage` con `resolvePrimaryRole` ("Mi Perfil y Seguridad" libre de jerga `JWT`/`CSRF`/`HMAC`/`Vite Proxy`/`PostgreSQL` para pacientes), confirmaciones `AlertDialog` en revocación de sesión y cierre global, manejo comprensible de errores `401`/`403`/`ERR_NETWORK`, restricción exclusiva de `/my-studies` a `PATIENT` y actualización en `RadiologistWelcomePage` («Segmentación de nódulos pulmonares mediante IA»).
7. **`UI-09.7` (Refinamiento Administrativo y Cierre Integral):**
   - **Confirmaciones `AlertDialog`:** `UsersDirectoryPage` (suspender cuenta) y `UserDetailPage` (suspender cuenta, deshabilitar cuenta y revocar rol), mostrando acción, consecuencias y usuario afectado sin PII innecesaria, deshabilitando controles durante mutaciones activas.
   - **ARIA, teclado y foco:** `role="tablist"` / `role="tab"` / `aria-selected` / `role="tabpanel"` con flechas/`Home`/`End` en `UserDetailPage`; menú de estado con `aria-haspopup="menu"`, `aria-expanded`, `role="menu"`, `role="menuitemradio"`, cierre por `Escape` (retorno de foco) y clic externo; anillos `focus-visible` unificados.
   - **Navegación cruzada y errores HTTP:** Enlaces desde `AuditEventsPage` (`Actor` y `Objetivo`) y `PatientEditPage` (cuenta vinculada) hacia `/admin/users/:userId`; manejo consistente de `401`/`403`/`404`/`409`/`422`/`500+`/`ERR_NETWORK` vía `formatAdminErrorMessage` con opción de reintento; nota informativa de solo lectura en `RolesPermissionsPage`.

---

## 2. Matriz Final Verificada por Rol

| Ruta | `ADMIN` | `RADIOLOGIST` | `PATIENT` | Origen de Datos / Estado |
| :--- | :--- | :--- | :--- | :--- |
| `/` (`RootRedirect`) | Redirige a `/admin` | Redirige a `/radiologist` | Redirige a `/my-record` | `resolvePrimaryRole` |
| `/admin` | Permitido | Bloqueado (`403`) | Bloqueado (`403`) | Real (`/users`, `/patients`, `/roles`, `/permissions`, `/audit/events`, `/health`, `/ready`) |
| `/admin/users`, `/admin/users/:userId` | Permitido | Bloqueado (`403`) | Bloqueado (`403`) | Real (`/users*`, `/roles`, `/audit/events`) + `AlertDialog` + ARIA |
| `/admin/roles` | Permitido | Bloqueado (`403`) | Bloqueado (`403`) | Real (`/roles`, `/permissions`, solo lectura) |
| `/admin/audit` | Permitido | Bloqueado (`403`) | Bloqueado (`403`) | Real (`/audit/events`) + enlaces a `/admin/users/:userId` |
| `/admin/patients*` | Permitido | Bloqueado (`403`) | Bloqueado (`403`) | Real (`/patients*`, `/users`) + `AlertDialog` + control `patients:read_sensitive` |
| `/radiologist` | Bloqueado salvo multirrol `RADIOLOGIST` | Permitido | Bloqueado (`403`) | Real (`/auth/me`, `/health`, `/ready`) + módulos IA/TC marcados no disponibles |
| `/my-record` | Bloqueado salvo multirrol `PATIENT` | Bloqueado salvo multirrol `PATIENT` | Permitido | Real (`GET /patients/me`, solo lectura) |
| `/my-studies` | Bloqueado salvo multirrol `PATIENT` | Bloqueado salvo multirrol `PATIENT` | Permitido | Módulo en preparación sin estudios ni descargas simuladas |
| `/session` | Permitido (vista técnica) | Permitido (vista técnica) | Permitido (Mi Perfil y Seguridad) | Real (`/auth/me`, `/auth/sessions`, `/auth/refresh`, `/auth/logout*`, `/health`, `/ready`) |
| `/forbidden`, `*` (`NotFoundPage`) | Permitido | Permitido | Permitido | Retorno seguro según rol/sesión sin redirecciones forzadas |

**Comportamiento multirrol:** `ADMIN > RADIOLOGIST > PATIENT > USER` determina únicamente la entrada inicial y el modo de presentación en `ClinicalLayout` y `SessionPage`, manteniendo intactos los bloqueos por ruta de `ProtectedRoute` sin conceder permisos adicionales.

---

## 3. Verificaciones Ejecutadas en `UI-09.7`

- **TypeScript (`npx.cmd tsc --noEmit`):** Exitoso (código `0`).
- **ESLint (`npm.cmd run lint`):** Exitoso (código `0`).
- **Vitest + React Testing Library + MSW (`npm.cmd test`):** **25 archivos aprobados (25/25), 152 pruebas aprobadas (152/152)**.
  - Línea base al cierre de `UI-09.6`: **144** pruebas aprobadas.
  - Diferencia en `UI-09.7`: **+8** pruebas nuevas (`+2` en `UsersDirectoryPage.test.tsx`, `+3` en `UserDetailPage.test.tsx`, `+1` en `AuditEventsPage.test.tsx`, `+1` en `RolesPermissionsPage.test.tsx`, `+1` en `PatientUserLink.test.tsx`), **0 pruebas eliminadas o sustituidas** respecto a la línea base de 144.
- **Build de producción (`npm.cmd run build`):** Exitoso (`tsc -b && vite build`).

---

## 4. Limitaciones Pendientes (Dependientes de Backend)

1. **Estudios Tomográficos (TC / DICOM / PACS) y Segmentación IA:** No existen endpoints publicados en FastAPI para listar/visualizar series DICOM, descargar informes clínicos ni ejecutar inferencia volumétrica pulmonar; los portales `RADIOLOGIST`, `ADMIN` y `PATIENT` muestran este estado de forma transparente sin simular métricas médicas.
2. **Permisos granulares en `/auth/me`:** Mientras `/auth/me` continúe devolviendo únicamente `roles` sin arreglo `permissions`, la verificación granular en cliente asume permisos administrativos estándar para `ADMIN` y delega la validación autoritativa al servidor.
3. **Relación directa rol → permisos y cierre selectivo de «otras sesiones»:** `/roles` y `/permissions` son catálogos independientes en solo lectura, y la gestión de sesiones dispone de revocación individual (`DELETE /auth/sessions/{id}`) y cierre global (`POST /auth/logout-all`).
