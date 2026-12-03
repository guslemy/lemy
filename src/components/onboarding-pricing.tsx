"use client";

import { useState } from "react";
import {
  TherapistServicesFields,
  type ServiceCatalogItem,
  type ServiceSelection,
} from "@/components/therapist-services-fields";

// Tarifas del asistente: un solo precio por sesión y, opcionalmente, la tabla
// completa de "Servicios y precios" (pareja, familiar, evaluaciones, etc.) para
// resolverlo ahí mismo. Si abre la tabla, "Sesión individual" ya viene marcada
// con el precio que escribió, para que su consulta principal no se pierda.
export function OnboardingPricing({
  catalog,
  initialServices,
  initialPrice,
}: {
  catalog: ServiceCatalogItem[];
  initialServices: ServiceSelection[];
  initialPrice: number | null;
}) {
  const [price, setPrice] = useState<string>(initialPrice ? String(initialPrice) : "");
  const [open, setOpen] = useState(initialServices.length > 0);
  const [seed, setSeed] = useState<ServiceSelection[]>(initialServices);

  const openTable = () => {
    if (seed.length === 0) {
      const individual = catalog.find((s) => /individual/i.test(s.nombre)) ?? catalog[0];
      const p = Number(price);
      if (individual && p > 0) setSeed([{ serviceId: individual.id, price: p, durationMin: 45 }]);
    }
    setOpen(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="block text-[0.9rem] font-medium text-forest">
        ¿Cuánto cobras por sesión? (MXN)
        <input
          name="price_min"
          type="number"
          min={1}
          required={!open}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Ej. 800"
          className="input-lemy mt-1.5 w-full [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </label>

      {!open ? (
        <div>
          <button
            type="button"
            onClick={openTable}
            className="cursor-pointer rounded-full border border-forest px-5 py-2 text-[0.85rem] font-semibold text-forest hover:bg-forest/5"
          >
            + Agregar otros servicios
          </button>
        </div>
      ) : (
        <div>
          <input type="hidden" name="has_services" value="1" />
          <p className="mb-1 text-[0.9rem] font-medium text-forest">Servicios y precios</p>
          <p className="mb-3 text-[0.8rem] text-[#7C877F]">
            Marca los servicios que ofreces y ponles precio y duración. Lo que no marques no se publica.
            Quien reserve verá solo estos servicios, así que incluye tu sesión principal. Si ya pusiste el precio de
            cada uno aquí, puedes dejar vacío el campo de arriba.
          </p>
          <TherapistServicesFields key={seed.map((s) => s.serviceId).join(",")} catalog={catalog} initialSelections={seed} />
        </div>
      )}
    </div>
  );
}
