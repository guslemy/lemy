"use client";

import { useState, useTransition } from "react";
import { recoverAppointment } from "@/app/dashboard/admin/recover-appointment";

// Formulario de la pestaña Comunicaciones: recupera una cita confirmada sin evento de Google.
export function AdminRecoverAppointment() {
  const [id, setId] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="mb-6 rounded-2xl border border-line bg-card px-5 py-4">
      <p className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Recuperar una cita</p>
      <p className="mt-1 text-[0.82rem] text-[#5A665F]">
        Para una cita confirmada que no quedó en Google Calendar: crea el evento con Meet y manda al paciente y al terapeuta los
        avisos de confirmación normales. Pega el ID completo de la cita.
      </p>
      <form
        className="mt-3 flex flex-wrap gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirm("Esto manda correos de confirmación al paciente y al terapeuta. ¿Continuar?")) return;
          start(async () => {
            const r = await recoverAppointment(id);
            setMsg({ ok: r.ok, text: r.message });
          });
        }}
      >
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="ID de la cita (xxxxxxxx-xxxx-…)" className="input-lemy min-w-[260px] flex-1" />
        <button type="submit" disabled={pending || !id.trim()} className="cursor-pointer rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-sage-white hover:bg-forest-deep disabled:opacity-50">
          {pending ? "Procesando…" : "Recuperar"}
        </button>
      </form>
      {msg && <p className={`mt-3 text-[0.85rem] ${msg.ok ? "text-forest" : "text-rose-deep"}`}>{msg.text}</p>}
    </div>
  );
}
