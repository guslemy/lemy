import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { getClinicalProfile, getClinicalHistory, listSessionNotes, listEvaluations } from "@/lib/clinical-record";

// Exportación completa de los expedientes de UN terapeuta a Excel (un archivo, 5 hojas):
// Pacientes, Historia clínica, Citas, Notas de sesión y Evaluaciones.
// `db` es el cliente con permiso para leer los expedientes de ese terapeuta (el propio terapeuta,
// o el cliente de servicio cuando lo pide el admin con motivo documentado).
// El descifrado ocurre aquí, en el servidor; el archivo no se guarda en ningún lado.
const fecha = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short" }) : "";

function sheet(wb: ExcelJS.Workbook, name: string, headers: string[], widths: number[]) {
  const ws = wb.addWorksheet(name);
  ws.columns = headers.map((h, i) => ({ header: h, key: String(i), width: widths[i] ?? 20 }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return ws;
}

export async function buildRecordsWorkbook(db: SupabaseClient, therapistId: string): Promise<{ buffer: Buffer; patients: number }> {
  const service = createServiceClient();

  const [{ data: appts }, { data: imported }, { data: th }] = await Promise.all([
    db.from("appointments").select("patient_id, scheduled_at, duration_min, status, modality, price, payment_status").eq("therapist_id", therapistId).order("scheduled_at"),
    db.from("therapist_patients").select("patient_id").eq("therapist_id", therapistId),
    service.from("therapists").select("display_name").eq("id", therapistId).maybeSingle(),
  ]);

  const ids = Array.from(
    new Set([...(appts ?? []).map((a) => a.patient_id as string), ...(imported ?? []).map((r) => r.patient_id as string)])
  );
  const { data: profs } = ids.length
    ? await service.from("profiles").select("id, full_name, phone").in("id", ids)
    : { data: [] as { id: string; full_name: string | null; phone: string | null }[] };
  const profById = new Map((profs ?? []).map((p) => [p.id as string, p]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "Lemy";
  wb.created = new Date();
  const wsP = sheet(wb, "Pacientes", ["Nombre", "Fecha de nacimiento", "Teléfono", "Correo", "Ocupación", "Cómo llegó", "Dirección", "Contacto de emergencia", "Relación", "Teléfono de emergencia"], [28, 16, 16, 28, 20, 20, 30, 24, 16, 18]);
  const wsH = sheet(wb, "Historia clínica", ["Paciente", "Campo", "Contenido"], [28, 40, 100]);
  const wsC = sheet(wb, "Citas", ["Paciente", "Fecha y hora (CDMX)", "Duración (min)", "Estado", "Modalidad", "Precio", "Pago"], [28, 20, 14, 16, 14, 10, 14]);
  const wsN = sheet(wb, "Notas de sesión", ["Paciente", "Sesión", "Fecha", "Estado", "Riesgo", "Enfoque", "Foco", "Observaciones", "Intervenciones", "Acuerdos", "Otros campos", "Notas complementarias"], [28, 9, 18, 10, 12, 16, 30, 60, 40, 40, 40, 40]);
  const wsE = sheet(wb, "Evaluaciones", ["Paciente", "Instrumento", "Fecha", "Puntaje", "Interpretación"], [28, 24, 18, 14, 80]);
  for (const ws of [wsH, wsN, wsE]) ws.eachRow(() => undefined);

  for (const pid of ids) {
    const [cp, hist, notes, evals] = await Promise.all([
      getClinicalProfile(db, therapistId, pid),
      getClinicalHistory(db, therapistId, pid),
      listSessionNotes(db, therapistId, pid),
      listEvaluations(db, therapistId, pid),
    ]);
    const name = cp?.fullName || (profById.get(pid)?.full_name as string | null | undefined) || "Paciente";

    wsP.addRow([name, cp?.birthDate ?? "", cp?.phone ?? (profById.get(pid)?.phone as string | null) ?? "", cp?.email ?? "", cp?.occupation ?? "", cp?.referralSource ?? "", cp?.address ?? "", cp?.emergencyContactName ?? "", cp?.emergencyContactRelationship ?? "", cp?.emergencyContactPhone ?? ""]);

    for (const [campo, valor] of Object.entries(hist?.content ?? {})) {
      if (valor) wsH.addRow([name, campo, typeof valor === "string" ? valor : JSON.stringify(valor)]);
    }
    for (const a of (appts ?? []).filter((x) => x.patient_id === pid)) {
      wsC.addRow([name, fecha(a.scheduled_at as string), a.duration_min, a.status, a.modality, a.price, a.payment_status]);
    }
    for (const n of notes) {
      const c = n.content;
      wsN.addRow([
        name,
        n.sessionNumber,
        fecha(n.createdAtIso),
        n.status === "final" ? "Final" : "Borrador",
        n.riskLevel,
        n.enfoqueFamilia ?? "",
        c?.foco ?? "",
        n.decryptFailed ? "[No se pudo descifrar esta nota]" : c?.observaciones ?? "",
        c?.intervenciones ?? "",
        c?.acuerdos ?? "",
        (c?.camposDinamicos ?? []).map((f) => `${f.nombre}: ${f.valor}`).join("\n"),
        (c?.addenda ?? []).map((a) => `(${fecha(a.fechaIso)}, ${a.autor}) ${a.texto}`).join("\n"),
      ]);
    }
    for (const e of evals) {
      wsE.addRow([name, e.instrumento, fecha(e.fechaIso), e.content?.puntaje ?? "", e.content?.interpretacion ?? ""]);
    }
  }
  for (const ws of [wsH, wsN, wsE]) {
    ws.eachRow((row) => row.eachCell((cell) => (cell.alignment = { wrapText: true, vertical: "top" })));
  }

  const info = wb.addWorksheet("Información");
  info.addRow(["Exportación de expedientes — Lemy"]);
  info.addRow(["Terapeuta", (th?.display_name as string | undefined) ?? ""]);
  info.addRow(["Fecha de exportación", fecha(new Date().toISOString())]);
  info.addRow(["Pacientes", ids.length]);
  info.addRow(["Aviso", "Este archivo contiene datos clínicos sensibles. Guárdalo en un lugar seguro; eres responsable de su resguardo (NOM-004-SSA3-2012)."]);
  info.getColumn(1).width = 28;
  info.getColumn(2).width = 100;
  info.getRow(1).font = { bold: true };

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return { buffer, patients: ids.length };
}

export const EXPORT_HEADERS = (name: string) => ({
  "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "Content-Disposition": `attachment; filename="${name}"`,
  "Cache-Control": "no-store",
});
