# PULMOSCAN AI — UI-RAD-03.2C: edición de estudios tomográficos

**Fecha:** 23 de diciembre de 2026.

**Estado:** COMPLETED. Implementación y validación local completadas.

## Contrato de actualización

Se consultó el [OpenAPI publicado en Render](https://api-lungcancer-ai.onrender.com/openapi.json) mediante GET y se contrastó en modo lectura con `src/lungseg_api/modules/studies/router.py`, `schemas/studies.py`, `services/studies.py` y `db/seed_identity.py` del backend local `BACKEND-LUNGCANCER-API`.

`PATCH /api/v1/studies/{study_id}` requiere HTTPBearer, identificador UUID y cuerpo JSON `StudyUpdate`. Devuelve HTTP 200 con `StudyResponse[StudyView]`. El OpenAPI publica HTTP 422 por validación y prohíbe propiedades adicionales.

| Campo | Contrato y restricciones |
| --- | --- |
| `title` | Opcional en PATCH, cadena de 1–120 caracteres, con espacios exteriores eliminados. El validador Pydantic rechaza el null explícito aunque OpenAPI lo represente como nullable. |
| `study_date` | Opcional en PATCH, fecha de calendario ISO `YYYY-MM-DD` o null para eliminarla. Si existe `study_instance_uid`, el servicio rechaza cambios de fecha con 409. El contrato PATCH admite fechas futuras. |

El servicio aplica `model_dump(exclude_unset=True)` y compara los valores antes de guardar. Paciente, radiólogo asignado, identificador, estado, UID y demás propiedades quedan fuera de `StudyUpdate`. El router exige `studies:update` y rol ADMIN o RADIOLOGIST. La configuración de identidad concede el permiso al rol RADIOLOGIST. El servicio limita el ámbito del radiólogo a estudios asignados y requiere estudio activo y paciente sin archivar. El middleware CORS local contempla PATCH.

La proyección publicada de `GET /auth/me` contiene roles, sin permisos efectivos. `PatientReference` tampoco incluye el estado del paciente. La interfaz utiliza el rol, la asignación, el estado del estudio y `studies:read`/`studies:update` cuando el perfil incluye permisos explícitos, siguiendo el mecanismo existente. La autorización individual definitiva y el estado del paciente se verifican en FastAPI. El backend existente permite implementar esta fase sin cambios.

## Implementación

- Acción **Editar estudio** desde el detalle de un estudio activo asignado al radiólogo y ruta protegida `/radiologist/studies/:studyId/edit`.
- Formulario React Hook Form y Zod precargado con título y fecha. Paciente identificado en texto, fecha de solo lectura con UID DICOM y validaciones accesibles. Se conserva el contrato de fecha del PATCH, que permite fechas futuras, mientras el formulario previo de creación mantiene su validación existente.
- Servicio `studiesService.updateStudy` con Axios y autenticación existente. El cuerpo contiene solo valores modificados, incluido null al eliminar la fecha. Se evita el doble envío y las peticiones vacías.
- Antes de guardar se vuelve a consultar el estudio para comprobar asignación, estado, UID y cambios concurrentes en los campos editados. Ante una respuesta de red incierta el siguiente intento consulta los valores persistidos y únicamente envía cambios pendientes. El contrato no ofrece revisión esperada o If-Match, por lo que esta comprobación no garantiza exclusión de escrituras concurrentes entre el GET y el PATCH.
- Cancelación, confirmación de descarte con AlertDialog y advertencia al navegar o recargar mientras existan cambios pendientes. Diseño adaptable con componentes del portal Dark-Field Obsidian.
- Tratamiento de 400/422, 401/403/404, 409, 5xx y fallos de conexión. Los errores de acceso descartan el borrador. El éxito invalida las consultas de estudios del radiólogo y vuelve al detalle con confirmación y lectura de valores persistidos, conservando los filtros de la bandeja.

## Archivos

- `src/app/router/index.tsx`
- `src/features/radiology/pages/RadiologistStudyDetailPage.tsx`
- `src/features/radiology/pages/RadiologistStudyEditPage.tsx`
- `src/features/studies/types/index.ts`
- `src/features/studies/services/studies.service.ts`
- `src/features/studies/hooks/useStudies.ts`
- `src/features/studies/schemas/study.schemas.ts`
- `tests/features/radiology/RadiologistStudies.test.tsx`
- `PLAN-WORK/WORK-PLAN.MD`
- Este informe.

## Validación

Las pruebas de escritura utilizan MSW y datos ficticios. La consulta a producción de esta fase se limitó al GET de OpenAPI. Las 20 pruebas nuevas cubren precarga, validaciones, payload parcial, fecha nullable, UID, permisos, asignación, archivo, cancelación, navegación, cambios sin guardar, doble envío, conflictos de metadatos, pérdida de acceso, invalidación de caché y errores HTTP y de red.

| Verificación | Resultado |
| --- | --- |
| TypeScript (`tsc -b`, incluido en `npm run build`) | Aprobado |
| ESLint (`npm run lint`) | Aprobado |
| Vitest/MSW (`npm test -- --maxWorkers=2 --minWorkers=1 --reporter=dot`) | 319/319 pruebas en 36 archivos |
| Estudios RADIOLOGIST | 55/55 pruebas, 20 nuevas de edición |
| Autorizaciones clínicas ADMIN | 6/6 pruebas |
| Vite (`npm run build`) | Aprobado, 1797 módulos |

Persisten los avisos existentes de migración de React Router v7. La suite completa aprobó las regresiones de creación de estudios, autorizaciones clínicas y portales existentes. No se ejecutaron mutaciones contra el backend real, cambios de infraestructura, modificaciones del backend o despliegues frontend. La fase UI-RAD-03.2C queda cerrada localmente.
