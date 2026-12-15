"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { convertToPatient } from "@/app/dashboard/admin/convert-patient";

// Botón "Convertir a paciente" (Admin). Solo funciona si el perfil de terapeuta está vacío.
export function AdminConvertToPatient({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  const run = () => {
    if (!window.confirm(`¿Convertir a ${name || "esta persona"} en paciente?\n\nSe borra su perfil de terapeuta (está vacío) y conserva sus citas como paciente.`)) return;
    start(async () => {
      const r = await convertToPatient(id);
      setMsg(r.message);
      if (r.ok) router.refresh();
    });
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="cursor-pointer rounded-full border border-forest/30 px-3 py-1 text-[0.78rem] font-medium text-forest hover:bg-forest/[0.06] disabled:opacity-50"
      >
        {pending ? "Convirtiendo…" : "Convertir a paciente"}
      </button>
      {msg && <span className="text-[0.75rem] text-[#5A665F]">{msg}</span>}
    </span>
  );
}
