"use client";

import { useState } from "react";
import { CIUDADES_POR_ESTADO, ESTADOS, OTRA_CIUDAD, normalizeCity } from "@/lib/ciudades";

// Selector estandarizado de estado + ciudad (dos menús desplegables). Si la
// ciudad no está en la lista se elige "Otra ciudad" y se escribe. Manda los
// campos `state`, `city` (ya resuelto) a cualquier <form> que lo contenga.
export function CityPicker({
  defaultState = "",
  defaultCity = "",
  required = true,
  stateLabel = "Estado",
  cityLabel = "Ciudad",
}: {
  defaultState?: string;
  defaultCity?: string;
  required?: boolean;
  stateLabel?: string;
  cityLabel?: string;
}) {
  // Si no hay estado válido, se intenta deducirlo de la ciudad guardada; si no se
  // puede (valor viejo o genérico), se ignora para no mostrar la caja "Otra ciudad".
  let initialState = ESTADOS.includes(defaultState) ? defaultState : "";
  let cityIn = defaultCity;
  if (!initialState && defaultCity) {
    const n = normalizeCity(defaultCity);
    const hit = ESTADOS.find((e) => CIUDADES_POR_ESTADO[e].some((c) => normalizeCity(c) === n));
    if (hit) {
      initialState = hit;
      cityIn = CIUDADES_POR_ESTADO[hit].find((c) => normalizeCity(c) === n) ?? defaultCity;
    } else {
      cityIn = "";
    }
  }
  const knownCity = initialState && CIUDADES_POR_ESTADO[initialState]?.includes(cityIn);
  const [state, setState] = useState(initialState);
  const [citySel, setCitySel] = useState<string>(knownCity ? cityIn : cityIn ? OTRA_CIUDAD : "");
  const [other, setOther] = useState(knownCity ? "" : cityIn);

  const cities = state ? CIUDADES_POR_ESTADO[state] ?? [] : [];
  const isOther = citySel === OTRA_CIUDAD;
  const resolvedCity = isOther ? other : citySel;

  return (
    <div className="flex flex-col gap-3">
      <label className="block text-left text-[0.85rem] font-medium text-forest">
        {stateLabel}
        <select
          name="state"
          required={required}
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setCitySel("");
            setOther("");
          }}
          className="input-lemy mt-1.5 w-full text-[#5A665F]"
        >
          <option value="" disabled>
            Elige tu estado
          </option>
          {ESTADOS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-left text-[0.85rem] font-medium text-forest">
        {cityLabel}
        <select
          required={required}
          value={citySel}
          disabled={!state}
          onChange={(e) => setCitySel(e.target.value)}
          className="input-lemy mt-1.5 w-full text-[#5A665F]"
        >
          <option value="" disabled>
            {state ? "Elige tu ciudad" : "Primero elige el estado"}
          </option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={OTRA_CIUDAD}>Otra ciudad…</option>
        </select>
      </label>
      {isOther && (
        <input
          value={other}
          onChange={(e) => setOther(e.target.value)}
          required={required}
          minLength={2}
          placeholder="Escribe tu ciudad o municipio"
          className="input-lemy"
        />
      )}
      {/* Valor final que recibe el servidor. */}
      <input type="hidden" name="city" value={resolvedCity} />
    </div>
  );
}
