# PULMOSCAN AI — Cierre de UI-RAD-03.2A y UI-RAD-03.2B

**Fecha:** 23 de diciembre de 2026  
**Estado:** Implementación y validación local completadas. Flujo clínico real confirmado por el usuario.  
**Publicación del frontend:** El usuario informó que realizará el despliegue. Queda pendiente confirmar su resultado.

## 1. Contexto

El backend IA-06.2a.1 está publicado en Render y la migración `20261221_08_clinical_access` está aplicada en Neon, según confirmación del usuario. UI-RAD-03.1 ya había implementado la lectura de estudios y series CT asignados al radiólogo.

En esta sesión se completaron la creación de estudios desde RADIOLOGIST y la gestión de autorizaciones clínicas desde ADMIN, ampliada con autorización expresa del usuario. El objetivo fue permitir que un radiólogo inicie estudios para pacientes previamente autorizados.

## 2. UI-RAD-03.2A — Creación de estudios tomográficos

**Estado: COMPLETED.**

- Botón **Nuevo estudio** en la bandeja `/radiologist/studies`.
- Ruta protegida `/radiologist/studies/new`, con acceso RADIOLOGIST y comprobación del permiso `studies:create` cuando está disponible.
- Selección de pacientes autorizados mediante `GET /api/v1/studies/eligible-patients`, con paginación, carga, actualización, estado vacío y recuperación de errores.
- Formulario React Hook Form y Zod. UUID del paciente, título obligatorio de 1–120 caracteres y fecha ISO opcional.
- Integración de `POST /api/v1/studies` con `patient_id`, `title` y `study_date`. El backend asigna automáticamente el radiólogo.
- Cabecera `Idempotency-Key` UUID por intención de creación, bloqueo de doble envío y conservación de la clave para reintentos de resultado incierto.
- Conservación de la clave y de una huella SHA-256 en `sessionStorage`, aisladas por usuario. Al volver a la ruta o recargar la página se requiere introducir los mismos datos para recuperar la intención pendiente. El contenido clínico del formulario permanece en memoria.
- Manejo de errores 400, 401, 403, 404, 409, 422, 429, 5xx y fallos de transporte. Invalidación de consultas de estudios y redirección a `/radiologist/studies/:studyId` tras respuesta exitosa.

### Correcciones solicitadas durante la validación

El usuario informó que el desplegable mostraba pacientes, pero no permitía seleccionarlos. El control se desmontaba durante revalidaciones de la consulta y podía interrumpir la selección.

- Se mantuvo el selector nativo montado y controlado durante las actualizaciones, con revalidación automática por foco desactivada únicamente para pacientes elegibles y acción manual **Actualizar pacientes**.
- Se preserva la selección mientras el paciente permanece disponible. Se comprueba que el paciente elegido siga perteneciendo a la colección autorizada antes de enviar el formulario.
- Se establece la fecha local actual por defecto y se impiden fechas futuras mediante el atributo HTML `max` y validación Zod.
- Se comprobó en Microsoft Edge headless con API local simulada la selección por teclado, estabilidad durante actualización, fecha inicial y máxima, POST con UUID y navegación al detalle.

## 3. UI-RAD-03.2B — Autorización clínica de pacientes

**Estado: COMPLETED.**

El formulario del radiólogo mostraba una lista vacía cuando el backend no devolvía pacientes autorizados. Para cubrir esta etapa se incorporó al expediente administrativo del paciente la tarjeta **Autorizaciones clínicas de radiólogos**.

- Ruta existente `/admin/patients/:patientId`, con acceso ADMIN y gestión bajo demanda.
- Consulta paginada de autorizaciones y estado de las concesiones.
- Búsqueda y selección de cuentas activas con rol RADIOLOGIST.
- Confirmación explícita para conceder y revocar acceso.
- Bloqueo de nuevas concesiones para pacientes inactivos o archivados.
- Estados de carga, error, lista vacía y confirmación del resultado del servidor.
- Invalidación de las consultas de autorizaciones, auditoría y estudios RADIOLOGIST.

### Flujo de uso confirmado

1. ADMIN entra en **Pacientes**, abre el detalle del expediente y pulsa **Gestionar autorizaciones**.
2. Selecciona un radiólogo activo, pulsa **Conceder acceso** y confirma la autorización.
3. RADIOLOGIST entra en **Estudios → Nuevo estudio** y consulta los pacientes autorizados. Si mantiene abierta una sesión anterior, puede pulsar **Actualizar pacientes**.
4. Selecciona el paciente, indica el título y la fecha, y crea el estudio.
5. El backend confirma la creación y el frontend abre el detalle del estudio.

