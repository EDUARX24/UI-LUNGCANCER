import { z } from "zod";
import { getTodayLocalIsoDate } from "@/features/patient/schemas/patient.schemas";

export const studyCreateSchema = z.object({
  patient_id: z.string().uuid("Selecciona un paciente autorizado."),
  title: z.string().trim().min(1, "Ingresa un título.").max(120, "Máximo 120 caracteres."),
  study_date: z.union([z.literal(""), z.string().date("Ingresa una fecha válida.")])
    .refine((value) => value === "" || value <= getTodayLocalIsoDate(), "La fecha del estudio no puede ser futura."),
});

export type StudyCreateValues = z.infer<typeof studyCreateSchema>;

export const studyUpdateSchema = z.object({
  title: studyCreateSchema.shape.title,
  study_date: z.union([z.literal(""), z.string().date("Ingresa una fecha válida.")]),
});

export type StudyUpdateValues = z.infer<typeof studyUpdateSchema>;
