"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { inviteByEmail, queueInvitations } from "./importar/actions";

export type PatientListItem = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  lastAppointmentLabel: string | null;
  imported: boolean;
  activated: boolean;
  closed: boolean;
  // El terapeuta lo quitó de su lista (no se muestra salvo que pida verlos).
  hidden: boolean;
};

export type InviteCandidate = { id: string; name: string; email: string };

function initialsFrom(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

// Quita acentos y mayúsculas para que "jose" encuentre "José".
function norm(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function PatientsList({
  patients,
  inviteCandidates,
  alreadyInvited,
  therapistSlug = null,
  therapistName = "",
  tutorialUrl = null,
  importSlot = null,
}: {
  patients: PatientListItem[];
  inviteCandidates: InviteCandidate[];
  alreadyInvited: number;
  therapistSlug?: string | null;
  therapistName?: string;
  tutorialUrl?: string | null;
  // Botón "Importar pacientes de otra agenda"; sin pacientes vive dentro de la sección de importados.
  importSlot?: React.ReactNode;
}) {
  const empty = patients.length === 0;
  const [waName, setWaName] = useState("");
  const [waPhone, setWaPhone] = useState("");
  const [waMsg, setWaMsg] = useState<string | null>(null);

  // Abre WhatsApp con el mensaje listo (nada se guarda en Lemy). Lleva el enlace del terapeuta
  // y, si ya existe, el video tutorial. Teléfonos de 10 dígitos se toman como México (+52).
  function onWhatsAppInvite() {
    setWaMsg(null);
    if (!therapistSlug) return setWaMsg("Primero completa tu perfil para tener tu enlace público.");
    const digits = waPhone.replace(/\D/g, "");
    const full = digits.length === 10 ? `52${digits}` : digits.length === 12 && digits.startsWith("52") ? digits : "";
    if (!full) return setWaMsg("Escribe el teléfono a 10 dígitos (por ejemplo 5512345678).");
    const first = waName.trim().split(" ")[0];
    const text =
      `Hola${first ? ` ${first}` : ""}, soy ${therapistName || "tu terapeuta"}. Ya puedes agendar tu consulta conmigo en Lemy: ` +
      `https://lemy.mx/${therapistSlug}` +
      (tutorialUrl ? `\n\nAquí un video corto que te explica cómo hacerlo: ${tutorialUrl}` : "");
    window.open(`https://wa.me/${full}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }
  const [query, setQuery] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [manualName, setManualName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualMsg, setManualMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onManualInvite() {
    setBusy(true);
    setManualMsg(null);
    const res = await inviteByEmail({ name: manualName, email: manualEmail });
    setBusy(false);
    if (res.ok) {
      setManualMsg({ ok: true, text: `Listo: le enviamos la invitación para agendar contigo a ${manualEmail.trim()}.` });
      setManualName("");
      setManualEmail("");
    } else {
      setManualMsg({ ok: false, text: res.error });
    }
  }

  const [showHidden, setShowHidden] = useState(false);
  const hiddenCount = patients.filter((p) => p.hidden).length;
  const visible = useMemo(() => patients.filter((p) => (showHidden ? p.hidden : !p.hidden)), [patients, showHidden]);

  const filtered = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return visible;
    const qDigits = q.replace(/\D/g, "");
    return visible.filter((p) => {
      if (norm(p.fullName).includes(q)) return true;
      if (p.email && norm(p.email).includes(q)) return true;
      if (p.notes && norm(p.notes).includes(q)) return true;
      if (qDigits.length >= 3 && p.phone && p.phone.replace(/\D/g, "").includes(qDigits)) return true;
      return false;
    });
  }, [visible, query]);

  const pending = inviteCandidates.filter((c) => !sentIds.has(c.id));

  // Exporta a un CSV (se abre directo en Excel) lo que se ve en pantalla: toda
  // la lista, o solo los resultados si hay una búsqueda activa.
  function onExport() {
    const esc = (v: string | null | undefined) => `"${(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
    const header = ["Nombre", "Correo", "Teléfono", "Última cita", "Estado", "Notas privadas"];
    const lines = filtered.map((p) =>
      [
        p.fullName,
        p.email,
        p.phone,
        p.lastAppointmentLabel,
        p.closed ? "Cuenta eliminada" : p.imported ? (p.activated ? "Importado · cuenta activa" : "Importado · sin cuenta activa") : "Con cuenta en Lemy",
        p.notes,
      ]
        .map(esc)
        .join(",")
    );
    const csv = "﻿" + [header.map(esc).join(","), ...lines].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `mis-pacientes-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function onInvite() {
    setBusy(true);
    const ids = [...sel];
    const res = await queueInvitations(ids);
    setBusy(false);
    setSentIds((s) => new Set([...s, ...ids]));
    setSel(new Set());
    setMsg(
      `Listo: ${res.queued} invitación(es) en cola${res.skipped ? ` (${res.skipped} no se pudieron encolar)` : ""}. ` +
        "Las invitaciones podrían tardar un poco en ser enviadas."
    );
  }

  return (
    <div>
      {!empty && (
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, teléfono, correo o palabras de tus notas…"
          className="input-lemy min-w-[260px] flex-1"
        />
        <button
          type="button"
          onClick={() => setShowInvite((v) => !v)}
          className="cursor-pointer rounded-full border border-forest/30 px-4 py-1.5 text-[0.85rem] font-medium text-forest transition-all duration-150 hover:bg-forest/[0.06]"
        >
          Invitar a mis pacientes a Lemy
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={filtered.length === 0}
          className="cursor-pointer rounded-full border border-forest/30 px-4 py-1.5 text-[0.85rem] font-medium text-forest transition-all duration-150 hover:bg-forest/[0.06]"
        >
          {query.trim() ? `Exportar ${filtered.length} resultado(s)` : "Exportar lista"}
        </button>
      </div>
      )}

      {(empty || showInvite) && (
        <div className="mt-4 rounded-2xl border border-line bg-card p-5">
          {empty && <h2 className="font-display text-[1.25rem] text-forest">Invitar a mis pacientes a Lemy</h2>}
          <h2 className={`font-display text-[1.1rem] text-forest ${empty ? "mt-5 border-t border-line pt-5" : ""}`}>Invitar a un paciente por correo</h2>
          <p className="mt-1.5 text-[0.85rem] text-[#3E4B44]">
            Escribe su nombre y correo. Le llegará una invitación para agendar una sesión contigo, tenga o no cuenta en Lemy.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Nombre del paciente"
              className="input-lemy"
            />
            <input
              type="email"
              value={manualEmail}
              onChange={(e) => setManualEmail(e.target.value)}
              placeholder="Correo"
              className="input-lemy"
            />
            <Button type="button" variant="primary" disabled={busy || !manualName.trim() || !manualEmail.trim()} onClick={onManualInvite}>
              {busy ? "Enviando…" : "Invitar"}
            </Button>
          </div>
          {manualMsg && (
            <p className={`mt-3 rounded-xl px-3 py-2 text-[0.85rem] ${manualMsg.ok ? "bg-forest/[0.06] text-forest" : "bg-rose/10 text-rose-deep"}`}>
              {manualMsg.text}
            </p>
          )}

          <h2 className="mt-6 border-t border-line pt-5 font-display text-[1.1rem] text-forest">Invitar a un paciente por WhatsApp</h2>
          <p className="mt-1.5 text-[0.85rem] text-[#3E4B44]">
            Se abre WhatsApp con un mensaje listo que lleva tu enlace para agendar contigo{tutorialUrl ? " y el video tutorial" : ""}. Tú solo das enviar.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input value={waName} onChange={(e) => setWaName(e.target.value)} placeholder="Nombre del paciente (opcional)" className="input-lemy" />
            <input type="tel" value={waPhone} onChange={(e) => setWaPhone(e.target.value)} placeholder="WhatsApp a 10 dígitos" className="input-lemy" />
            <Button type="button" variant="primary" disabled={!waPhone.trim()} onClick={onWhatsAppInvite}>
              Abrir WhatsApp
            </Button>
          </div>
          {waMsg && <p className="mt-3 rounded-xl bg-rose/10 px-3 py-2 text-[0.85rem] text-rose-deep">{waMsg}</p>}

          <h2 className="mt-6 border-t border-line pt-5 font-display text-[1.1rem] text-forest">
            Invitar a mis pacientes importados
          </h2>
          <p className="mt-1.5 text-[0.85rem] text-[#3E4B44]">
            {empty
              ? "Trae a tus pacientes de otra agenda (AgendaPro, Doctoralia…) y después invítalos a todos de una vez desde aquí."
              : "Marca a quienes quieras invitar. Les llegará un correo para que creen su cuenta y puedan agendar contigo. Solo aparecen pacientes importados con correo, que no son menores de edad y a quienes aún no invitaste."}
          </p>
          {importSlot && <div className="mt-3">{importSlot}</div>}
          {alreadyInvited > 0 && (
            <p className="mt-1 text-[0.8rem] text-[#7C877F]">Ya invitaste a {alreadyInvited} paciente(s).</p>
          )}
          {empty ? null : pending.length === 0 ? (
            <p className="mt-3 text-[0.85rem] text-[#7C877F]">No tienes pacientes pendientes de invitar.</p>
          ) : (
            <>
              <div className="mt-3 flex gap-3 text-[0.8rem]">
                <button type="button" className="cursor-pointer underline" onClick={() => setSel(new Set(pending.map((c) => c.id)))}>
                  Todos
                </button>
                <button type="button" className="cursor-pointer underline" onClick={() => setSel(new Set())}>
                  Ninguno
                </button>
              </div>
              <ul className="mt-2 max-h-[320px] overflow-y-auto rounded-xl border border-line">
                {pending.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 border-b border-line/60 px-3 py-2 text-[0.85rem] last:border-0">
                    <input
                      type="checkbox"
                      checked={sel.has(c.id)}
                      onChange={(e) =>
                        setSel((s) => {
                          const next = new Set(s);
                          if (e.target.checked) next.add(c.id);
                          else next.delete(c.id);
                          return next;
                        })
                      }
                      className="h-4 w-4 cursor-pointer accent-forest"
                    />
                    <span className="text-forest">{c.name}</span>
                    <span className="text-[#8B978F]">{c.email}</span>
                  </li>
                ))}
              </ul>
              <Button type="button" variant="primary" className="mt-3" disabled={busy || sel.size === 0} onClick={onInvite}>
                {busy ? "Enviando…" : `Enviar invitación a ${sel.size} paciente(s)`}
              </Button>
            </>
          )}
          {msg && <p className="mt-3 rounded-xl bg-forest/[0.06] px-3 py-2 text-[0.85rem] text-forest">{msg}</p>}
        </div>
      )}

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowHidden((v) => !v)}
          className="mt-3 text-[0.8rem] text-[#7C877F] underline"
        >
          {showHidden ? "← Volver a mi lista" : `Ver pacientes quitados de mi lista (${hiddenCount})`}
        </button>
      )}
      {showHidden && <p className="mt-2 text-[0.82rem] text-[#7C877F]">Estos pacientes no aparecen en tu lista. Abre su ficha para restaurarlos.</p>}

      {query.trim() && (
        <p className="mt-3 text-[0.82rem] text-[#7C877F]">
          {filtered.length} resultado(s) de {visible.length}.
        </p>
      )}

      {filtered.length === 0 ? (
        query.trim() ? <p className="mt-6 text-[0.95rem] text-[#3E4B44]">No encontramos pacientes con esa búsqueda.</p> : null
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filtered.map((p, i) => (
            <Link
              key={p.id}
              href={`/dashboard/pacientes/${p.id}`}
              className={`signature-corner flex items-center gap-4 rounded-[22px] border border-line bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-signature)] ${
                p.closed ? "opacity-75" : ""
              }`}
            >
              <div
                className="flex h-11 w-11 flex-none items-center justify-center rounded-full font-display text-[0.95rem] font-semibold text-white"
                style={{
                  background: p.closed
                    ? "linear-gradient(135deg,#9AA39D,#7C877F)"
                    : i % 3 === 0
                      ? "linear-gradient(135deg,#3E6B54,var(--forest))"
                      : i % 3 === 1
                        ? "linear-gradient(135deg,var(--rose),var(--rose-deep))"
                        : "linear-gradient(135deg,#B99433,#8E7124)",
                }}
              >
                {initialsFrom(p.fullName)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-forest">{p.fullName}</p>
                <p className="text-[0.8rem] text-[#7C877F]">
                  {p.lastAppointmentLabel ? `Última cita: ${p.lastAppointmentLabel}` : "Sin citas confirmadas"}
                  {p.imported && !p.closed && (
                    <span className="text-[#8B978F]">
                      {" · "}
                      Importado · {p.activated ? "cuenta activa" : "sin cuenta activa"}
                    </span>
                  )}
                </p>
              </div>
              <span className="flex-none text-[0.82rem] font-semibold text-rose-deep">Ver ficha →</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
