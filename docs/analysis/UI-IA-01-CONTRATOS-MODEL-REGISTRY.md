# UI-IA-01 — Contratos y conexión del Model Registry

El 16 de diciembre de 2026 se consultó el [OpenAPI publicado en Render](https://api-lungcancer-ai.onrender.com/openapi.json) y se contrastó con el router, los esquemas y el servicio del backend local en modo lectura.

## Contrato de lectura

| Método y ruta relativa a /api/v1 | Parámetros | Respuesta HTTP 200 | Acceso |
| --- | --- | --- | --- |
| GET /ai-models | page (1), size (20, máximo 100), code, task_type, status | RegistryPage[ModelView] | ADMIN + ai_models:read |
| GET /ai-models/{model_id} | UUID del modelo | RegistryResponse[ModelView] | ADMIN + ai_models:read |
| GET /ai-models/{model_id}/versions | UUID del modelo, page (1), size (20, máximo 100), version, status | RegistryPage[VersionView] | ADMIN + ai_models:read |
| GET /ai-models/{model_id}/versions/{version_id} | UUID del modelo y de la versión | RegistryResponse[VersionView] | ADMIN + ai_models:read |
| GET /ai-models/default | task_type (lung_nodule_segmentation) | RegistryResponse[DefaultModelView] | ADMIN o RADIOLOGIST + ai_models:read_default |

Las colecciones incluyen data, total, page y size. Los detalles se desenvuelven hasta data. El contrato ArtifactView administrativo incluye object_key, storage_bucket y sha256, además de los metadatos del artefacto. La proyección clínica DefaultModelView incluye un resumen de compatibilidad clínica y carece de artefactos y referencias al almacenamiento.

El estado del modelo es active o retired. Los estados de versión son registered, verified, available y retired. La propiedad verification_status es una cadena según OpenAPI. Las configuraciones de arquitectura, dimensiones y pipeline son objetos abiertos. default_threshold es numérico.

## Integración

- Se reutiliza apiClient con el token Bearer en memoria/sessionStorage, cookies, refresh ante 401 y cabecera CSRF del refresh. Vite y Vercel encauzan /api/v1 hacia Render.
- Los hooks comprueban autenticación y rol. Cuando el perfil incluye permisos explícitos, también los comprueban. El contrato actual de /auth/me expone roles. Por ello se usa la convención existente de comprobar el rol y delegar la verificación definitiva de permisos al backend.
- Las claves identifican recurso, filtros y sesión de usuario (ID). Las consultas restringidas no se ejecutan y usan una clave diferenciada. La opción enabled permite suspender una consulta y los identificadores vacíos impiden solicitudes.
- Se conserva la paginación vacía. GET /ai-models/default convierte exclusivamente un 404 RESOURCE_NOT_FOUND en null. Los demás errores se propagan a través del cliente Axios y se interpretan mediante extractApiError.
- Las consultas evitan repetir errores HTTP 4xx. Permiten un reintento para errores de red o servidor, en línea con QueryProvider.

## Archivos

| Archivo | Responsabilidad |
| --- | --- |
| src/features/ai-models/types/index.ts | Contratos de respuesta, filtros, paginación, compatibilidad y estados |
| src/features/ai-models/services/aiModels.service.ts | Cinco operaciones GET |
| src/features/ai-models/hooks/useAIModels.ts | Claves y cinco hooks TanStack Query |
| src/features/ai-models/utils/aiModels.utils.ts | Acceso RBAC, mensajes de error y etiquetas de estado |
| tests/features/ai-models/aiModels.test.tsx | Pruebas Vitest + MSW con datos simulados |
| docs/analysis/UI-IA-01-CONTRATOS-MODEL-REGISTRY.md | Evidencia y decisiones de integración |
| PLAN-WORK/WORK-PLAN.MD | Cierre de fase |

## Verificación

- OpenAPI de producción consultado correctamente.
- TypeScript: `tsc -b` aprobado.
- ESLint: `npm run lint` aprobado.
- Vitest: `npm test -- tests/features/ai-models` aprobado (11 pruebas).
- Suite completa: `npm test` aprobado (217/217 pruebas, 33/33 archivos). Se observan avisos de migración de React Router v7 en las pruebas existentes.
- La validación HTTP autenticada se realiza con MSW, incluyendo respuestas vacías, permisos, errores 401/403, refresh con CSRF y los cinco endpoints GET.

Estado de UI-IA-01: COMPLETED.