El usuario informó al finalizar que ya se puede gestionar la autorización y que el radiólogo creó correctamente el caso de estudio. Esta confirmación corresponde al flujo clínico real realizado por el usuario. Las pruebas automatizadas realizadas durante la implementación utilizaron datos ficticios.

## 4. Contratos de backend verificados

Origen público: [OpenAPI de Render](https://api-lungcancer-ai.onrender.com/openapi.json).

| Método y ruta relativa a `/api/v1` | Función |
| --- | --- |
| GET `/studies/eligible-patients` | Pacientes elegibles del radiólogo autenticado |
| POST `/studies` | Creación de estudio con `Idempotency-Key` UUID, respuesta 201 |
| GET `/patients/{patient_id}/radiologists` | Consulta paginada de autorizaciones |
| PUT `/patients/{patient_id}/radiologists/{radiologist_id}` | Concesión de acceso, sin cuerpo, respuesta 200 |
| DELETE `/patients/{patient_id}/radiologists/{radiologist_id}` | Revocación de acceso, sin cuerpo, respuesta 204 |
| GET `/users` | Selección de candidatos con `role=RADIOLOGIST` y `status=active`, búsqueda y paginación |

La respuesta de concesión incluye el identificador de la relación, paciente, radiólogo, autor y fecha de concesión y los campos de revocación. El servidor valida las autorizaciones de recurso, roles y estados. El OpenAPI no especifica el código exacto del permiso administrativo de concesión. El frontend restringe la gestión a ADMIN y aplica las respuestas de autorización del servidor.

## 5. Archivos principales

### Creación de estudios y correcciones de selector y fecha

- `src/app/router/index.tsx`
- `src/features/radiology/pages/RadiologistStudiesPage.tsx`
- `src/features/radiology/pages/RadiologistStudyCreatePage.tsx`
- `src/features/studies/types/index.ts`
- `src/features/studies/services/studies.service.ts`
- `src/features/studies/hooks/useStudies.ts`
- `src/features/studies/schemas/study.schemas.ts`
- `tests/features/radiology/RadiologistStudies.test.tsx`

### Gestión administrativa de autorizaciones

- `src/features/patient/components/PatientRadiologistAccessCard.tsx`
- `src/features/patient/pages/PatientEditPage.tsx`
- `src/features/patient/types/index.ts`
- `src/features/patient/services/patients.service.ts`
- `src/features/patient/hooks/usePatients.ts`
- `tests/features/patient/PatientRadiologistAccess.test.tsx`

Plan de trabajo actualizado: [WORK-PLAN.MD](../../PLAN-WORK/WORK-PLAN.MD).

## 6. Validación final

| Verificación | Resultado |
| --- | --- |
| TypeScript (`tsc -b`) | Aprobado |
| ESLint (`npm run lint`) | Aprobado |
| Vitest/MSW | 299/299 pruebas en 36 archivos |
| Suite de estudios RADIOLOGIST | 35 pruebas aprobadas |
| Autorizaciones clínicas ADMIN | 6 pruebas nuevas aprobadas |
| Vite (`npm run build`) | Aprobado, 1796 módulos |
| Edge con API local simulada | Flujo de creación de estudios aprobado |
| Comprobación clínica realizada por el usuario | Autorización gestionada y caso de estudio creado |

Comandos utilizados para las verificaciones locales:

```bash
npm run lint
npm test -- --maxWorkers=2 --minWorkers=1 --reporter=dot
npm run build
```

Persisten los avisos existentes de migración a React Router v7. Durante el desarrollo no se modificaron el backend ni la base de datos. Las escrituras de las pruebas automatizadas fueron simuladas. El asistente no realizó el despliegue del frontend.

## 7. Punto de reanudación

Las subfases UI-RAD-03.2A y UI-RAD-03.2B quedan completadas. Al retomar, confirmar el resultado de la publicación anunciada por el usuario y consultar el plan de trabajo para acordar la siguiente entrega.

Permanecen pendientes la edición de metadatos de estudios, la gestión y registro de series CT, la carga DICOM, el visor, la inferencia IA y las evaluaciones radiológicas. Cada una debe retomarse dentro de su fase y contrato correspondiente.

