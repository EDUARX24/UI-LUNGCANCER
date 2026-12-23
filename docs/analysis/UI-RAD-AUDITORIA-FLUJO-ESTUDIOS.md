# PulmoScan AI — Auditoría funcional y diseño del flujo de estudios clínicos

**Fecha:** 21 de diciembre de 2026. **Estado:** auditoría completada, diseño propuesto pendiente de revisión. **Alcance:** frontend React/Vite/TypeScript/shadcn/ui y contraste de contratos FastAPI.

## 1. Resumen y evidencia

El frontend dispone de autenticación, administración de cuentas, pacientes, fotografías de perfil y Model Registry conectados mediante HTTP. El portal RADIOLOGIST permite iniciar sesión, consultar su perfil y la infraestructura, navegar por las secciones clínicas reservadas y consultar el modelo IA predeterminado. Todavía carece de integración con estudios, series, imágenes, inferencia y evaluaciones. PATIENT dispone de expediente propio, pero su listado de estudios sigue reservado.

Se inspeccionaron los 90 archivos de `src/`, la definición de rutas, las llamadas HTTP, hooks, tipos, esquemas, fixtures y pruebas existentes, y `PLAN-WORK/WORK-PLAN.MD`. Se obtuvo por GET el [OpenAPI público de Render](https://api-lungcancer-ai.onrender.com/openapi.json) y se contrastaron las 12 operaciones de estudios y series con el repositorio local `Desktop/BACKEND-LUNGCANCER-API`, en modo lectura. Referencias específicas: `src/lungseg_api/modules/studies/router.py`, `schemas/studies.py`, `services/studies.py`, `repository/studies.py`, migración `20261217_07_studies.py` y plan backend `PLAN-WORK/Plan-work.md`, apartado de verificación del 21/12/2026. También se consideraron los informes previos de `docs/analysis/` y el diseño backend `docs/analysis/FASE-IA-06.1-estudios-dicom.md`.

La verificación actual es estática y de contrato público. No se realizaron peticiones autenticadas a recursos clínicos, pruebas de escritura, inferencias, pruebas de navegador ni ejecución de la suite. Los resultados de pruebas citados por planes anteriores son evidencia histórica, no resultados de esta auditoría. Las operaciones que el frontend implementa contra la API se clasifican como funcionales aunque su disponibilidad concreta dependa de permisos, configuración y servidor.

La IA-06.2a está publicada: puede comenzar la integración de metadatos después de aprobar este diseño. IA-06.2b (ingesta DICOM), IA-06.3 (solicitudes de análisis), IA-06.4 (worker), IA-06.5 (resultados) e IA-06.6 (visualización y revisión) permanecen pendientes. El plan backend registra Exp05 `lungseg-unet` versión `0.5.0` como verificada, activada y predeterminada. Esa evidencia histórica no acredita ejecución clínica ni disponibilidad actual del worker.

## 2. Inventario de frontend

### 2.1 Arquitectura y dependencias

| Área de `src/` | Archivos y responsabilidad | Estado |
|---|---|---|
| `main.tsx`, `App.tsx`, `vite-env.d.ts` | Entrada, providers/router, outlet y tipos Vite | Funcional |
| `app/router/` | `index.tsx`, `RootRedirect.tsx`; rutas con lazy loading y destino por rol | Funcional |
| `app/layouts/` | `AuthLayout`, `ClinicalLayout`; shell, menú responsive, identidad, salud, logout | Funcional, navegación clínica parcial |
| `app/providers/QueryProvider.tsx` | TanStack Query, staleTime 5 min, retry 1, sin refetch automático al recuperar foco | Funcional |
| `lib/api/` | `client.ts` Axios, Bearer, cookies, CSRF, refresh coordinado ante 401; `errors.ts` normalización | Funcional |
| `lib/` | `utils.ts`, `formatters.ts`, `hooks/useDialogAccessibility.ts` | Funcional, reutilizable |
| `components/ui/` | alert, alert-dialog, badge, button, card, input, label | Funcional, primitives compartidas |
| `components/shared/` | `PaginationBar`, `RouteSuspenseFallback` | Funcional |
| `styles/globals.css` | Dark-Field Obsidian, estilos globales | Funcional |
| `features/auth/` | 7 páginas, `ProtectedRoute`, `PublicOnlyRoute`, `AuthContext`, `useAuthQueries`, servicio, tipos `UserProfile`, tokens y sesiones, esquemas y `roleNavigation` | API real y rutas locales de error |
| `features/admin/` | 5 páginas, `InviteClinicianDialog`, `UserStatusBadge`, `AuditStreamCard`, `InfrastructureStatusCard`, `useAdmin`, `admin.service`, tipos paginados, catálogo y auditoría, esquemas | API real |
| `features/patient/` | 5 páginas, `PatientForm`, `PatientUserLinkDialog`, `PatientStatusBadge`, `usePatients`, `patients.service`, tipos de expediente, enlace, estados y validación | API real salvo estudios propios |
| `features/profile/` | `ProfileAvatar`, `EntityProfileAvatar`, `ProfilePhotoManager`, `useProfilePhoto`, `profilePhoto.service`, tipos de URL y expiración, utilidades de imagen | API real |
| `features/ai-models/` | 3 páginas, `AIModelsAccess`, `AIRegistryUI`, `DefaultModelCard`, `DefaultModelSelection`, diálogos de creación, `useAIModels`, `aiModels.service`, tipos, Zod clásico/windowed y utilidades de elegibilidad | API real para registro/configuración |
| `features/radiology/` | `RadiologyLayout`, `RadiologistWelcomePage`, `RadiologySectionShellPage`, `radiologyNavigation`, `radiologyPortalMock` | Parcial + MOCK estructural |
| Estudios, series, ingesta, visor, análisis, evaluación | Sin servicio ni hook de dominio, tipos clínicos específicos ni motor DICOM en `package.json` | No implementados como funcionalidades |

Los servicios existentes son cinco (`auth`, `admin`, `patients`, `profilePhoto`, `aiModels`), con hooks TanStack Query y validación Zod/React Hook Form donde corresponde. Las respuestas tienen envoltorios distintos (paciente directo, registro IA y estudios con `data`, colecciones paginadas); cada servicio debe preservar su contrato. El cliente utiliza `sessionStorage` para access/CSRF, además de memoria, y `withCredentials` para cookies. AuthContext limpia la caché Query al cerrar sesión. La subida de checkpoints usa XHR PUT a URL prefirmada con progreso, separada del cliente autenticado. La fotografía propia usa multipart por FastAPI y URL temporal de lectura.

### 2.2 Rutas y endpoints actuales

Leyenda: **Real** = cliente conectado a API; **Parcial** = API real con flujo incompleto; **MOCK** = estructura local explícita sin datos clínicos; **Reserva** = funcionalidad anunciada y aún indisponible; **Local** = navegación/error funcional sin API propia. Todas las rutas HTTP siguientes son relativas a `/api/v1`. Las rutas protegidas comparten autenticación (`GET /auth/me`), y `ClinicalLayout` consulta `GET /health`, `GET /ready`, `GET /users/me/profile-photo` cuando procede. La tabla recoge además las operaciones específicas de cada pantalla, incluidas las condicionadas a permisos e interacción.

| Ruta frontend | Componente / guardia | Estado | Endpoints y acción |
|---|---|---|---|
| `/` | `RootRedirect`, destino según sesión y rol | Local | Contexto de sesión; redirige |
| `/login` | `LoginPage`, PublicOnlyRoute | Real | POST `/auth/login`, GET `/auth/me` |
| `/forgot-password` | `ForgotPasswordPage`, PublicOnlyRoute | Real | POST `/auth/forgot-password` |
| `/reset-password` | `ResetPasswordPage`, acceso público token | Real | POST `/auth/reset-password` |
| `/activate` | `ActivateAccountPage`, acceso público token | Real | POST `/auth/activate-account` |
| `/forbidden`, `*` | `ForbiddenPage`, `NotFoundPage` | Local | Sin petición específica; retorno autorizado |
| `/session` | `SessionPage`, cualquier autenticado | Real | GET `/auth/me`, `/auth/sessions`, `/health`, `/ready` (condicional), GET/PUT/DELETE `/users/me/profile-photo`; POST `/auth/refresh`, `/auth/logout`, `/auth/logout-all`; DELETE `/auth/sessions/{id}` |
| `/admin` | `AdminDashboardPage`, ADMIN | Real | GET `/users`, `/patients`, `/roles`, `/permissions`, `/audit/events`, `/health`, `/ready`; métricas por filtros y auditoría |
| `/admin/users` | `UsersDirectoryPage`, ADMIN | Real | GET `/users`, `/roles`, `/ready`, `/users/{id}/profile-photo`; PATCH `/users/{id}/status`; POST `/auth/invitations`, PUT `/users/{id}/roles` al invitar con rol |
| `/admin/users/:userId` | `UserDetailPage`, ADMIN | Real | GET `/users/{id}`, `/roles`, `/audit/events`, `/users/{id}/profile-photo`; PATCH `/users/{id}`, `/users/{id}/status`; PUT `/users/{id}/roles`; DELETE `/users/{id}/roles/{role_code}` |
| `/admin/roles` | `RolesPermissionsPage`, ADMIN | Real | GET `/roles`, `/permissions`; catálogos de lectura |
| `/admin/audit` | `AuditEventsPage`, ADMIN | Real | GET `/audit/events` paginado, filtros de tipo/actor/objetivo/tiempo |
| `/admin/patients` | `PatientsDirectoryPage`, ADMIN | Real | GET `/patients`, `/patients/{id}/profile-photo`; filtros, paginación, acceso a alta/edición |
| `/admin/patients/new` | `PatientCreatePage`, ADMIN | Real | POST `/patients` |
| `/admin/patients/:patientId` | `PatientEditPage`, ADMIN | Real | GET/PATCH `/patients/{id}`, PATCH `/patients/{id}/status`, PUT/DELETE `/patients/{id}/user`, GET `/users`, `/users/{id}`, fotos de paciente/usuario; identidad sensible condicionada |
| `/admin/ai-models` | `AIModelsDirectoryPage`, AIModelsAccess(allowDefaultRead) | Real | GET `/ai-models`, `/ai-models/{id}/versions`, `/ai-models/default`; POST `/ai-models`; PUT `/ai-models/default` |
| `/admin/ai-models/:modelId` | `AIModelDetailPage`, AIModelsAccess | Real | GET `/ai-models/{id}`, `/ai-models/{id}/versions`, `/ai-models/capabilities`; POST `/ai-models/{id}/checkpoints/upload-url`, PUT URL prefirmada, POST `/ai-models/{id}/versions` |
| `/admin/ai-models/:modelId/versions/:versionId` | `AIModelVersionDetailPage`, AIModelsAccess | Real | GET `/ai-models/{id}/versions/{vid}`, `/ai-models/{id}`, `/ai-models/default`; POST `.../versions/{vid}/verify`; PATCH `.../versions/{vid}/status` |
| `/radiologist` | `RadiologistWelcomePage`, RADIOLOGIST | Parcial | GET `/health`, `/ready`, `/users/me/profile-photo`; bienvenida y navegación, sin bandeja real |
| `/radiologist/studies` | `RadiologySectionShellPage`, RADIOLOGIST | MOCK | Ninguno específico |
| `/radiologist/evaluations` | mismo shell, RADIOLOGIST | MOCK | Ninguno específico |
| `/radiologist/history` | mismo shell, RADIOLOGIST | MOCK | Ninguno específico |
| `/radiologist/dicom-viewer` | mismo shell, RADIOLOGIST | Reserva/MOCK | Ninguno específico |
| `/radiologist/ai-validation` | mismo shell + `DefaultModelCard readOnly`, RADIOLOGIST | Parcial | GET `/ai-models/default?task_type=lung_nodule_segmentation`, con `ai_models:read_default` |
| `/my-record` | `MyPatientRecordPage`, PATIENT | Real | GET `/patients/me`, `/users/me/profile-photo`; expediente propio de lectura |
| `/my-studies` | `PatientStudiesPage`, PATIENT | Reserva | Ninguno específico; aviso y enlaces |
| `/admin/studies`, detalle de estudio/serie, `/my-studies/:studyId` | Sin definición actual | No implementado | Ninguno |

`authService` también ofrece GET `/auth/csrf` y PUT `/auth/users/{id}/roles`; la asignación de rol usada por la administración pasa por `adminService` y `/users/{id}/roles`. La renovación automática utiliza POST `/auth/refresh` a través del interceptor. Las fotos de terceros se resuelven por `EntityProfileAvatar`; la API controla su acceso. No hay endpoints `/studies` consumidos desde `src/`.

### 2.3 RBAC y duplicaciones

`ProtectedRoute` comprueba autenticación y alguno de los roles admitidos; redirige a login o forbidden. El árbol `/radiologist` protege todos sus hijos y `RadiologyLayout`/shell incluyen defensa adicional. Mi perfil usa `/session`, compartida. Un usuario multirrol entra por prioridad ADMIN > RADIOLOGIST > PATIENT > USER y mantiene las rutas de sus roles. `AIModelsAccess` exige ADMIN, `canAccessAIModelRegistry` exige conjuntamente `ai_models:read` y `ai_models:manage` cuando vienen explícitos, y el directorio admite alternativamente `ai_models:read_default`. RADIOLOGIST puede leer el predeterminado desde su propio portal. Los helpers de ADMIN y Model Registry aceptan rol si el perfil omite permisos; la lectura sensible de paciente requiere permiso verificado. Los guards de cliente no acreditan pertenencia al recurso ni sustituyen las dependencias de autorización FastAPI.

| Hallazgo | Implicación / tratamiento futuro |
|---|---|
| `authService.assignUserRole` y `adminService.assignUserRole` | Operaciones equivalentes con rutas distintas; identificar consumidores y conservar la canónica confirmada antes de retirar código. |
| Health/readiness en ClinicalLayout, AdminDashboard, InfrastructureStatusCard, RadiologistWelcome y SessionPage | Hooks compartidos pueden deduplicar consultas por query key; presentaciones y refetch repetidos. Reutilizar un resumen común cuando se refine. |
| Perfil propio en layout, welcome, SessionPage, MyPatientRecord | Reutilizan hooks/avatar; evitar otra capa de perfil en radiología. |
| `hasAdminPermission`, helpers de paciente y `hasAIModelPermission` | Semánticas distintas ante permisos ausentes; definir política única explícita para estudios y probar rol + permiso + ámbito. |
| Listados ADMIN y registro IA repiten filtros, estados, paginación y formularios | Reutilizar `PaginationBar`, primitives, normalización y form patterns sin duplicar servicios por portal. |
| `RadiologySectionShellPage` parametrizado por fixtures | Reutilización correcta para arquitectura reservada; reemplazar secciones por páginas reales a medida que se integren. |
| Conteo de versiones por cada familia visible y KPIs por varias consultas `size=1` | Riesgo N+1/carga. En estudios evitar solicitar series de cada fila para calcular estados no disponibles en respuesta agregada. |

### 2.4 Contraste con plan frontend

AUTH-01 a 06, ADMIN, UI-07, UI-09/UI-10 y UI-11 reflejan implementaciones presentes. UI-RAD-01 está completada como arquitectura visual; UI-RAD-02 a 05 siguen pendientes. UI-IA-01 a 04 y manifiesto v2 están implementados; el registro real no equivale al pipeline de análisis. El plan UI-RAD-02 y los textos de welcome, shell Estudios e Historial y PATIENT aún hablan de endpoints inexistentes, mientras el contrato de estudios/series ya existe. La UI-IA-04 añadió correctamente lectura del predeterminado a la reserva IA, aunque mantiene el banner general MOCK. Las menciones históricas del catálogo vacío/Exp05 pendiente quedan superadas por la verificación del backend mencionada en §1. El control final del plan contiene una restricción histórica de etapa AUTH que debe quedar contextualizada frente a entregas posteriores. La documentación del plan se actualiza para registrar esta auditoría, la secuencia y el hito de aprobación.

## 3. Auditoría específicamente RADIOLOGIST

| Sección | Componentes actuales y conexión | Acciones reales | Limitaciones y dependencias |
|---|---|---|---|
| Dashboard | `RadiologistWelcomePage`, `RadiologyLayout`, `ClinicalLayout`, `ProfileAvatar`; salud, readiness y foto propia | Ver identidad/roles, servicios y reintentar, navegar a secciones y otros portales si tiene rol | Sin lista asignada, recuentos de estudios ni tareas pendientes. Texto de estudios desactualizado. Usar GET `/studies` para bandeja; métricas de lectura necesitan contrato posterior. `/ready` solo verifica BD. |
| Estudios | `RadiologySectionShellPage(sectionId=studies)`, fixture `studies` | Volver a dashboard, perfil, reserva de visor | Filtros y tabla son descripciones estáticas. Sin IDs/contexto, servicio, listado, detalle, edición o series. IA-06.2a permite implementar ya. |
| Evaluaciones | Shell `evaluations`, slots de borrador/hallazgos/IA | Navegación a reserva IA y perfil | Sin formulario persistente, hallazgos, firma ni borrador. Depende de API clínica y acceso a imágenes; flujo manual debe poder funcionar sin worker. |
| Historial | Shell `history`, slots de cronología y auditoría | Navegación | Sin consultas; se puede listar estudios archivados asignados con `/studies?status=archived`, pero informes y revisiones requieren contratos posteriores. |
| Mi perfil | `SessionPage`, `ProfilePhotoManager`, `useAuthQueries`, `useProfilePhoto` | Consultar identidad, foto, renovar sesión, revocar sesiones y cerrar todas, cambiar/eliminar foto | No existe edición del perfil profesional o credenciales médicas. No requiere DICOM. |
| Visor DICOM | Shell `dicom-viewer`, slots de viewport y selector de series | Retornar a Estudios | No hay renderizador, imágenes, mediciones, navegación de cortes ni `studyId`. Requiere IA-06.2b y acceso seguro a instancias/decodificación. |
| Validación IA | Shell `ai-validation`, `DefaultModelCard readOnly`; GET `/ai-models/default` | Ver familia, versión, umbral y revisión predeterminados, refrescar | Sin selección contextual, análisis, máscaras o aceptación. Requiere IA-06.3/4/5/6 y serie verificada. Predeterminado puede cambiar y no representa versión usada en un caso previo. |

Los cinco shells comparten `radiologyPortalMock.ts`. Los fixtures describen espacios futuros y están etiquetados como MOCK. No contienen nombres, identificadores clínicos, máscaras ni resultados simulados. Las fixtures MSW del directorio `tests/` sirven exclusivamente para pruebas. No hay módulo de datos clínicos ficticios en el runtime inspeccionado.

## 4. Contrato disponible para la próxima integración

Las 12 operaciones de IA-06.2a verificadas mediante OpenAPI llevan HTTPBearer. `study_id` y `series_id` son UUID. Respuestas singulares `{data, message}` y colecciones `{data, total, page, size}`. `page >= 1`, `size` de 1 a 100, predeterminados 1/20. Las rutas se expresan relativas a `/api/v1`.

| Método y ruta | Payload / filtros | Rol y permiso |
|---|---|---|
| POST `/studies` | `patient_id`, `title` 1–120; opcionales `study_date` ISO fecha, `assigned_radiologist_id`; 201 | ADMIN, `studies:create` |
| GET `/studies` | page, size, status; patient_id y assigned_radiologist_id exclusivos ADMIN | ADMIN o RADIOLOGIST, `studies:read` |
| GET `/studies/{study_id}` | `StudyView` | ambos, read |
| PATCH `/studies/{study_id}` | title no nulo, study_date nullable, solo campos enviados | ambos, update |
| PUT `/studies/{study_id}/radiologist` | `assigned_radiologist_id` UUID o null obligatorio | ADMIN, update |
| PATCH `/studies/{study_id}/status` | `active`/`archived`, reason opcional al archivar (1–500) | ADMIN, update |
| POST `/studies/{study_id}/series` | `modality: CT` (default), label opcional de 1–120; 201 | ambos, update |
| GET `/studies/{study_id}/series` | page, size | ambos, read |
| GET `/studies/{study_id}/series/{series_id}` | `SeriesView` | ambos, read |
| PATCH `/studies/{study_id}/series/{series_id}` | label nullable | ambos, update |
| GET `/studies/me` | page, size, `PatientStudyView` | PATIENT, read propio |
| GET `/studies/me/{study_id}` | `PatientStudyView` | PATIENT, read propio |

`StudyListView` incluye id, paciente (id, código, nombres/apellidos), asignación y referencia reducida de radiólogo, título, fecha, estado, archived_at, created_at, updated_at. `StudyView` añade `study_instance_uid`, motivo de archivo y actores de creación/actualización. Las series exponen id, study_id, CT, label, número, ingestion_status, instance_count, rows/columns, verified_at y fechas; su detalle añade series_instance_uid, geometry, created_by/updated_by. Los UID y geometría son propiedad de la ingesta futura, no campos de alta manual. `PatientStudyView` solo id, título, fecha y availability_status=available.

Reglas del servicio y repositorio:

- ADMIN puede crear exclusivamente para paciente activo y asignar radiólogo activo con rol RADIOLOGIST, incluido null para quitar asignación. RADIOLOGIST tiene en la migración `studies:create`, `read`, `update`, pero el router exige ADMIN para crear estudios y asignar. El permiso aislado no habilita esa acción.
- RADIOLOGIST puro solo ve estudios asignados a su usuario con paciente no archivado. No debe enviar filtros administrativos (403). Un multirrol ADMIN obtiene ámbito administrativo en endpoints clínicos; PATIENT usa siempre `/me`. El 404 por recurso inaccesible o serie ajena evita enumeración.
- Estudios archivados o de paciente archivado impiden modificación de metadatos/series (409). Fecha bloqueada una vez vinculado StudyInstanceUID. Etiqueta de serie solo editable en registered/failed. La asignación puede cambiar incluso en archivados y revoca acceso al anterior radiólogo. Reactivar requiere paciente activo.
- PATIENT solo ve estudios propios activos, paciente no archivado, StudyInstanceUID presente y al menos una serie verified. La UI puede agregar ya la proyección, aunque en ausencia de ingesta habrá lista vacía. La disponibilidad de metadatos no significa informe publicado.
- El backend registra eventos `STUDY_CREATED`, `STUDY_UPDATED`, `STUDY_RADIOLOGIST_ASSIGNED`, `STUDY_STATUS_CHANGED`, `STUDY_SERIES_CREATED`, `STUDY_SERIES_UPDATED`, `STUDY_VIEWED`, `STUDY_COLLECTION_VIEWED`, `STUDY_ACCESS_DENIED`. Las lecturas autenticadas también generan auditoría; no se ejercitaron durante esta revisión.
- El listado admite filtros concretos, carece de búsqueda general, rango de fechas, prioridad y agregados de ingesta/evaluación. Orden servidor por creación descendente e ID. No prometer filtros globales sobre páginas parciales. No existen DELETE de estudios o series ni endpoints de archivos/analyses/evaluations publicados en este módulo.

## 5. Matriz de permisos

✓ confirmado en contrato actual; P = propuesta, necesita contrato y habilitación; — = sin acceso para rol puro. Las celdas de alcance administrativo no autorizan por sí solas acceso a píxeles o datos sensibles. AUTH, roles y permisos efectivos siguen siendo autoridad del servidor.

| Acción | ADMIN | RADIOLOGIST | PATIENT |
|---|---|---|---|
| Usuarios, invitaciones, roles, auditoría global | ✓ con permisos admin | — | — |
| Registrar/editar/vincular paciente | ✓ | — | — |
| Consultar expediente | ✓ con `patients:read`; sensible con `patients:read_sensitive` | Referencia reducida del estudio asignado ✓ | ✓ propio `/patients/me` |
| Crear estudio | ✓ create | — | — |
| Listar/detalle de estudios | ✓ read global | ✓ read asignados | ✓ read proyección propia disponible |
| Editar título/fecha | ✓ update | ✓ update asignado editable | — |
| Asignar/reasignar o desasignar | ✓ update | — | — |
| Archivar/reactivar | ✓ update | — | — |
| Leer series CT | ✓ read | ✓ read asignadas | — |
| Crear/editar series CT | ✓ update | ✓ update asignadas y editables | — |
| Subir DICOM/conciliar discrepancias | P operador autorizado | P asignado y autorizado | — |
| Ver imágenes | P si política clínica lo autoriza | P asignado y serie verificada | — |
| Registro, versiones, activación, predeterminado | ✓ `ai_models:manage` y acceso UI | — | — |
| Consultar predeterminado | ✓ `ai_models:read_default` | ✓ mismo permiso | — |
| Elegir versión compatible y solicitar análisis | — gestión clínica reservada | P asignado | — |
| Ver resultados experimentales, aceptar/corregir/rechazar | — salvo rol clínico autorizado | P asignado | — |
| Evaluar, observar, firmar, emitir adenda | — salvo rol clínico autorizado | P asignado | — |
| Historial | ✓ archivos/metadata; P informes según permiso | ✓ archivados asignados; P evaluaciones | ✓ proyección disponible; P informes liberados |
| Perfil propio / seguridad / fotografía | ✓ | ✓ | ✓ |

Para permisos de carga, visor, inferencia y evaluación deben definirse códigos y ámbito en backend. Los nombres de permisos futuros se decidirán con IA-06.2b/3/6. ADMIN que también sea RADIOLOGIST requiere decisiones explícitas sobre contexto clínico y alcance para actos de evaluación.

## 6. Flujo integral del caso

### 6.1 Secuencia operativa

1. ADMIN busca paciente activo con `/patients`, elige registro existente o usa el alta actual. Identificación duplicada o expediente inactivo se resuelve en módulo de pacientes. El radiólogo recibe referencia del paciente en su estudio asignado y solicita alta/asignación al administrador cuando corresponda.
2. ADMIN registra título, fecha opcional y paciente; revisa estudios existentes filtrados por paciente antes de POST `/studies`. Si conoce el radiólogo puede asignarlo en la misma creación. Tras 201, navega inmediatamente al detalle canónico con el `id` asignado por backend. Mostrar "Estudio registrado, imágenes pendientes".
3. ADMIN asigna/reasigna con PUT `/studies/{id}/radiologist`; selector de usuarios activos RADIOLOGIST mediante `/users`. Sin asignación queda en bandeja administrativa. El radiólogo lo ve automáticamente al consultar su colección. Reasignar exige revalidar permisos, pérdidas de acceso y trabajos en curso.
4. ADMIN o RADIOLOGIST asignado crea series CT dentro del mismo estudio. Puede editar etiqueta si registered/failed. La serie comienza en registered, sin instancias. El detalle muestra identificador y estado individuales. La etiqueta es descriptiva y puede repetirse.
5. IA-06.2b: operador elige serie existente, agrega archivos DICOM, inspecciona lote, confirma conciliación con paciente/estudio, inicia transferencia privada y finaliza validación. Conservar IDs en reanudación. Si hay incompatibilidad, fallo de integridad, instancias faltantes o identidad ajena, bloquear verificación y permitir corregir el lote. Solo una validación servidor confirma verified.
6. RADIOLOGIST abre serie verificada. Mostrar modelo predeterminado como candidato mediante proyección actual. La selección de otra versión requiere API clínica de modelos elegibles por serie, con tarea, familia activa, versión available, runtime/checkpoint verificados y compatibilidad de modalidad, geometría, pipeline y dimensiones. Si no hay modelo compatible, ofrecer lectura manual. Confirmar versión exacta y umbral autorizado antes de solicitar análisis. No permitir cambios globales del registry en la estación clínica.
7. IA-06.3/4: crear solicitud asociada a study_id y series_id, con snapshot inmutable y análisis_id. Seguimiento por estado de servidor, cancelación si se admite, error y reintento explícitos. Un nuevo análisis intencional tiene su propio id y conserva el anterior. El worker debe verificar manifiesto, artefactos y conjunto de instancias antes de ejecutar. Si el worker falla, la revisión manual sigue habilitada.
8. IA-06.2b/5/6: abrir visor con serie y cortes verificados. Mostrar máscaras solo cuando correspondan a esa serie, geometría y versión exacta de análisis. Puede alternar imagen original/superposición, opacidad y resultados por análisis. Si falla alineación, ocultar superposición y conservar imagen original para lectura manual.
9. RADIOLOGIST registra hallazgos estructurados, localización, observaciones y conclusión, revisión de propuestas IA (acepta/corrige/rechaza), motivo cuando proceda y origen manual o asistido. Guardar borrador y confirmar finalización con identidad, fecha y versión. Validar que la serie/evidencia revisada siga siendo la misma. La evaluación se puede concluir sin IA, con imágenes verificadas y contrato clínico disponible.
10. La evaluación final queda inmutable y aparece en historial clínico. Correcciones posteriores mediante adenda/versionado, conservando firma y evidencia originales. ADMIN archiva estudio de acuerdo con política y motivo. `archived` corresponde a ciclo de vida administrativo; finalizar evaluación y liberar informe al paciente son actos separados. Mantener auditoría, conservación y protección de resultados.

```mermaid
flowchart TD
 A[ADMIN: paciente activo] --> B[Registrar estudio UUID]
 B --> C[Asignar radiólogo]
 C --> D[ADMIN o RADIOLOGIST: registrar serie CT]
 D --> E[Cargar y validar DICOM]
 E -->|Fallo| D2[Corregir lote en misma serie]
 D2 --> E
 E -->|Serie verificada| F[Visor y revisión manual]
 F --> G{IA elegible y disponible}
 G -->|Sí| H[Confirmar versión y solicitar análisis]
 H --> I[Worker y resultado]
 I -->|Máscara alineada| J[Revisión de propuesta IA]
 I -->|Fallo| K[Evaluación manual]
 G -->|No| K
 J --> L[Evaluación radiológica]
 K --> L
 L --> M[Finalización e historial]
 M --> N[ADMIN: archivar cuando proceda]
```

### 6.2 Identidad, reintentos y concurrencia

`study.id` es identidad canónica desde el alta administrativa hasta el archivo. Las relaciones previstas son paciente 1:N estudios, estudio 1:N series, serie 1:N instancias y análisis, estudio 1:N revisiones/evaluaciones según contrato. `StudyInstanceUID`, `SeriesInstanceUID` y `SOPInstanceUID` son identificadores DICOM que se concilian en servidor, sin sustituir UUID internos. Mantener el mismo estudio y serie ante reintentos de carga o inferencia. Nunca usar nombre, fecha o etiqueta como clave única.

El POST actual de estudio/serie no expone clave de idempotencia ni external request ID y puede crear duplicados en una respuesta perdida. La UI debe bloquear doble envío, usar un solo submit/mutación, no reintentar automáticamente POST ambiguos, recargar colección y permitir recuperar el registro confirmado. No crear nuevamente al avanzar o recargar un paso. Para garantía integral frente a timeout, concurrencia y reanudación entre dispositivos hace falta acordar una clave de idempotencia persistente por intención de creación con backend (misma clave y payload -> mismo UUID; conflicto si payload cambia), incluyendo series/analyses/upload. Sin esta ampliación solo hay mitigación; no se puede garantizar deduplicación con los contratos actuales.

La ingesta deberá conciliar UID e instancia/hash, detectar duplicado idéntico y rechazar contenido divergente o asociación cruzada. Una serie verified preserva el snapshot de bytes/geometría; reemplazo clínicamente relevante requiere una política de nueva revisión/serie y nuevas evidencias. Cache keys por usuario/ámbito y study_id/series_id/analysis_id, invalidar tras mutación, reasignación, cambio de sesión y pérdida 403/404; validar cada nueva apertura. Evitar mantener acceso por URL histórica o cache local. Edición y firma de evaluación deben usar revisión esperada para evitar sobrescritura concurrente. El contrato actual de metadatos no incluye revisión optimista; manejar 409 y recargar.

### 6.3 Estados independientes

| Dimensión | Estados y comportamiento | Existencia |
|---|---|---|
| Estudio | `active`, `archived`; admin archiva/reactiva; indicador adicional de asignado/sin asignar derivado de ID | Real |
| Serie/ingesta | `registered`, `uploading`, `verified`, `failed`; el backend determina transición, progreso local de bytes es auxiliar | Enum real, operaciones de carga pendientes |
| Análisis | sin solicitud (ausencia), propuesta `queued`, `running`, `succeeded`, `failed`, `cancelled` si contrato lo contempla; progreso real o indeterminado | Propuesto, confirmar IA-06.3/4 |
| Revisión IA | sin revisar, aceptada, corregida, rechazada, no aplicable (manual); por análisis/hallazgo según contrato | Propuesto |
| Evaluación | sin evaluación (ausencia), borrador, finalizada, adenda; autoría, fecha y revisión | Propuesto, IA-06.6 |
| Visibilidad paciente | `available` en proyección propia por condiciones servidor; futura publicación de informe explícita | Proyección real, informes pendientes |

No inferir finalización clínica de `active`, `verified` o `succeeded`. Las etiquetas de estudio/ingesta/análisis/evaluación se muestran por separado; con datos no disponibles se indica "Pendiente de integración". No deducir "sin hallazgos" de una máscara vacía o error de IA.

### 6.4 Trazabilidad y privacidad

Snapshot de análisis con `analysis_id`, study_id, series_id, model_id, model_version_id, código/versión, revisión de predeterminado al seleccionarlo cuando aplique, checksum del checkpoint y manifiesto, pipeline, parámetros efectivos (incluido threshold), versión del runtime, conjunto ordenado de instancias/hashes y geometría, creador, fechas, estados, errores y resultado. Si se cambia el default, el análisis en curso e histórico conserva el snapshot. La revisión referencia el análisis exacto y evidencia original; registrar modificaciones, aceptación o descarte. Una máscara experimental es una propuesta de apoyo a revisión, con etiqueta visible, sin convertirla en diagnóstico confirmado ni exponerla al paciente automáticamente.

Acceso por rol, permiso, pertenencia, estado del recurso y propósito; proyección mínima en listados. DICOM y máscaras privados, URLs prefirmadas breves o streaming autorizado, sin secretos/URLs en logs, historial, localStorage ni sessionStorage. Ante expiración, renovar previa autorización; abortar transferencias y descartar metadatos/píxeles de memoria al salir o perder acceso. La política de URLs emitidas antes de reasignación requiere decisión de backend. Evitar datos sensibles en nombres de objeto, notificaciones y auditoría; registrar IDs, acción, resultado, actor, fecha y request_id. No persistir archivos clínicos en almacenamiento del navegador. No compartir telemetría de contenido clínico. Las pruebas de acceso deben cubrir referencias directas (IDOR) y vínculo cruzado de series.

## 7. Propuesta de navegación y pantallas

Se conserva Dark-Field, shell responsive y prioridad multirrol. El detalle del estudio funciona como centro del caso; todos los accesos de trabajo llevan el mismo UUID y la serie seleccionada. Evitar duplicar listados independientes para cada fase.

| Portal | Navegación propuesta después de aprobar diseño |
|---|---|
| ADMIN | Dashboard, Usuarios, Roles, Pacientes, **Estudios** (`/admin/studies`, `/admin/studies/new`, `/admin/studies/:studyId`), Modelos IA, Auditoría, Perfil. En expediente, acción contextual de estudios filtrados por paciente. |
| RADIOLOGIST | Dashboard, Estudios (`/radiologist/studies`, `/radiologist/studies/:studyId`), Evaluaciones (bandeja de evaluaciones asignadas), Historial (archivados/evaluaciones finalizadas autorizadas), Mi perfil (`/session`). Visor y Validación IA contextuales desde detalle cuando sus dependencias existan. |
| PATIENT | Mi Expediente, Mis Estudios (`/my-studies`, futuro `/my-studies/:studyId`), Mi Perfil y Seguridad. Solo proyección autorizada y reportes liberados en fase posterior. |

Para compatibilidad, las rutas actuales `/radiologist/dicom-viewer` y `/radiologist/ai-validation` pueden convertirse en entrada informativa/selección de estudio. Las futuras rutas de trabajo serán `/radiologist/studies/:studyId/series/:seriesId/viewer`, `/radiologist/studies/:studyId/series/:seriesId/analyses/:analysisId`, `/radiologist/studies/:studyId/evaluation`. El resultado se consulta por análisis concreto; volver al detalle conserva contexto. Las rutas propuestas todavía no existen.

| Pantalla | Contenido, acciones y estados | Reutilizar / desarrollar |
|---|---|---|
| Listado de estudios | Título, código y nombre de paciente (mínimo permitido), fecha, asignación, active/archived, acción abrir. ADMIN filtros paciente/radiólogo/estado y Nuevo caso; R solo estado, asignados por servidor. Paginación real, cargando, vacío, error, 403. Ingesta/evaluación agregadas solo con contrato posterior; sin N+1. | Reutilizar PaginationBar, Card, Button, Badge, Input y patrones PatientsDirectory. Nuevo StudyList y filtros por ámbito. |
| Detalle | Encabezado con identidad, título, paciente reducido, radiólogo, estado y fecha; secciones Resumen, Series, Análisis, Evaluación, Actividad. ADMIN asigna/archiva; ambos editan según estado. Series con label, CT, recuento, verificación y acciones. Error, 404, 409 o acceso revocado con retorno seguro. | Nuevos StudyDetail, StudySummary, StudyStatusBadge, SeriesList/Form; primitives y AlertDialog. |
| Creación de caso | Pasos paciente existente/alta ADMIN -> metadatos -> asignación opcional -> confirmación y POST único -> detalle del UUID. La creación de series ocurre en detalle. Al volver de alta paciente conservar referencia mediante estado de navegación controlado. Ante timeout recuperar registro antes de repetir. | PatientForm y directorios existentes, selector usuarios activos inspirado en PatientUserLinkDialog; nuevo StudyCreateForm y RadiologistSelector. |
| Carga DICOM | Serie seleccionada, archivos, lote, cantidad/tamaño, progreso transferido y verificado separado, duplicados, errores de identidad/geométricos, reintento de fallidos, cancelar/reanudar según contrato. Confirmación de validación final. Sin selección/carga hasta IA-06.2b. | Patrones de progreso XHR de checkpoints y fotografía, sin reutilizar endpoint ni claves de R2; nuevo DicomUploadPanel/gestor de lote y validaciones. |
| Visor | Área principal para cortes axiales, selector de series autorizadas, cine/navegación, ventana pulmonar/mediastínica, zoom, pan, escala y orientación. MPR/mediciones tras validar geometría y calibración; mostrar estado de descarga/decodificación. Imagen original siempre disponible para revisión. Escritorio de diagnóstico, móvil para navegación/metadatos según validación. | Nuevo motor DICOM (selección y prueba técnica de Cornerstone3D u opción equivalente); layout y skeleton compartidos. |
| Panel IA | Modelo candidato y compatibilidad, versión/revisión, solicitud confirmada, estados y errores reales, historial de análisis, superposición con opacidad, datos experimentales y procedencia; reintento crea o recupera según intención. Sin habilitar ejecución ante modelo incompatible o serie no verificada. | Reutilizar DefaultModelCard solo lectura, componentes de registry y manejo 409; nuevos ModelCompatibilitySelector, AnalysisStatusPanel, MaskOverlay. |
| Evaluación | Datos de caso/serie, modo manual o asistido, hallazgos, lateralidad/localización, notas, conclusión, referencias a evidencia, decisiones por propuesta IA, borrador, confirmación de finalización, revisión/adenda. Conservar borrador si falla guardado; nueva autorización antes de firmar. | React Hook Form, Zod, AlertDialog y manejo de errores; nuevo EvaluationEditor y esquema clínico acordado. |
| Historial/auditoría | RADIOLOGIST lista archivados asignados inicialmente; evolución a timeline de evaluaciones, estudios y análisis con versión, actor y fecha, acceso a detalle autorizado. ADMIN conserva AuditEventsPage, futura consulta contextual por estudio sin datos sensibles. PATIENT ve únicamente informe liberado cuando contrato exista. | PaginationBar, AuditEventsPage como patrón; nuevos StudyHistory/Timeline y vista proyección paciente. |

### 7.1 Diseño del código futuro

Un único `features/studies` para servicios, tipos, esquemas, query keys, hooks y componentes de listado/detalle compartidos por ADMIN y RADIOLOGIST. Mantener proyección `PatientStudyView` separada en tipos/queries con ruta propia. Navegación, actions y layout por capacidades efectivas. Módulos DICOM, análisis y evaluación compondrán el detalle con sus respectivos contratos y dependencias; no duplicar apiClient o AuthContext. Reutilizar estilos, diálogos y paginación. Evitar trasladar los fixtures de estructura a registros clínicos. Carga diferida del motor de imágenes; liberar recursos WebGL y memoria al desmontar.

## 8. Plan incremental recomendado

Todas las fases son propuestas pendientes tras aprobación de diseño. Los contratos nuevos se coordinarán con el backend antes de conectarlos. No se requiere esperar IA-06.2b para listar o registrar metadatos.

| Hito | Dependencia | Alcance y aceptación |
|---|---|---|
| UI-RAD-00 (esta auditoría) | IA-06.2a | Inventario, RBAC, flujo, diseño y plan revisables. COMPLETED documental. |
| UI-RAD-02A contratos/lectura | IA-06.2a publicada | Tipos reales, services, hooks, guards; bandeja RADIOLOGIST asignada y ADMIN global, detalle/series de lectura, dashboard con recuento real por estado; sin filtros inventados. |
| UI-RAD-02B gestión administrativa | IA-06.2a | Crear estudio desde paciente activo, asignar y cambiar estado, actualizar metadatos; recuperación ante timeout y control de doble envío. Resolver garantía idempotente antes de operación con reintentos automáticos/concurrentes. |
| UI-RAD-02C series y portal propio | IA-06.2a | Crear/editar serie CT, ver ingestion_status e instancias reales, vista archivados, `/my-studies` y proyección propia; empty state correcto aun sin serie verificada. |
| UI-RAD-04A ingesta | IA-06.2b | Contratos de lote/DICOM, carga privada y validación, reconciliación UID/paciente, errores/reanudación, tests de integridad, privacidad y acceso. |
| UI-RAD-04B visor y UI-RAD-03A evaluación manual | IA-06.2b + acceso a imágenes; contrato de evaluación IA-06.6 | Visor con imágenes verificadas. Editor y persistencia manual independientes de worker; cerrar sólo si se confirma en servidor. |
| UI-RAD-05A solicitudes y seguimiento | IA-06.3 y 06.4 | Selección compatible, snapshot de versión y progreso real del worker, reintentos/cancelación según API, alternativa manual. |
| UI-RAD-05B resultados y revisión IA | IA-06.5 y 06.6 | Recuperar máscaras privadas, comprobar geometría y procedencia, revisión explícita, aceptación/corrección/rechazo y referencia exacta del análisis. |
| UI-RAD-03B historial y cierre | endpoints clínicos de IA-06.6 y políticas de publicación | Finalización/adendas, historial por recurso, auditoría, estado administrativo y publicación a paciente según decisión. |

Dependencias ordenadas: contrato y RBAC de metadatos → UI de metadatos → ingesta y acceso privado → visor → evaluación manual (paralela a solicitudes/worker) → máscaras y revisión IA → cierre integral. Validar tras cada entrega y revisar el diseño antes de iniciar UI-RAD-02A. Las entregas UI-IA ya completadas se mantienen como dependencia transversal.

### 8.1 Pruebas necesarias por fase

- Contrato/services (Vitest/MSW): verbos, payload, serialización UUID/fecha/null y paginación, response wrappers, errores 401/403/404/409/422/503, invalidación y cancelación. Verificar que RADIOLOGIST nunca añade filtros administrativos y PATIENT solo solicita `/me`.
- Guards/navegación: usuarios puros, sin permiso explícito, sesión expirada, multirrol, URL directa, not found, menú móvil, focus y revalidación. MSW y entorno aislado de backend para autorización de recurso, incluida reasignación, paciente archivado, serie de otro estudio y acceso cruzado de pacientes.
- Alta/gestión: paciente activo/inactivo/archivado, radiólogo inactivo/sin rol, submit doble, timeout tras commit, recuperación por idempotencia cuando exista, editar fecha con UID, etiqueta de serie según ingestion_status, archivar/reactivar, ausencia de DELETE.
- Ingesta: fixture DICOM desidentificada y autorizada en sandbox de pruebas, archivos corruptos, modalidad/grupo incorrecto, UID duplicado o discordante, integridad/hash, geometría inconsistentente, upload parcial, expiración, concurrencia, cancelación/reanudación, autorización tras reasignación, no persistir URLs/PHI.
- Visor: orden por posición/orientación y no filename, escala HU, ventanas, geometría y espaciado, memoria y WebGL, accesibilidad de controles, imágenes ausentes, máscara fuera de alineación, caché limpia al salir. Validación con radiólogo y conjunto de referencia autorizado.
- Inferencia: compatibilidad, predeterminado ausente o cambiado, versión retirada, snapshot inmutable, fallo/timeout/cancelación/worker caído, repetición idempotente y nuevo análisis intencional, máscara vacía y error de almacenamiento. Validar que revisión manual permanece disponible.
- Evaluación: borrador, autosave si contrato lo permite, conflicto de revisión, firma por radiólogo asignado, historial de adendas, resultado experimental separado de conclusión, finalización sin IA, liberación explícita, fallo de red y recuperación, integridad de auditoría.
- Regresión de auth, pacientes, perfil y Model Registry con suites existentes (`tests/features/*`, `tests/layouts`, `tests/app/LazyRouting`), TypeScript, lint y build. E2E en entorno aislado, teclado, responsive, lectura técnica del visor, carga de series grandes. Ejecutar pruebas tras implementación autorizada; evitar datos clínicos ficticios en producción.

## 9. Riesgos y decisiones pendientes

| Prioridad | Inconsistencia / riesgo | Decisión o condición de cierre |
|---|---|---|
| Alta | `/studies` disponible, UI todavía MOCK y textos desactualizados | Integrar UI-RAD-02 y actualizar mensajes por capacidad real. |
| Alta | POST no idempotente para nuevas intenciones; doble alta o timeout con commit | Contrato de idempotencia y recuperación acordado; mitigación de cliente explícita hasta entonces. |
| Alta | Permiso `studies:create` concedido a R pero ruta de alta ADMIN exclusiva | UI requiere rol+permiso, documentar peculiaridad y revisar consistencia de política backend en fase autorizada. |
| Alta | ADMIN multirrol obtiene scope amplio y naturaleza clínica de firma/visión aún indefinida | Acordar contexto efectivo y permisos clínicos, quién puede subir/conciliar y quién ve píxeles. |
| Alta | URLs privadas tras revocación, reasignación o archivo | Expiración breve, autorización de renovación, política de invalidación, borrado de memoria/cache. |
| Alta | Registry disponible no acredita worker ni idoneidad clínica | Compatibilidad de serie y runtime evaluada por servidor, evidencia técnica y validación clínica, etiqueta experimental. |
| Alta | Modelo por defecto cambia, máscaras pueden desalinearse | Snapshot versionado, unión por IDs/UID/geometría/checksum y validación de overlay. |
| Alta | Archivo administrativo se puede confundir con informe final | Mantener estados separados, acordar reglas de archivo de estudio con análisis/evaluaciones abiertos, cancelación y visibilidad paciente. |
| Alta | Reportes/evaluaciones sin contrato | Definir schema hallazgos, firma, borradores, adendas, permisos, política de publicación y retención. |
| Media | `/studies/me` solo retorna activos con UID y serie verificada | Confirmar política de historial paciente y de informes archivados; interfaz de vacío sin insinuar diagnóstico. |
| Media | Listado sin búsqueda textual, prioridad, fechas o agregados | Usar filtros existentes; definir evolución de API si producto los necesita. |
| Media | Helpers de permisos inconsistentes; guard role-only; cache 5 min | Política de capabilities por recurso y revisión al navegar/actuar, limpiar caché y gestionar cambios de cuenta. |
| Media | `canAccessAIModelRegistry` requiere manage incluso para lectura de catálogo, texto previo hablaba solo read | Acordar si existe ADMIN auditor de solo lectura y adaptar guard cuando se autorice. |
| Media | Tokens en sessionStorage y nuevas vistas PHI | Revisar modelo de sesión/amenaza en la integración clínica; no persistir píxeles ni URLs prefirmadas. |
| Media | Auditoría de lecturas y múltiples refetch | Diseñar polling moderado, keys compartidas y audit trail contextual filtrable por estudio. |
| Media | Rendimiento de DICOM volumétrico y uso en móvil | Elegir motor, formato de entrega, límites, soporte de transfer syntaxes y perfil de dispositivo mediante prueba técnica. |

**Criterio para iniciar desarrollo:** aprobar el flujo de alta ADMIN, alcance asignado RADIOLOGIST, política idempotente, estructura de navegación y separación de estados. Las fases posteriores necesitan contratos de ingesta, viewer, solicitud/worker, resultados y evaluación. Esta auditoría concluye con el diseño documentado para revisión. No se han creado registros clínicos ni modificado código funcional, infraestructura, backend o producción.
