"use client";

import { useState } from "react";

// Versión sencilla del editor de disponibilidad del panel, para el asistente de
// bienvenida: horario semanal con uno o varios bloques por día, duración de la
// sesión, descanso entre citas y con cuánta anticipación se puede reservar. Todo
// se manda en un solo campo (`schedule`, JSON) que procesa la Server Action.

export type DayBlocks = { start: string; end: string }[];
export type Schedule = Record<number, DayBlocks>; // 0 = domingo … 6 = sábado

const DAYS = [
  { value: 1, label: "Lunes" },
  { value: 2, label: "Martes" },
  { value: 3, label: "Miércoles" },
  { value: 4, label: "Jueves" },
  { value: 5, label: "Viernes" },
  { value: 6, label: "Sábado" },
  { value: 0, label: "Domingo" },
];

const DEFAULT_BLOCK = { start: "09:00", end: "17:00" };

export function OnboardingAvailability({
  initialSchedule,
  sessionDuration,
  buffer,
  leadAmount,
  leadUnit,
  maxAmount,
  maxUnit,
}: {
  initialSchedule: Schedule;
  sessionDuration: number;
  buffer: number;
  leadAmount: number;
  leadUnit: string;
  maxAmount: number;
  maxUnit: string;
}) {
  const [schedule, setSchedule] = useState<Schedule>(initialSchedule);

  const toggleDay = (d: number) =>
    setSchedule((prev) => {
      const next = { ...prev };
      if (next[d]?.length) delete next[d];
      else next[d] = [{ ...DEFAULT_BLOCK }];
      return next;
    });

  const setBlock = (d: number, i: number, field: "start" | "end", value: string) =>
    setSchedule((prev) => ({
      ...prev,
      [d]: prev[d].map((b, idx) => (idx === i ? { ...b, [field]: value } : b)),
    }));

  const addBlock = (d: number) =>
    setSchedule((prev) => {
      const last = prev[d][prev[d].length - 1];
      const startH = Math.min(parseInt(last.end.slice(0, 2), 10) + 1, 22);
      const start = `${String(startH).padStart(2, "0")}:00`;
      const end = `${String(Math.min(startH + 3, 23)).padStart(2, "0")}:00`;
      return { ...prev, [d]: [...prev[d], { start, end }] };
    });

  const removeBlock = (d: number, i: number) =>
    setSchedule((prev) => {
      const blocks = prev[d].filter((_, idx) => idx !== i);
      const next = { ...prev };
      if (blocks.length) next[d] = blocks;
      else delete next[d];
      return next;
    });

  // Copia el horario del primer día activo a lunes–viernes (atajo habitual).
  const copyToWeekdays = () =>
    setSchedule((prev) => {
      const source = [1, 2, 3, 4, 5, 6, 0].find((d) => prev[d]?.length);
      if (source === undefined) return prev;
      const next = { ...prev };
      for (const d of [1, 2, 3, 4, 5]) next[d] = prev[source].map((b) => ({ ...b }));
      return next;
    });

  const activeCount = Object.keys(schedule).length;
  const timeInput = "input-lemy !w-auto min-w-0 flex-1 !px-3 !py-2 text-[0.88rem]";

  return (
    <div className="flex flex-col gap-6">
      <input type="hidden" name="schedule" value={JSON.stringify(schedule)} />

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[0.85rem] font-medium text-forest">¿Qué días y a qué horas atiendes?</p>
          <button
            type="button"
            onClick={copyToWeekdays}
            disabled={activeCount === 0}
            className="cursor-pointer text-[0.8rem] text-forest underline disabled:cursor-not-allowed disabled:opacity-40"
          >
            Copiar a lunes–viernes
          </button>
        </div>
        <div className="flex flex-col gap-2.5">
          {DAYS.map((day) => {
            const blocks = schedule[day.value] ?? [];
            const on = blocks.length > 0;
            return (
              <div
                key={day.value}
                className={`rounded-2xl border p-3.5 transition-colors ${on ? "border-forest/40 bg-forest/[0.03]" : "border-line"}`}
              >
                <label className="flex cursor-pointer items-center gap-2.5 text-[0.9rem] font-medium text-forest">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggleDay(day.value)}
                    className="h-4 w-4 accent-forest"
                  />
                  {day.label}
                  {!on && <span className="text-[0.78rem] font-normal text-[#9AA59D]">No atiendo</span>}
                </label>
                {on && (
                  <div className="mt-3 flex flex-col gap-2">
                    {blocks.map((b, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          type="time"
                          value={b.start}
                          onChange={(e) => setBlock(day.value, i, "start", e.target.value)}
                          className={timeInput}
                          aria-label={`${day.label}: desde`}
                        />
                        <span className="text-[0.8rem] text-[#7C877F]">a</span>
                        <input
                          type="time"
                          value={b.end}
                          onChange={(e) => setBlock(day.value, i, "end", e.target.value)}
                          className={timeInput}
                          aria-label={`${day.label}: hasta`}
                        />
                        <button
                          type="button"
                          onClick={() => removeBlock(day.value, i)}
                          aria-label="Quitar este horario"
                          className="cursor-pointer rounded-full px-2.5 py-1 text-[1.1rem] leading-none text-[#9AA59D] hover:text-rose-deep"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addBlock(day.value)}
                      className="cursor-pointer self-start text-[0.8rem] text-forest underline"
                    >
                      + Agregar otro horario ese día
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[0.78rem] text-[#8B978F]">
          Por ejemplo, si atiendes de 9 a 1 y de 4 a 8 el mismo día, agrega un segundo horario.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-[0.85rem] font-medium text-forest">
          Duración de cada sesión
          <select name="session_duration_min" defaultValue={sessionDuration} className="input-lemy mt-1.5 w-full">
            {[30, 45, 50, 60, 75, 90].map((m) => (
              <option key={m} value={m}>
                {m} minutos
              </option>
            ))}
          </select>
        </label>
        <label className="text-[0.85rem] font-medium text-forest">
          Descanso entre citas
          <select name="buffer_min" defaultValue={buffer} className="input-lemy mt-1.5 w-full">
            <option value={0}>Sin descanso (citas continuas)</option>
            <option value={10}>10 minutos</option>
            <option value={15}>15 minutos</option>
            <option value={30}>30 minutos</option>
            <option value={60}>60 minutos</option>
          </select>
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-[0.85rem] font-medium text-forest">Anticipación mínima para reservar</p>
          <div className="mt-1.5 flex gap-2">
            <input
              type="number"
              name="booking_lead_amount"
              min={0}
              max={30}
              defaultValue={leadAmount}
              className="input-lemy !w-20 shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <select name="booking_lead_unit" defaultValue={leadUnit} className="input-lemy !w-auto min-w-0 flex-1">
              <option value="horas">horas</option>
              <option value="dias">días</option>
              <option value="semanas">semanas</option>
              <option value="meses">meses</option>
            </select>
          </div>
          <p className="mt-1 text-[0.75rem] text-[#8B978F]">Ej. 1 día = nadie reserva el mismo día.</p>
        </div>
        <div>
          <p className="text-[0.85rem] font-medium text-forest">Hasta cuánto a futuro pueden reservar</p>
          <div className="mt-1.5 flex gap-2">
            <input
              type="number"
              name="booking_max_amount"
              min={1}
              max={90}
              defaultValue={maxAmount}
              className="input-lemy !w-20 shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <select name="booking_max_unit" defaultValue={maxUnit} className="input-lemy !w-auto min-w-0 flex-1">
              <option value="dias">días</option>
              <option value="semanas">semanas</option>
              <option value="meses">meses</option>
            </select>
          </div>
          <p className="mt-1 text-[0.75rem] text-[#8B978F]">Ej. 3 meses = no se agenda más lejos que eso.</p>
        </div>
      </div>

      <p className="rounded-2xl border border-line bg-white/60 px-4 py-3 text-[0.8rem] text-[#42504A]">
        Si conectas Google Calendar, Lemy no ofrecerá horarios en los que ya tengas algo en tu calendario: puedes
        bloquear el tiempo que necesites directo desde Google. Tus vacaciones o días libres puedes bloquearlos también desde tu panel de Lemy.
      </p>
    </div>
  );
}
