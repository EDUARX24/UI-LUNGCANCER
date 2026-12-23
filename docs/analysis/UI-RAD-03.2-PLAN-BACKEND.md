# PulmoScan AI — Prerrequisitos de backend para UI-RAD-03.2

**Estado:** propuesta técnica para revisión e implementación posterior en FastAPI. **Fecha:** 21/12/2026.

## 1. Resultado de la inspección

Se consultó por GET el [OpenAPI publicado de FastAPI](https://api-lungcancer-ai.onrender.com/openapi.json) y se contrastó con el router, servicio, repositorio, modelos y migración de estudios del repositorio local `BACKEND-LUNGCANCER-API`, en modo lectura. La auditoría anterior y UI-RAD-03.1 permanecen vigentes.

| Operación actual, prefijo `/api/v1` | Contrato y restricción | Resultado |
|---|---|---|
| GET `/patients` | `patients:read`, página, tamaño, status, search. El router exige ADMIN. | RADIOLOGIST puro no dispone de selector de pacientes autorizados. |
| GET `/patients/{patient_id}` | `patients:read`, autorización ADMIN y proyección sensible condicionada. | Tampoco permite consultar un paciente arbitrario a RADIOLOGIST. |
| POST `/studies` | `StudyCreate`, HTTP 201. `patient_id`, `title` de 1–120, `study_date` opcional nullable, `assigned_radiologist_id` opcional nullable. `AdminCreate` exige ADMIN + `studies:create`; el servicio también llama a `_require_admin`. | RADIOLOGIST tiene `studies:create` en la migración, pero no está autorizado por la ruta ni el servicio. Paciente activo y radiólogo activo con rol RADIOLOGIST cuando se asigna. |
| PATCH `/studies/{study_id}` | `StudyUpdate`, HTTP 200. Solo `title` no nulo y `study_date` nullable; excluye campos no enviados. ADMIN o RADIOLOGIST con `studies:update`. | Ya existe edición clínica de estudios asignados, activos, con paciente no archivado. La fecha queda bloqueada al vincular `study_instance_uid`. |
| POST `/studies/{study_id}/series` | `SeriesCreate`, HTTP 201. `modality=CT`, `label` opcional nullable de 1–120. ADMIN o RADIOLOGIST con `studies:update`. | Ya permite registrar series en estudio editable autorizado. Falta idempotencia. |
| PATCH `/studies/{study_id}/series/{series_id}` | `SeriesUpdate`, HTTP 200. Solo `label` nullable. ADMIN o RADIOLOGIST con `studies:update`. | Ya permite editar etiqueta de serie `registered` o `failed`, con estudio editable. |
| PUT `/studies/{study_id}/radiologist` y PATCH `/studies/{study_id}/status` | ADMIN + `studies:update`. | Conservar la gestión de asignación y archivo en ADMIN. |

Las operaciones POST de estudio y serie generan un nuevo UUID con `uuid4`/`gen_random_uuid()` y ejecutan `session.add` cada vez. No se encontró un `Idempotency-Key`, `client_request_id`, registro de peticiones persistente ni regla de unicidad por intención. Los índices únicos parciales sobre `study_instance_uid` y `series_instance_uid` solo actúan cuando dichos UID existen. Los POST actuales no aceptan esos campos y el almacenamiento DICOM sigue pendiente. Dos peticiones idénticas válidas pueden crear dos estudios o series diferentes. El bloqueo transaccional del paciente/estudio preserva consistencia de las relaciones, pero por sí solo no evita duplicados al repetir intenciones.

No debe añadirse una restricción única por paciente, fecha, título o etiqueta. Esos campos pueden coincidir legítimamente en dos adquisiciones o series diferentes. La idempotencia debe identificar la intención de creación que se está reintentando.

**Conclusión:** para habilitar escritura de UI-RAD-03.2 hacen falta un ámbito de pacientes autorizados, alta clínica autoasignada y creación idempotente. Se mantiene UI-RAD-03.1 operativa en lectura. Por la restricción del usuario, no se activan escrituras de estudios ni series durante este bloqueo, incluida la edición que el backend ya soporta. Tampoco se desarrollan formularios acoplados a contratos de selección y creación que aún deben definirse. No se modificó Backend, Neon, Render ni Cloudflare R2.

## 2. Política de autorización propuesta

El objetivo es permitir que RADIOLOGIST origine un caso y continúe su gestión clínica sin necesitar que ADMIN cree previamente el estudio. ADMIN conserva gestión de pacientes y asignación administrativa; PATIENT conserva su proyección propia. Se requiere una autorización de paciente que exista antes del primer estudio.

### 2.1 Asociación previa de paciente y radiólogo

Proponer una relación persistente `patient_radiologist_access`, creada y revocada por ADMIN con un permiso específico acordado (`patients:assign_clinician`, nombre propuesto). Representa la autorización de un radiólogo activo para iniciar estudios de un paciente concreto. Un permiso con el rol RADIOLOGIST, sin relación de recurso, es insuficiente para seleccionar pacientes.

Campos sugeridos: UUID de la relación, `patient_id`, `radiologist_id`, `granted_by`, `granted_at`, `revoked_by`, `revoked_at`. FKs `RESTRICT`, consistencia de revocación y un índice único parcial para una relación activa por `(patient_id, radiologist_id)`. Indexar consultas por radiólogo y estado. Conservar historial de altas/revocaciones. Las operaciones de concesión y revocación deben ser transaccionales e idempotentes.

El administrador selecciona paciente existente y radiólogo activo con rol clínico, y puede conceder o retirar su autorización. Se recomienda exigir paciente activo para conceder acceso a la creación. El radiólogo podrá seleccionar únicamente pacientes activos con concesión vigente y podrá crear varios estudios legítimos sobre ellos, cada uno con una intención distinta.

Se propone que esta relación autorice **la creación de nuevos estudios**, mientras la asignación por estudio existente continúa gobernando su acceso y gestión. Revocar la concesión impide nuevos casos. Para retirar también un estudio existente, ADMIN deberá desasignarlo/reasignarlo mediante el endpoint actual. Acordar esta política explícitamente antes de implementar; si la organización requiere revocar conjuntamente toda la asistencia de un paciente, definir la revocación atómica de los estudios correspondientes. No otorgar acceso al expediente completo, fotos, identificación sensible o estudios asignados a terceros como efecto de esta relación.

No crear permisos o concesiones sobre pacientes existentes automáticamente en la migración. Las asignaciones de estudios previas permanecen válidas para esos estudios, sin convertirlas implícitamente en autorizaciones de nuevos casos.

La gestión de altas de pacientes continúa en ADMIN en esta entrega. Permitir que RADIOLOGIST registre un paciente nuevo sería una decisión adicional de producto y RBAC: habría que diseñar deduplicación de pacientes, autorización automática de creación bajo el alcance correspondiente y privacidad. No es requisito para seleccionar pacientes previamente autorizados y registrar estudios.

### 2.2 Contratos de autorización y selección propuestos

| Método y ruta propuesta (relativa a `/api/v1`) | Acceso | Semántica |
|---|---|---|
| GET `/studies/eligible-patients` | RADIOLOGIST + `studies:create` (y sesión activa); incluso en portal clínico de cuenta multirrol, consulta sus concesiones | Paginación `page`/`size` hasta 100, filtro `search` limitado por código/nombre; paciente activo y relación vigente. Proyección mínima `id`, `patient_code`, `first_name`, `last_name`. Solo totales autorizados. |
| GET `/patients/{patient_id}/radiologists` | ADMIN + permiso de asignación de pacientes | Listar concesiones de ese paciente para gestión administrativa; responder solo campos necesarios. |
| PUT `/patients/{patient_id}/radiologists/{radiologist_id}` | ADMIN + permiso de asignación de pacientes | Conceder relación activa; repetir la misma operación devuelve concesión existente. Validar ambos recursos, estado y rol. |
| DELETE `/patients/{patient_id}/radiologists/{radiologist_id}` | ADMIN + permiso de asignación de pacientes | Revocar relación vigente sin eliminar historial. Repetir revocación es seguro. |

Registrar las rutas estáticas de selección antes de `/studies/{study_id}` para evitar colisión con la ruta UUID. Conservar `/patients` y `/patients/me` actuales. El nuevo selector debe comprobar la autorización en repositorio y servicio, incluir el filtro antes de paginar/calcular total y no permitir enumeración de pacientes ajenos. Las rutas administrativas son propuestas de contrato, no implementaciones existentes. El frontend puede ofrecer gestión de concesiones desde ADMIN en otra entrega.

### 2.3 Alta clínica de estudio

Extender `POST /studies` para exigir `studies:create` y rol ADMIN o RADIOLOGIST, y actualizar `create_study` eliminando la comprobación ADMIN exclusiva únicamente para la rama clínica. No basta cambiar el router: el servicio actualmente exige ADMIN también. Mantener `StudyCreate` y el envoltorio de respuesta en la medida posible.

- Para RADIOLOGIST puro: validar paciente activo y concesión vigente, asignar obligatoriamente `actor.user_id`; permitir `assigned_radiologist_id` omitido o igual al propio ID. Si se envía null explícito u otro ID, rechazar con 403/422 documentado, sin crear registro. Comprobar que la cuenta permanece activa y con rol clínico; impedir alta para paciente ajeno con respuesta de recurso no accesible (404).
- Para ADMIN: conservar alta de paciente activo con asignación opcional a radiólogo activo o sin asignar, bajo permiso `studies:create`. La asignación administrativa posterior sigue siendo ADMIN.
- Para ADMIN + RADIOLOGIST: mantener los privilegios administrativos del servidor en el endpoint compartido conforme a la política actual. El portal radiológico seleccionará exclusivamente pacientes concedidos al usuario y enviará siempre su propio ID; el acceso administrativo se realiza desde el portal ADMIN. Si se requiere aislamiento de contextos también en servidor para cuentas multirrol, acordar una operación clínica separada, con reglas de autoasignación y concesión, antes de publicar el contrato. El frontend no puede reducir por sí solo el poder de un token ADMIN.
- Bloquear paciente y relación de autorización en una transacción coherente, revalidando el permiso antes de crear. Coordinar el orden de locks con archivo de paciente, revocación de concesión y reasignación para evitar carreras y deadlocks. Las revocaciones y altas concurrentes deben serializarse con un resultado consistente.

Conservar el mismo `study.id` durante todo el flujo. El cliente no asignará manualmente UID DICOM, geometría ni estado de ingesta. La rama clínica crea el estudio y la autoasignación de forma atómica en un único POST.

## 3. Idempotencia persistente — obligatoria antes de habilitar escrituras

### 3.1 Contrato HTTP

Proponer cabecera `Idempotency-Key` UUID obligatoria en ambos endpoints de creación (incluida la rama ADMIN). El frontend genera una clave por intención de alta confirmada, reutiliza exactamente la misma clave y payload para cualquier reintento de esa intención, y genera otra clave al crear un nuevo caso/serie intencional.

| Petición | Comportamiento esperado |
|---|---|
| POST válido y clave nueva | Crear una vez, persistir resultado en la misma transacción, responder 201 con `data.id` del nuevo recurso. |
| Misma clave, actor, operación y payload efectivo | Revalidar autorización y devolver el mismo recurso (mismo UUID); documentar 201 en replay o acordar 200 y señal de replay. Recomendación: conservar 201 y devolver cabecera `Idempotency-Replayed: true` con representación actualmente autorizada. |
| Misma clave y actor/operación, distinto payload o distinto estudio padre | 409 con código específico documentado, por ejemplo `IDEMPOTENCY_CONFLICT`. No crear ni actualizar recurso previo. |
| Clave ausente o inválida | 422, sin escritura clínica. |
| Timeout/desconexión tras commit | Repetir misma clave de forma segura recupera ID original. |
| Fallo antes del commit | Transacción revertida, reintento de misma intención puede ejecutar una única creación. |
| Dos solicitudes concurrentes con misma clave | Una creación efectiva y respuesta del mismo recurso a la otra solicitud, o conflicto temporal documentado/reintentable mientras la primera operación está en curso. |
| Reintento después de cambio de permisos, revocación o reasignación | Reautorizar al actor y recurso; 403/404 si perdió acceso, sin revelar ID o contenido previo ni crear otra fila. |

Aplicar la regla a `POST /studies` y `POST /studies/{study_id}/series`. Conservar `StudyCreate`, `SeriesCreate` y los envoltorios `StudyResponse[StudyView]` / `StudyResponse[SeriesView]`, añadiendo la cabecera de entrada y códigos de error al OpenAPI. El endpoint de series continúa exigiendo `studies:update`, estudio editable, paciente no archivado, y autorización por estudio padre. La modalidad CT y etiqueta conservan sus validaciones actuales.

Revisar consumidores existentes antes de hacer obligatoria la nueva cabecera. UI-RAD-03.1 solo consume GET y no requiere modificar su contrato. Los clientes que sí crean registros deberán migrar y probar esta cabecera antes de activar la nueva versión. En `core/security.py` el middleware CORS enumera explícitamente `allow_headers`. Añadir `Idempotency-Key` y, si se utiliza la cabecera de replay, exponer `Idempotency-Replayed` para el frontend. Mantener orígenes y credenciales existentes.

### 3.2 Persistencia y transacción

Crear una tabla, por ejemplo `study_creation_requests`, con los siguientes datos mínimos:

| Campo | Finalidad |
|---|---|
| `id` UUID | Identificador interno |
| `actor_user_id` UUID | Identidad autenticada que originó la intención |
| `operation` enum/texto restringido | `create_study` o `create_series` |
| `idempotency_key` UUID | Clave generada por el cliente |
| `request_sha256` | Hash de payload normalizado, incluida operación, paciente o estudio padre y asignación efectiva |
| `study_id`, `series_id` | Identidad del resultado persistido; asociación consistente con el tipo de operación |
| `created_at` | Fecha de registro de intención |

Índice único `(actor_user_id, operation, idempotency_key)`. En creación de serie, incluir `study_id` en el hash para detectar reutilización de una clave sobre otro estudio, además de validar la asociación en la respuesta. Restricciones de consistencia y FKs apropiadas con `RESTRICT`. No guardar payload clínico, tokens, cabeceras de autenticación ni respuesta completa. Una representación canónica debe aplicar defaults y normalización del esquema Pydantic, distinguir cambios semánticos y usar asignación efectiva del servidor. Definir conservación de las claves junto al recurso durante su vida útil, incluida la recuperación de casos archivados; evitar vencimientos que permitan una segunda creación por reintento tardío.

Flujo conceptual:

1. Autenticar usuario, validar permiso y payload/cabecera; calcular hash efectivo de la intención.
2. Dentro de la transacción, buscar/reservar clave con protección de unicidad concurrente. Si existe, comprobar hash y autorización actual sobre el recurso antes de responder (no retornar datos de un actor ajeno).
3. Si es nueva, bloquear/revalidar paciente y concesión o estudio padre, crear el recurso y registrar el UUID resultante en la reserva.
4. Registrar el evento clínico `STUDY_CREATED` o `STUDY_SERIES_CREATED` exactamente una vez y confirmar todo en una transacción. Un replay puede tener un evento técnico específico sin repetir la creación ni registrar datos sensibles.
5. Ante error, rollback de la reserva y de la fila clínica. Resolver conflictos de unicidad conforme a SQLAlchemy/PostgreSQL, sin devolver una respuesta de una transacción abortada. Si el primer intento aún no terminó, esperar de manera acotada o devolver conflicto reintentable documentado.

El servicio actual utiliza `_save_study` y `_save_series` que hacen `_commit`. Refactorizar el límite de commit para que recurso, evento y registro de idempotencia queden atómicos; conservar validaciones y auditoría existentes. Probar con conexiones PostgreSQL concurrentes, porque MSW o SQLite no acreditan la restricción ni el locking real de PostgreSQL. Mantener el UUID del primer recurso en respuestas posteriores y nunca reasignarlo por timeout.

### 3.3 Edición de metadatos

Los PATCH actuales no necesitan creación de otro recurso y pueden conservarse. Verificar regresiones de transiciones:

- Estudio: `title` obligatorio cuando se incluye, de 1–120 caracteres, sin null; `study_date` fecha ISO o null, modificable solo antes de UID DICOM. Paciente y asignación se mantienen fuera de `StudyUpdate`. Rechazar cambios sobre estudio archivado/paciente archivado.
- Serie: etiqueta opcional de 1–120 o null, solo antes de la validación (`registered` o `failed`). `study_id`, modalidad, UID, recuentos, geometría y estado no son modificables desde el formulario de metadatos.
- Revalidar estado y pertenencia en cada PATCH. Conservar el comportamiento actual de actualización parcial de campos cambiados.
- Recomendación posterior de concurrencia: incorporar versión/revisión esperada o `If-Match` si se necesita impedir sobrescrituras de edición entre dos usuarios. La ausencia de control optimista no se corrige con idempotencia de POST. El frontend evitará reintentos automáticos ante resultados ambiguos de PATCH y volverá a consultar antes de repetir.

## 4. Orden de implementación en backend

Se propone una etapa de ampliación de IA-06.2a para habilitar la gestión clínica, antes de iniciar cambios de ingesta IA-06.2b. El nombre definitivo de la fase corresponde al plan del repositorio backend.

| Subfase | Entregables técnicos | Criterio de aceptación |
|---|---|---|
| B1 — Diseño RBAC y contratos | Confirmación de política de concesiones, rol multirrol, proyección mínima, códigos de permiso y rutas; contrato HTTP de idempotencia y replay | Revisado y aprobado, sin operaciones sobre infraestructura |
| B2 — Persistencia | Modelos y nueva migración Alembic reversible para concesiones e idempotencia, FKs, constraints, índices y permisos adicionales. Revisar cabeza actual de Alembic antes de crear revisión | Upgrade/downgrade en BD aislada, un único head, preservación de estudios/series/pacientes existentes y permisos actuales |
| B3 — Autorización paciente | Repositorio de concesiones, servicios/RBAC para ADMIN, selector paginado RADIOLOGIST y auditoría | Solo pacientes activos concedidos; concesión/revocación seguras y acceso cruzado denegado |
| B4 — Idempotencia | Reserva transaccional, hash normalizado, respuesta/replay, manejo 409 y concurrencia, cabecera CORS/OpenAPI | Ambas creaciones recuperan un único UUID tras timeout, replay y concurrencia; ningún duplicado/auditoría clínica doble |
| B5 — Alta clínica y gestión | Extender POST de estudio a rama RADIOLOGIST con paciente concedido y autoasignación, conservar ADMIN, integrar protección POST de series, regresiones PATCH | Actor autorizado crea solo estudio autoasignado y series propias; API rechaza asignación arbitraria, paciente no autorizado y campos fuera de contrato |
| B6 — Validación y publicación | Pruebas unitarias, HTTP, PostgreSQL aislado, OpenAPI actualizado y validación CORS, documentación de migración/rollback. Publicación de backend solo con autorización independiente | OpenAPI publicado y contrato/RBAC contrastados; ninguna prueba de creación usa producción. |

Las subfases B2–B5 son dependencias internas y pueden validarse localmente de forma incremental. No publicar un endpoint RADIOLOGIST de alta antes de integrar simultáneamente autorización de paciente e idempotencia. No incluir DICOM, worker, inferencia, evaluación, historial, R2 o cambios ajenos en esta ampliación.

## 5. Pruebas de aceptación necesarias

### Autorización y pacientes

- ADMIN concede/revoca acceso a radiólogo activo y paciente existente. Repetición de PUT/DELETE segura, auditada, sin eliminar historial. Radiólogo sin rol, cuenta inactiva, paciente archivado o inexistente rechazados según política.
- Selector devuelve solo pacientes activos concedidos al actor. Paginación, búsqueda y total calculados sobre ámbito autorizado; no revela otros pacientes por búsqueda exacta, ID, totales o mensajes. PATIENT y usuario sin permiso reciben 403. RADIOLOGIST no obtiene expediente completo ni identificación sensible.
- Creación clínica válida con ID omitido o propio, autoasignación atómica, respuesta 201 y aparición en su lista real. Rechazo de radiólogo ajeno, null explícito, paciente sin concesión, paciente no activo, permisos ausentes/revocados, ID inexistente, referencias cruzadas. ADMIN mantiene alta y asignación según reglas anteriores. Probar contexto multirrol según decisión.
- Concesión revocada entre selección y envío, cambio de paciente a estado inactivo/archivado y pérdida de rol durante operación. Validar locking con sesiones concurrentes. Ninguna creación después de revocación efectiva.

### Idempotencia y concurrencia

- Misma clave y mismo payload efectivo produce un estudio/serie y un evento de creación. Reintento tras pérdida de respuesta/timeout simulado después del commit recupera el mismo UUID.
- Misma clave, otro título/paciente/radiólogo/etiqueta o estudio padre: conflicto y ausencia de creación adicional. Diferentes claves con paciente/fecha/título o etiqueta idénticos permiten intenciones nuevas legítimas.
- Solicitudes concurrentes en conexiones PostgreSQL separadas, misma clave; comprobar conteos, identidad, consistencia y auditoría. Rollback inducido durante creación/evento/reserva; una segunda intención reintentada correctamente.
- Cambio de identidad, permisos, concesión o asignación antes del replay. El registro idempotente no constituye autorización para leer resultados. Probar actor diferente con misma clave, operaciones distintas y rechazo de clave inválida/ausente.
- CORS preflight con `Idempotency-Key` y cabecera expuesta, OpenAPI documentado y sin datos sensibles en logs/error.

### Regresiones y operación

- PATCH de título/fecha y etiqueta con cambios parciales, null, longitud, estudio archivado, UID presente, serie verificada/en carga, paciente archivado, radiólogo reasignado y series ajenas.
- Integridad de permisos existentes, `/studies`, `/studies/{id}`, `/studies/{id}/series`, `/studies/me`, pacientes, autenticación, Model Registry y auditoría histórica. Ejecutar suite backend, lint, migración local y revisión de esquema con ambiente PostgreSQL de pruebas independiente.
- Comprobación de publicación en una etapa autorizada: migración de producción con plan/backup revisado, OpenAPI por GET y salud/readiness. Las pruebas de creación, conflicto y concurrencia se ejecutan con datos de prueba en ambiente aislado, no sobre Neon/Render de producción.

## 6. Reactivación de UI-RAD-03.2

Una vez publicado y verificado el contrato definitivo, continuar en frontend con:

1. Tipos TS de elegibilidad/creación/edición y servicios Axios, hooks TanStack Query y RBAC contextual. El selector utiliza el endpoint de pacientes elegibles del actor. La cuenta clínica se muestra bloqueada a su propia asignación, sin selector de otros usuarios.
2. Ruta `/radiologist/studies/new`, formulario responsive React Hook Form + Zod, paciente autorizado y título requeridos, fecha opcional, revisión y confirmación. Mantener la intención de creación con una clave única, reutilizada ante pérdida de respuesta o envío ambiguo. Preservar solo la clave opaca y mínimo contexto necesario según política aprobada, sin persistir payload clínico ni datos personales en almacenamiento del navegador. Si la sesión termina, definir recuperación servidor autorizada de intenciones pendientes antes de permitir nueva alta.
3. POST de estudio con clave, confirmación de respuesta `data.id`, navegación al detalle canónico. Desactivar doble envío, evitar reintentos automáticos de POST con nueva clave; conflicto 409 requiere resolver intención previamente registrada. Invalidar listas autorizadas y detalle del UUID devuelto después de éxito. No simular registro ni navegación si no existe confirmación de servidor.
4. Edición de metadatos limitada a título/fecha según estado y UID. Crear series CT desde el detalle con clave idempotente propia y mismo `studyId`; edición de etiqueta condicionada a `registered`/`failed`. Tras éxito invalidar consultas de detalle y todas las páginas de series asociadas, y listas de estudios afectadas. Al perder acceso descartar borrador y caché de ese recurso. No registrar carga, UID, geometría ni inferencia desde estos formularios.
5. Pruebas Vitest/MSW de éxito/errores/roles/ámbito, validación, paciente desautorizado, autoasignación, reintento idempotente, conflicto, navegación y caché; integración contra backend aislado. Ejecutar TypeScript, ESLint, Vitest y Vite. Actualizar `PLAN-WORK/WORK-PLAN.MD` con resultados de UI-RAD-03.2.

**Condición de desbloqueo:** contratos de selector, alta clínica e idempotencia de estudios/series publicados y verificados, pruebas PostgreSQL concurrentes aprobadas y política de concesiones y multirrol acordada. Hasta entonces UI-RAD-03.2 queda bloqueada por dependencias de backend. UI-RAD-03.1 se conserva en lectura sin cambios funcionales.
