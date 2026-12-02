"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SELECT_TAB_EVENT } from "@/components/panel-tabs";

// Aviso amable cuando el cobro de la suscripción no pasó. Sale cada vez que el
// terapeuta ABRE Lemy (una vez por sesión del navegador, no en cada cambio de
// pestaña) mientras el pago siga atrasado. Tono tranquilo: no se le acusa de
// nada, se le dice cuánto tiempo tiene y cómo arreglarlo en un clic.
const STORAGE_KEY = "lemy_payment_grace_dialog_seen";

export function PaymentGraceDialog({ daysLeft }: { daysLeft: number }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === "1") return;
    } catch {
      // Sin acceso a sessionStorage: se muestra igual.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende de sessionStorage, que solo existe en el navegador
    setOpen(true);
  }, []);

  const close = () => {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignorar
    }
    setOpen(false);
  };

  const goToSubscription = () => {
    window.dispatchEvent(new CustomEvent(SELECT_TAB_EVENT, { detail: "suscripcion" }));
    document.getElementById("panel-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
    close();
  };

  if (!open) return null;

  // El plazo cambia con los días: "Tienes N días" mientras sobran varios, y
  // "Hoy es tu último día" cuando queda uno, para no repetir un número que ya
  // no es cierto.
  const plazo =
    daysLeft === 1 ? (
      <>
        <strong>Hoy es tu último día</strong> para actualizar tu método de pago.
      </>
    ) : (
      <>
        Tienes <strong>{daysLeft} días</strong> para actualizar tu método de pago.
      </>
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-grace-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-forest-deep/50 px-4"
      onClick={close}
    >
      <div
        className="w-full max-w-[420px] rounded-[24px] border border-line bg-sage-white p-7 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="payment-grace-title" className="font-display text-[1.4rem] font-medium text-forest">
          Tuvimos un detalle con tu pago
        </h2>
        {daysLeft > 0 ? (
          <>
            <p className="mt-3 text-[0.95rem] text-[#3E4B44]">No pudimos procesar el cobro de tu suscripción.</p>
            <p className="mt-2 text-[0.95rem] text-[#3E4B44]">
              Tu perfil sigue visible y tus consultas no se ven afectadas. {plazo}
            </p>
          </>
        ) : (
          <>
            <p className="mt-3 text-[0.95rem] text-[#3E4B44]">
              Todavía no logramos procesar el cobro de tu suscripción, así que pausamos temporalmente las nuevas reservaciones
              en tu perfil.
            </p>
            <p className="mt-2 text-[0.95rem] text-[#3E4B44]">
              Tus consultas ya agendadas siguen en pie. En cuanto actualices tu método de pago, todo vuelve a la normalidad.
            </p>
          </>
        )}
        <div className="mt-6 flex flex-col gap-2.5">
          <Button type="button" variant="primary" className="w-full" onClick={goToSubscription}>
            Actualizar mi método de pago
          </Button>
          <button type="button" onClick={close} className="cursor-pointer text-[0.85rem] text-[#7C877F] underline">
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}
