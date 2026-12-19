"use client";

import { useState } from "react";

// "¿Buscas terapia, no ofrecerla? Cambiar a paciente", con confirmación: al confirmar se borra lo que
// el terapeuta ya capturó en su perfil. La acción del servidor (switchBackToPatient) hace el cambio.
export function SwitchToPatient({ action }: { action: () => void | Promise<void> }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-6 cursor-pointer text-[0.82rem] text-[#7C877F] underline underline-offset-2 hover:text-forest"
      >
        ¿Buscas terapia, no ofrecerla? Cambiar a paciente
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="switch-patient-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-5"
          onClick={() => setOpen(false)}
        >
          <div className="w-full max-w-[420px] rounded-[24px] bg-card p-7 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="switch-patient-title" className="text-[1.15rem] font-medium text-forest">
              ¿Cambiar a perfil de paciente?
            </h2>
            <p className="mt-3 text-[0.92rem] text-[#3E4B44]">
              Confirma que quieres cambiar a perfil de paciente. La información de terapeuta que ya has ingresado se
              perderá.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-full border border-forest/30 px-5 py-2.5 text-sm font-semibold text-forest hover:bg-forest/[0.06]"
              >
                Cancelar
              </button>
              <form action={action}>
                <button
                  type="submit"
                  className="cursor-pointer rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white hover:bg-forest-deep"
                >
                  Sí, cambiar a paciente
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
