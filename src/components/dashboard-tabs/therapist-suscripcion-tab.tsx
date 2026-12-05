import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import {
  createSubscriptionCheckout,
  openBillingPortal,
  cancelMySubscription,
  resumeMySubscription,
  changeMyPlan,
} from "@/app/dashboard/suscripcion/actions";
import { getScheduledCancellation } from "@/lib/subscription-control";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PLAN_FEATURES_BASE, PLAN_FEATURES_PLUS } from "@/lib/plan-features";
import { PlanFeatureItem } from "@/components/plan-feature-item";

// Estado de la suscripción del terapeuta: prueba gratis, activa, vencida, o
// sin empezar. El botón de cada plan dispara un Checkout real de Stripe.
//
// Nombres de cara al usuario. El identificador interno ("base"/"plus") no
// cambia — vive en Stripe metadata y en therapists.subscription_plan — solo
// la etiqueta que se muestra en pantalla.
const PLAN_LABELS: Record<string, string> = {
  base: "Empieza",
  plus: "Gestiona",
};

export type SuscripcionTabParams = {
  sus_ok?: string;
  sus_cancelado?: string;
  sus_error?: string;
};

export async function TherapistSuscripcionTab({ params }: { params: SuscripcionTabParams }) {
  const { sus_ok: ok, sus_cancelado: cancelado, sus_error: error } = params;
  const sinSuscripcion = error === "sin_suscripcion";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: therapist } = await supabase
    .from("therapists")
    .select(
      "trial_ends_at, is_founding_member, subscription_status, subscription_plan, stripe_billing_customer_id, stripe_billing_subscription_id"
    )
    .eq("id", user.id)
    .maybeSingle();

  // ¿Ya pidió cancelar? (queda activa hasta el final del periodo pagado)
  const cancelEndLabel =
    therapist?.subscription_status === "active" && therapist.stripe_billing_subscription_id
      ? await getScheduledCancellation(therapist.stripe_billing_subscription_id as string)
      : null;

  // Componente de servidor: se ejecuta una sola vez por request, no hay
  // re-render en el que Date.now() pueda dar un resultado inconsistente.
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();
  const trialEndsAt = therapist?.trial_ends_at ? new Date(therapist.trial_ends_at) : null;
  const trialActive = trialEndsAt ? trialEndsAt.getTime() > nowMs : false;
  const trialDaysLeft = trialActive
    ? Math.ceil((trialEndsAt!.getTime() - nowMs) / (24 * 60 * 60 * 1000))
    : 0;
  const subscriptionActive = therapist?.subscription_status === "active";

  return (
    <div>
      {ok === "1" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Listo, tu suscripción quedó activa.
        </p>
      )}
      {ok === "baja" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Listo, cancelamos tu suscripción. Conservas tu plan hasta el final del periodo que ya pagaste y no se te volverá a
          cobrar. Te enviamos un correo de confirmación.
        </p>
      )}
      {ok === "plan" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Listo, cambiamos tu plan. La diferencia se ajusta en tu siguiente cobro.
        </p>
      )}
      {ok === "reanudada" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Listo, tu suscripción sigue activa y se renovará con normalidad.
        </p>
      )}
      {cancelado === "1" && (
        <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
          No se completó el pago. Puedes intentar de nuevo cuando quieras.
        </p>
      )}
      {error === "1" && (
        <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
          Algo no salió bien con Stripe, intenta de nuevo.
        </p>
      )}
      {error === "motivo" && (
        <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
          Elige un motivo para poder cancelar — nos ayuda a mejorar.
        </p>
      )}
      {sinSuscripcion && (
        <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
          Todavía no tienes una suscripción que gestionar — elige un plan primero.
        </p>
      )}

      {therapist?.stripe_billing_customer_id && (
        <details className="mt-6 rounded-2xl border border-line bg-card p-5">
          <summary className="cursor-pointer text-[0.95rem] font-medium text-forest">
            Gestionar cuenta y suscripción
          </summary>
          <div className="mt-4 space-y-5 text-[0.88rem] text-[#3E4B44]">
            {subscriptionActive && therapist.subscription_plan && (
              <div>
                <p className="font-medium text-forest">Cambiar de plan</p>
                <p className="mt-1">
                  Tienes el plan {PLAN_LABELS[therapist.subscription_plan] ?? therapist.subscription_plan}. El cambio es
                  inmediato y la diferencia se ajusta en tu siguiente cobro.
                </p>
                <form action={changeMyPlan} className="mt-3">
                  <input type="hidden" name="plan" value={therapist.subscription_plan === "plus" ? "base" : "plus"} />
                  <ConfirmSubmitButton
                    confirmMessage={
                      therapist.subscription_plan === "plus"
                        ? "¿Cambiar al plan Empieza? Dejarás de tener las funciones del plan Gestiona."
                        : "¿Cambiar al plan Gestiona? Se prorratea la diferencia en tu siguiente cobro."
                    }
                    className="rounded-full border border-line px-5 py-2 text-[0.85rem] font-medium text-forest hover:bg-forest/5"
                  >
                    Cambiar al plan {therapist.subscription_plan === "plus" ? PLAN_LABELS.base : PLAN_LABELS.plus}
                  </ConfirmSubmitButton>
                </form>
              </div>
            )}
            <div>
              <p className="font-medium text-forest">Tarjeta y facturas</p>
              <p className="mt-1">Actualiza tu método de pago o descarga tus facturas.</p>
              <form action={openBillingPortal} className="mt-3">
                <Button type="submit" variant="ghost">
                  Tarjeta y facturas
                </Button>
              </form>
            </div>
            <p className="text-[0.8rem] text-[#7C877F]">
              Para borrar tu cuenta por completo, ve a Editar perfil → Eliminar mi cuenta.
            </p>
          </div>
        </details>
      )}

      {therapist?.is_founding_member && !subscriptionActive && (
        <p className="mt-5 rounded-2xl border border-rose-deep/30 bg-rose/10 px-5 py-3 text-[0.85rem] text-rose-deep">
          Eres Terapeuta fundador: recibe 30% de descuento durante tus primeros 3 meses. Después
          continuarás con la tarifa vigente al momento de tu contratación, la cual se mantendrá sin
          incrementos durante 1 año.
        </p>
      )}

      <div className="mt-6 rounded-2xl border border-line bg-card p-6">
        {subscriptionActive ? (
          <>
            <p className="text-[0.95rem] text-forest">
              Tu suscripción está <strong>activa</strong>
              {therapist?.subscription_plan &&
                ` — plan ${PLAN_LABELS[therapist.subscription_plan] ?? therapist.subscription_plan}`}
              .
            </p>
            {cancelEndLabel ? (
              <>
                <p className="mt-2 text-[0.88rem] text-rose-deep">
                  Pediste cancelarla: conservas tu plan hasta el <strong>{cancelEndLabel}</strong> y no se te volverá a cobrar.
                  Pasada esa fecha tu perfil dejará de aparecer en el buscador.
                </p>
                <form action={resumeMySubscription} className="mt-3">
                  <Button type="submit" variant="ghost">
                    Reanudar mi suscripción
                  </Button>
                </form>
              </>
            ) : (
              <details className="mt-3 rounded-2xl border border-line p-4">
                <summary className="cursor-pointer text-[0.85rem] font-medium text-rose-deep">
                  Quiero cancelar mi suscripción
                </summary>
                <p className="mt-3 text-[0.85rem] text-[#3E4B44]">
                  Antes de irte: si el problema es el costo, puedes cambiar al plan Empieza aquí mismo, en &quot;Gestionar cuenta y suscripción&quot;. Si solo necesitas una pausa, escríbenos a hola@lemy.mx y lo vemos juntos.
                </p>
                <form action={cancelMySubscription} className="mt-3 flex flex-col gap-3">
                  <select name="reason" required defaultValue="" className="input-lemy text-[#5A665F]">
                    <option value="" disabled>
                      ¿Por qué quieres cancelar?
                    </option>
                    <option value="precio">Es muy caro para mí</option>
                    <option value="pocos_pacientes">No me llegan suficientes pacientes</option>
                    <option value="no_lo_uso">No lo estoy usando</option>
                    <option value="falta_funcion">Me falta una función</option>
                    <option value="otra_plataforma">Me cambio a otra plataforma</option>
                    <option value="pausa">Hago una pausa en mi práctica</option>
                    <option value="otro">Otro motivo</option>
                  </select>
                  <textarea
                    name="comment"
                    rows={3}
                    maxLength={1000}
                    placeholder="Cuéntanos más (opcional) — nos ayuda a mejorar"
                    className="input-lemy"
                  />
                  <ConfirmSubmitButton
                    confirmMessage="¿Cancelar tu suscripción? Conservas tu plan hasta el final del periodo que ya pagaste y no se te volverá a cobrar. Tu cuenta y tus datos se quedan; podrás volver a suscribirte cuando quieras."
                    className="self-start rounded-full border border-rose-deep/40 px-5 py-2 text-[0.85rem] font-medium text-rose-deep hover:bg-rose/10"
                  >
                    Confirmar cancelación
                  </ConfirmSubmitButton>
                </form>
              </details>
            )}
          </>
        ) : therapist?.subscription_status === "past_due" ? (
          <p className="text-[0.95rem] text-rose-deep">
            No pudimos procesar el cobro de tu suscripción. Actualiza tu método de pago en &quot;Gestionar cuenta y suscripción&quot; y todo seguirá igual. Tus consultas ya agendadas no se ven afectadas.
          </p>
        ) : trialActive ? (
          <p className="text-[0.95rem] text-[#3E4B44]">
            Estás en tu prueba gratis: te quedan <strong>{trialDaysLeft} días</strong>. Tu perfil
            sigue visible mientras dure. Suscríbete cuando quieras para que no se interrumpa.
          </p>
        ) : (
          <p className="text-[0.95rem] text-rose-deep">
            Tu prueba gratis terminó. Suscríbete para que tu perfil siga publicado en el buscador.
          </p>
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="rounded-[24px] border border-line bg-card p-6">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.08em] text-rose-deep">
            Plan {PLAN_LABELS.base}
          </p>
          <p className="mt-2 font-display text-[1.6rem] text-forest">$249 MXN/mes</p>
          <ul className="mt-4 space-y-2 text-[0.85rem] text-[#3E4B44]">
            {PLAN_FEATURES_BASE.map((feature) => (
              <PlanFeatureItem key={feature.label} feature={feature} />
            ))}
          </ul>
          <form action={createSubscriptionCheckout} className="mt-5">
            <input type="hidden" name="plan" value="base" />
            <Button type="submit" variant="primary" className="w-full">
              Suscribirme al plan {PLAN_LABELS.base}
            </Button>
          </form>
        </div>

        <div className="rounded-[24px] border border-line bg-card p-6">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.08em] text-rose-deep">
            Plan {PLAN_LABELS.plus}
          </p>
          <p className="mt-2 font-display text-[1.6rem] text-forest">$399 MXN/mes</p>
          <ul className="mt-4 space-y-2 text-[0.85rem] text-[#3E4B44]">
            {PLAN_FEATURES_PLUS.map((feature) => (
              <PlanFeatureItem key={feature.label} feature={feature} />
            ))}
          </ul>
          <form action={createSubscriptionCheckout} className="mt-5">
            <input type="hidden" name="plan" value="plus" />
            <Button type="submit" variant="primary" className="w-full">
              Suscribirme al plan {PLAN_LABELS.plus}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
