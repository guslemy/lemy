"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignLemyCredit, cancelLemyCredit } from "@/app/dashboard/admin/credits";

const inputCls = "rounded-full border border-forest/30 bg-white px-3 py-1.5 text-[0.85rem] text-forest";
const btnCls =
  "cursor-pointer rounded-full border border-forest/30 px-4 py-1.5 text-[0.8rem] font-medium text-forest hover:bg-forest/[0.06] disabled:cursor-not-allowed disabled:opacity-50";

export function AdminAssignCredit({ therapistId }: { therapistId: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    const n = Number(amount);
    if (!n || n <= 0) return setMsg({ ok: false, text: "Escribe un monto válido." });
    if (!window.confirm(`¿Asignar un crédito de $${n} a este terapeuta?\n\nMotivo: ${reason || "(sin motivo)"}\n\nSe descontará solo en su siguiente cobro y vence en 3 meses.`)) return;
    start(async () => {
      const r = await assignLemyCredit(therapistId, n, reason);
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) {
        setAmount("");
        setReason("");
        router.refresh();
      }
    });
  };

  return (
    <div className="sm:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.85rem] text-[#5A665F]">$</span>
        <input
          type="number"
          min={1}
          max={5000}
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Monto (MXN)"
          className={`${inputCls} w-36`}
        />
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Motivo (promoción, compensación…)"
          maxLength={200}
          className={`${inputCls} min-w-[16rem] flex-1`}
        />
        <button type="button" onClick={submit} disabled={pending || !amount || reason.trim().length < 3} className={btnCls}>
          {pending ? "Asignando…" : "Asignar crédito"}
        </button>
      </div>
      {msg && <p className={`mt-2 text-[0.8rem] ${msg.ok ? "text-forest" : "text-rose-deep"}`}>{msg.text}</p>}
    </div>
  );
}

export function AdminCancelCredit({ creditId }: { creditId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  const cancel = () => {
    const note = window.prompt("¿Por qué se cancela este crédito? (opcional)\n\nSe retirará del saldo del terapeuta lo que no haya usado.");
    if (note === null) return;
    start(async () => {
      const r = await cancelLemyCredit(creditId, note);
      setMsg(r.message);
      if (r.ok) router.refresh();
    });
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={cancel} disabled={pending} className="cursor-pointer text-[0.78rem] text-rose-deep underline disabled:opacity-50">
        {pending ? "Cancelando…" : "Cancelar crédito"}
      </button>
      {msg && <span className="text-[0.75rem] text-[#5A665F]">{msg}</span>}
    </span>
  );
}
