import { RADIOLOGY_ROUTES, type RadiologyReservedSectionId } from "../config/radiologyNavigation";

export interface RadiologySectionSlotMock {
  id: string;
  label: string;
  detail: string;
}

export interface RadiologySectionBlueprintMock {
  isMock: true;
  sectionId: RadiologyReservedSectionId;
  badgeText: string;
  plannedPhase: string;
  title: string;
  subtitle: string;
  backendDependency: string;
  reservedActionLabel?: string;
  reservedActionTo?: string;
  structuralSlots: readonly RadiologySectionSlotMock[];
}

export const RADIOLOGY_PORTAL_MOCK_BANNER =
  "MOCK // ARQUITECTURA VISUAL (UI-RAD-01): Estructura base de navegación sin endpoints DICOM, evaluaciones ni inferencia IA activos.";

/**
 * Local MOCK structural blueprints for radiology sections pending backend endpoints.
 * Intentionally avoids simulated patient records, fake CT identifiers, or fabricated AI outputs.
 */
export const RADIOLOGY_SECTION_BLUEPRINTS_MOCK: Record<
  RadiologyReservedSectionId,
  RadiologySectionBlueprintMock
> = {
  studies: {
    isMock: true,
    sectionId: "studies",
    badgeText: "MÓDULO BASE · UI-RAD-02",
    plannedPhase: "UI-RAD-02",
    title: "Estudios Radiológicos",
    subtitle:
      "Contenedor base para el listado y filtrado de estudios tomográficos (TC) asignados al radiólogo.",
    backendDependency:
      "Requiere publicación de endpoints de estudios DICOM en FastAPI antes de habilitar consultas reales.",
    reservedActionLabel: "Ir a reserva de Visor DICOM",
    reservedActionTo: RADIOLOGY_ROUTES.dicomViewer,
    structuralSlots: [
      {
        id: "mock-studies-filter",
        label: "Barra de filtros clínicos (MOCK)",
        detail: "Búsqueda por identificador de estudio, modalidad TC y estado de lectura.",
      },
      {
        id: "mock-studies-queue",
        label: "Tabla / tarjetas de bandeja de trabajo (MOCK)",
        detail: "Columnas reservadas: Estudio, Fecha de adquisición, Prioridad y Estado.",
      },
      {
        id: "mock-studies-viewer-link",
        label: "Enlace contextual al Visor DICOM (MOCK)",
        detail: "Apertura de estudio en la ruta reservada /radiologist/dicom-viewer.",
      },
    ],
  },
  evaluations: {
    isMock: true,
    sectionId: "evaluations",
    badgeText: "MÓDULO BASE · UI-RAD-03",
    plannedPhase: "UI-RAD-03",
    title: "Evaluaciones Radiológicas",
    subtitle:
      "Contenedor base para registro de hallazgos pulmonares, observaciones médicas y cierre de evaluación.",
    backendDependency:
      "Requiere endpoints de evaluaciones radiológicas en FastAPI para persistencia y firma clínica.",
    reservedActionLabel: "Ir a reserva de Validación IA",
    reservedActionTo: RADIOLOGY_ROUTES.aiValidation,
    structuralSlots: [
      {
        id: "mock-eval-pending",
        label: "Evaluaciones en curso (MOCK)",
        detail: "Espacio reservado para borradores y lecturas pendientes de confirmación médica.",
      },
      {
        id: "mock-eval-findings",
        label: "Formulario de hallazgos estructurados (MOCK)",
        detail: "Sección reservada para localización anatómica, criterios clínicos y notas.",
      },
      {
        id: "mock-eval-ai-assist",
        label: "Integración con Validación IA (MOCK)",
        detail: "Vinculación futura con la ruta reservada /radiologist/ai-validation.",
      },
    ],
  },
  history: {
    isMock: true,
    sectionId: "history",
    badgeText: "MÓDULO BASE · UI-RAD-03",
    plannedPhase: "UI-RAD-03",
    title: "Historial de Evaluaciones",
    subtitle:
      "Contenedor base para consulta cronológica de estudios revisados e informes radiológicos emitidos.",
    backendDependency:
      "Requiere historial de estudios y evaluaciones radiológicas en el backend FastAPI.",
    structuralSlots: [
      {
        id: "mock-history-timeline",
        label: "Línea temporal de lecturas (MOCK)",
        detail: "Filtro por rango de fechas, estado de dictamen y trazabilidad del especialista.",
      },
      {
        id: "mock-history-audit",
        label: "Resumen de verificación (MOCK)",
        detail: "Consulta de fecha de validación y referencia de estudio asociado.",
      },
    ],
  },
  "dicom-viewer": {
    isMock: true,
    sectionId: "dicom-viewer",
    badgeText: "NAVEGACIÓN RESERVADA",
    plannedPhase: "UI-RAD-04",
    title: "Visor DICOM (Reservado)",
    subtitle:
      "Ruta reservada para el espacio de trabajo de visualización de series tomográficas y cortes axiales.",
    backendDependency:
      "Almacenamiento DICOM y streaming de series aún no implementados ni habilitados en el backend.",
    reservedActionLabel: "Volver a Estudios",
    reservedActionTo: RADIOLOGY_ROUTES.studies,
    structuralSlots: [
      {
        id: "mock-dicom-canvas",
        label: "Lienzo de visualización multicorte (MOCK)",
        detail: "Viewport Dark-Field reservado para cortes axiales, ventana pulmonar y zoom.",
      },
      {
        id: "mock-dicom-series",
        label: "Panel lateral de series (MOCK)",
        detail: "Selector reservado para series del estudio y metadatos DICOM técnicos.",
      },
    ],
  },
  "ai-validation": {
    isMock: true,
    sectionId: "ai-validation",
    badgeText: "NAVEGACIÓN RESERVADA",
    plannedPhase: "UI-RAD-05",
    title: "Validación IA (Reservado)",
    subtitle:
      "Ruta reservada para contrastar y validar clínicamente propuestas de segmentación pulmonar asistida por IA.",
    backendDependency:
      "El modelo de segmentación U-Net y sus endpoints de inferencia todavía no están listos.",
    reservedActionLabel: "Volver a Evaluaciones",
    reservedActionTo: RADIOLOGY_ROUTES.evaluations,
    structuralSlots: [
      {
        id: "mock-ai-overlay",
        label: "Comparador de máscara de segmentación (MOCK)",
        detail: "Espacio reservado para superposición visual controlada por el radiólogo.",
      },
      {
        id: "mock-ai-decision",
        label: "Acciones de aceptación o corrección clínica (MOCK)",
        detail: "Flujo reservado para validar o descartar hallazgos sugeridos antes del dictamen.",
      },
    ],
  },
};
