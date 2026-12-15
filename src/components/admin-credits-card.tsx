import { listCreditsForTherapist } from "@/lib/lemy-credits";
import { AdminAssignCredit, AdminCancelCredit } from "@/components/admin-credits-form";

// Sección "Créditos Lemy" de la ficha de un terapeuta (pestaña Usuarios del admin).

const TZ = "America/Mexico_City";
const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-MX", { dateStyle: "medium", timeZone: TZ }) : "—";
const money = (cents: number) => `$${(cents / 100).toLocaleString("es-MX", { maximumFractionDigits: 2 })}`;

const STATUS_LABEL: Record<string, string> = {
  active: "Vigente",
  exhausted: "Usado",
  expired: "Vencido",
  cancelled: "Cancelado",
};

export async function AdminCreditsCard({ therapistId }: { therapistId: string }) {
  const credits = await listCreditsForTherapist(therapistId);
  const balance = (credits ?? []).filter((c) => c.status === "active").reduce((s, c) => s + c.remaining_cents, 0);

  return (
    <section className="rounded-2xl border border-line bg-card p-5">
      <h3 className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">Créditos Lemy</h3>
      <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {credits === null ? (
          <p className="text-[0.85rem] text-[#5A665F] sm:col-span-2">— (falta correr la migración 0070)</p>
        ) : (
          <>
            <div>
              <p className="text-[0.72rem] text-[#8B978F]">Saldo vigente</p>
              <p className="text-[1.1rem] font-medium text-forest">{money(balance)}</p>
              <p className="text-[0.75rem] text-[#8B978F]">Se descuenta solo en su siguiente cobro de suscripción.</p>
            </div>
            <AdminAssignCredit therapistId={therapistId} />
            {credits.length > 0 && (
              <ul className="space-y-2 sm:col-span-2">
                {credits.map((c) => (
                  <li key={c.id} className="rounded-xl border border-line bg-sage-white px-4 py-2.5 text-[0.85rem] text-[#3E4B44]">
                    <p className="font-medium text-forest">
                      {money(c.amount_cents)} · {STATUS_LABEL[c.status] ?? c.status}
                      {c.status === "active" && c.remaining_cents < c.amount_cents && ` (quedan ${money(c.remaining_cents)})`}
                    </p>
                    <p className="mt-0.5 text-[0.8rem] text-[#5A665F]">
                      {c.reason} · Asignado el {fmtDate(c.created_at)} ·{" "}
                      {c.status === "active" ? `Vence el ${fmtDate(c.expires_at)}` : `Cerrado el ${fmtDate(c.closed_at)}`}
                      {c.close_note ? ` · ${c.close_note}` : ""}
                    </p>
                    {c.status === "active" && (
                      <div className="mt-1">
                        <AdminCancelCredit creditId={c.id} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
