"use client";

import { useState } from "react";

// Formulario de reseña: el botón de enviar se habilita solo cuando ya hay una
// calificación (el comentario es opcional). El valor viaja en un input hidden y
// lo procesa la Server Action `action`, que llega del server component padre.
export function ReviewForm({
  action,
  therapistFirstName,
}: {
  action: (formData: FormData) => void | Promise<void>;
  therapistFirstName: string;
}) {
  const [selected, setSelected] = useState(0);
  const [hovered, setHovered] = useState(0);
  const shown = hovered || selected;

  return (
    <form action={action} className="mt-8">
      <input type="hidden" name="rating" value={selected} />
      <div className="flex gap-1.5" onMouseLeave={() => setHovered(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} de 5 estrellas`}
            onClick={() => setSelected(n)}
            onMouseEnter={() => setHovered(n)}
            className={`cursor-pointer text-[2rem] leading-none transition-colors ${
              n <= shown ? "text-rose-deep" : "text-line"
            }`}
          >
            ★
          </button>
        ))}
      </div>
      <textarea
        name="comment"
        rows={4}
        maxLength={800}
        placeholder={`¿Qué destacarías de tu experiencia con ${therapistFirstName}? (opcional)`}
        className="mt-5 w-full rounded-2xl border border-line bg-card p-4 text-[0.9rem] text-forest placeholder:text-[#8B978F] focus:outline-none focus:ring-2 focus:ring-forest/30"
      />
      <button
        type="submit"
        disabled={selected === 0}
        className="mt-5 inline-flex cursor-pointer items-center justify-center rounded-full bg-forest px-7 py-3 text-[0.9rem] font-semibold text-sage-white transition-all duration-200 hover:bg-forest-deep active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100"
      >
        Calificar a {therapistFirstName}
      </button>
      {selected === 0 && (
        <p className="mt-2 text-[0.8rem] text-[#8B978F]">Elige de 1 a 5 estrellas para poder enviarla.</p>
      )}
    </form>
  );
}
