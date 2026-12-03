"use client";

import { useState, type ReactNode } from "react";
import { setPushEnabled, setEmailWhatsappEnabled, setWhatsappOptIn } from "@/app/push/actions";
import { BellIcon, MailIcon, ChatIcon } from "@/components/social-icons";

// Interruptores de notificaciones a nivel cuenta, visibles siempre en la
// cabecera de /dashboard (fuera de PanelTabs, mismo patrón que "Ver mi
// perfil público" e "Invita y ahorra") — no dependen de en qué pestaña esté
// parado terapeuta o paciente.
//
// Son dos, separados a propósito (Gustavo, 2026-08-25): uno para push
// (independiente del banner EnableNotificationsPrompt, que solo pide el
// permiso del navegador la primera vez en cada dispositivo — este toggle es
// el kill switch de la cuenta completa, profiles.push_enabled) y otro para
// correo + WhatsApp (profiles.email_whatsapp_enabled, no afecta los avisos
// esenciales del ciclo de vida de una cita — ver ESSENTIAL_EMAIL_WHATSAPP_TYPES
// en lib/notifications/engine.ts). Apagar uno no apaga el otro.
function NotificationToggle({
  label,
  icon,
  initialEnabled,
  action,
  consent,
}: {
  label: string;
  icon: ReactNode;
  initialEnabled: boolean;
  action: (enabled: boolean) => Promise<{ ok: boolean }>;
  // Si se pasa, al ACTIVAR se muestra primero un aviso de consentimiento.
  consent?: { title: string; body: ReactNode; accept: string };
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [pending, setPending] = useState(false);
  const [askConsent, setAskConsent] = useState(false);

  function onClick() {
    if (!enabled && consent) setAskConsent(true);
    else void toggle();
  }

  async function toggle() {
    setAskConsent(false);
    const next = !enabled;
    setEnabled(next); // optimista — se revierte si falla
    setPending(true);
    const result = await action(next);
    if (!result.ok) setEnabled(!next);
    setPending(false);
  }

  return (
    <>
    {askConsent && consent && (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        onClick={() => setAskConsent(false)}
      >
        <div
          className="w-full max-w-md rounded-2xl bg-card p-6 text-left shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <h2 className="text-[1.05rem] font-semibold text-forest">{consent.title}</h2>
          <div className="mt-3 text-[0.88rem] leading-relaxed text-[#3E4B44]">{consent.body}</div>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setAskConsent(false)}
              className="rounded-full border border-line px-4 py-2 text-[0.85rem] font-medium text-forest"
            >
              Ahora no
            </button>
            <button
              type="button"
              onClick={() => void toggle()}
              className="rounded-full bg-forest px-4 py-2 text-[0.85rem] font-medium text-white"
            >
              {consent.accept}
            </button>
          </div>
        </div>
      </div>
    )}
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      aria-pressed={enabled}
      className="flex items-center gap-2 rounded-full border border-line bg-card py-1.5 pl-3 pr-2.5 text-[0.8rem] font-medium text-forest transition-opacity disabled:opacity-60"
    >
      {icon}
      {label}
      <span
        className={`relative inline-block h-[17px] w-[30px] shrink-0 rounded-full transition-colors ${
          enabled ? "bg-forest" : "bg-[#D8D3C4]"
        }`}
      >
        <span
          className={`absolute top-[2px] h-[13px] w-[13px] rounded-full bg-white transition-all ${
            enabled ? "right-[2px]" : "left-[2px]"
          }`}
        />
      </span>
    </button>
    </>
  );
}

export function NotificationsToggles({
  initialPushEnabled,
  initialEmailWhatsappEnabled,
  initialWhatsappOptIn,
}: {
  initialPushEnabled: boolean;
  initialEmailWhatsappEnabled: boolean;
  initialWhatsappOptIn: boolean;
}) {
  return (
    <>
      <NotificationToggle
        label="Avisos instantáneos"
        icon={<BellIcon />}
        initialEnabled={initialPushEnabled}
        action={setPushEnabled}
      />
      {/* (2026-11-04) Antes decía "Correo y WhatsApp". WhatsApp ahora tiene su
          propio permiso explícito (profiles.whatsapp_opt_in, ver el interruptor
          de abajo); este solo controla el correo. */}
      <NotificationToggle
        label="Correo"
        icon={<MailIcon />}
        initialEnabled={initialEmailWhatsappEnabled}
        action={setEmailWhatsappEnabled}
      />
      <NotificationToggle
        label="WhatsApp (próximamente)"
        icon={<ChatIcon />}
        initialEnabled={initialWhatsappOptIn}
        action={setWhatsappOptIn}
        consent={{
          title: "¿Recibir avisos por WhatsApp?",
          accept: "Sí, acepto",
          body: (
            <>
              <p>
                Al activar esta opción aceptas que Lemy te envíe mensajes de WhatsApp al número registrado en tu
                perfil: confirmaciones, recordatorios y cambios de tus citas, y avisos importantes de tu cuenta.
              </p>
              <p className="mt-2">
                No enviamos publicidad de terceros. Puedes darte de baja cuando quieras, desactivando este
                interruptor o respondiendo BAJA a cualquier mensaje.
              </p>
            </>
          ),
        }}
      />
    </>
  );
}
