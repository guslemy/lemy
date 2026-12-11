import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { connectStripeAccount, syncStripeConnectStatus, updatePaymentMethods } from "@/app/dashboard/pagos/actions";
import { hasGestionaPlan } from "@/lib/plan-features";
import { TherapistCardPayments } from "@/components/dashboard-tabs/therapist-card-payments";

// Estado de la cuenta de Stripe Connect del terapeuta — de aquí depende si
// puede cobrar sus sesiones con tarjeta a través de Lemy (ver /[slug]: sin
// esto conectado, el paciente igual puede agendar, solo que el pago se
// acuerda en efectivo o por su cuenta con el terapeuta). El pago con tarjeta
// es directo a la cuenta del terapeuta (Direct charge), Lemy solo se queda
// con una comisión (application_fee_amount) — el terapeuta es quien
// factura/reporta ante el SAT, no nosotros.
export type PagosTabParams = {
  pagos_return?: string;
  pagos_error_metodos?: string;
  pagos_metodos_guardados?: string;
  pagos_error_plan?: string;
};

export async function TherapistPagosTab({ params }: { params: PagosTabParams }) {
  const {
    pagos_return: justReturned,
    pagos_error_metodos: error_metodos,
    pagos_metodos_guardados: metodos_guardados,
    pagos_error_plan: error_plan,
  } = params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (justReturned === "1") {
    await syncStripeConnectStatus();
  }

  const { data: therapist } = await supabase
    .from("therapists")
    .select(
      "stripe_connect_account_id, stripe_connect_charges_enabled, stripe_connect_details_submitted, accepts_card_payment, accepts_cash_payment, subscription_plan, subscription_status"
    )
    .eq("id", user.id)
    .maybeSingle();

  const chargesEnabled = Boolean(therapist?.stripe_connect_charges_enabled);
  const detailsSubmitted = Boolean(therapist?.stripe_connect_details_submitted);
  const hasAccount = Boolean(therapist?.stripe_connect_account_id);
  // Cobro con tarjeta a través de Lemy es exclusivo del plan Gestiona — ver
  // lib/plan-features.ts. Empieza solo puede acordar el pago en efectivo.
  const isGestiona = hasGestionaPlan(therapist?.subscription_plan, therapist?.subscription_status);
  const acceptsCard = isGestiona && therapist?.accepts_card_payment !== false;
  const acceptsCash = therapist?.accepts_cash_payment !== false;

  const statusLabel = chargesEnabled
    ? "Conectado"
    : hasAccount && detailsSubmitted
      ? "En revisión por Stripe"
      : hasAccount
        ? "Onboarding sin terminar"
        : "No conectado";

  const statusColor = chargesEnabled
    ? "border-forest/30 bg-forest/[0.06] text-forest"
    : "border-rose-deep/30 bg-rose/10 text-rose-deep";

  return (
    <div>
      <p className="mt-3 text-[0.95rem] text-[#3E4B44]">
        Cuando un paciente reserva contigo, paga la consulta directo en tu cuenta de Stripe. Lemy
        retiene $10 + 4 % de cada cargo con tarjeta (incluye la comisión de Stripe); el resto es para
        ti, y tú eres quien factura. Más detalles en los{" "}
        <a href="/terminos" className="underline">Términos y condiciones</a>.
      </p>

      {!isGestiona && (
        <div className="mt-6 rounded-2xl border border-rose-deep/30 bg-rose/10 px-5 py-4 text-[0.9rem] text-rose-deep">
          Cobrar con tarjeta a través de Lemy es un beneficio del plan <strong>Gestiona</strong>.
          Con tu plan actual tus pacientes solo pueden pagarte en efectivo o acordado directo
          contigo. Cambia de plan desde la pestaña Suscripción para activarlo.
        </div>
      )}

      {error_plan === "1" && (
        <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-4 py-2.5 text-[0.85rem] text-rose-deep">
          Eso es exclusivo del plan Gestiona — cambia de plan primero.
        </p>
      )}

      {isGestiona && (
        <div className={`mt-6 rounded-2xl border px-5 py-4 text-[0.9rem] ${statusColor}`}>
          Estado: <strong>{statusLabel}</strong>
          {!chargesEnabled && (
            <p className="mt-1 text-[0.85rem]">
              Puedes seguir recibiendo citas sin esto — tus pacientes verán en tu página que el pago se
              acuerda directamente contigo (por ejemplo, en efectivo). Conecta tu cuenta cuando quieras
              empezar a cobrar con tarjeta a través de Lemy.
            </p>
          )}
        </div>
      )}

      <TherapistCardPayments therapistId={user.id} />

      <div className="mt-6 rounded-2xl border border-line bg-card p-6">
        <h2 className="mb-1 font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">
          Métodos de pago que aceptas
        </h2>
        <p className="mb-4 text-[0.85rem] text-[#7C877F]">
          Tus pacientes verán estas opciones al reservar. Marcar &quot;tarjeta&quot; no cobra nada
          todavía — solo aparece disponible de verdad una vez que termines de conectar tu cuenta
          de Stripe abajo.
        </p>

        {metodos_guardados === "1" && (
          <p className="mb-4 rounded-2xl border border-line bg-forest/[0.06] px-4 py-2.5 text-[0.85rem] text-forest">
            Guardado.
          </p>
        )}
        {error_metodos === "1" && (
          <p className="mb-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-4 py-2.5 text-[0.85rem] text-rose-deep">
            Necesitas dejar marcado al menos un método de pago.
          </p>
        )}

        <form action={updatePaymentMethods} className="space-y-3">
          <label
            className={`flex items-center gap-2.5 text-[0.9rem] ${isGestiona ? "text-[#3E4B44]" : "text-[#B7BFB9]"}`}
          >
            <input
              type="checkbox"
              name="accepts_card_payment"
              defaultChecked={acceptsCard}
              disabled={!isGestiona}
              className="h-4 w-4 rounded border-line accent-forest disabled:cursor-not-allowed"
            />
            Tarjeta (a través de Lemy){!isGestiona && " — solo plan Gestiona"}
          </label>
          <label className="flex items-center gap-2.5 text-[0.9rem] text-[#3E4B44]">
            <input
              type="checkbox"
              name="accepts_cash_payment"
              defaultChecked={acceptsCash}
              className="h-4 w-4 rounded border-line accent-forest"
            />
            Efectivo / acordado directo con el paciente
          </label>
          <Button type="submit" variant="ghost" className="mt-1">
            Guardar métodos de pago
          </Button>
        </form>
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-card p-6">
        <form action={connectStripeAccount}>
          <Button type="submit" variant="primary" className="w-full" disabled={!isGestiona}>
            {hasAccount ? "Continuar / actualizar mi información" : "Conectar cuenta de Stripe"}
          </Button>
        </form>
        <p className="mt-3 text-[0.8rem] text-[#7C877F]">
          Te va a pedir tus datos fiscales y una cuenta bancaria a donde depositar — lo hace Stripe
          directamente, Lemy nunca ve esos datos.
        </p>
      </div>
    </div>
  );
}
