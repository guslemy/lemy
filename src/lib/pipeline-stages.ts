// Etapas y tipos del pipeline de terapeutas (sin código de servidor: lo usa el panel de cliente).
// Detalle de cada etapa: ver lib/pipeline.ts.

export const STAGES = [
  { key: "registrado", label: "Registrado" },
  { key: "onboarding", label: "Onboarding" },
  { key: "documentos", label: "Documentos y revisión" },
  { key: "verificado", label: "Verificado" },
  { key: "listo", label: "Listo para citas" },
  { key: "activado", label: "Activado" },
  { key: "prueba", label: "Suscrito en prueba" },
  { key: "cliente", label: "Cliente activo" },
  { key: "retenido", label: "Retenido" },
  { key: "salida", label: "Salida" },
] as const;
export type StageKey = (typeof STAGES)[number]["key"];
export const STAGE_LABEL: Record<string, string> = Object.fromEntries(STAGES.map((s) => [s.key, s.label]));

export type PipelineRow = {
  id: string;
  name: string;
  stage: StageKey;
  since: string; // desde cuándo está en esta etapa
  daysInStage: number;
  stuck: string | null; // motivo si está atorado
  atRisk: string | null; // clientes en riesgo
  missing: string | null; // qué le falta para avanzar
  ambassador: boolean;
  resurrected: boolean;
  exitReason: string | null;
  abandonedAt: StageKey | null; // en Salida: la etapa más avanzada que alcanzó
  plan: string; // base | plus | sin plan
  origin: string;
  createdAt: string;
};

export type PipelineSummary = {
  generatedAt: string;
  // Cuentas de terapeuta vacías que usaron Lemy como paciente: fuera del embudo, por revisar.
  ambiguous: { id: string; name: string; patientAppointments: number; createdAt: string }[];
  exitsByStage: { stage: StageKey; n: number }[];
  rows: PipelineRow[];
  counts: Record<string, number>;
  reached: { label: string; n: number }[]; // cuántos han llegado al menos a cada paso
  medianDays: Record<string, number | null>;
  kpis: {
    newRegistrations: { cur: number; prev: number };
    verifiedIn7: { done: number; of: number };
    activatedIn14: { done: number; of: number };
    trialToPaid: { done: number; of: number };
    activeClients: number;
    stuck: number;
    atRisk: number;
    ambassadors: number;
    resurrections30: number;
    exits30: { total: number; byReason: { reason: string; n: number }[] };
  };
  origins: string[];
};

