"use client";

import { useState } from "react";
import { CANCEL_REASONS } from "@/lib/cancel-reasons";

// Encuesta de salida: una sola pregunta, opcional. El campo de texto solo
// aparece si elige "Otro".
export function CancelSurveyFields() {
  const [reason, setReason] = useState("");
  return (
    <>
      <select
        name="reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="input-lemy text-[#5A665F]"
      >
        <option value="">¿Por qué cancelas? (opcional)</option>
        {CANCEL_REASONS.map((r) => (
          <option key={r.key} value={r.key}>
            {r.label}
          </option>
        ))}
      </select>
      {reason === "otro" && (
        <textarea
          name="comment"
          rows={3}
          maxLength={1000}
          placeholder="Cuéntanos qué pasó (opcional)"
          className="input-lemy"
        />
      )}
    </>
  );
}
