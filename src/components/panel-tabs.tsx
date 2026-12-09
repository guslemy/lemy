"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Pill } from "@/components/ui/pill";
import { HelpTip } from "@/components/help-tip";
import { RefreshButton } from "@/components/refresh-button";

export type PanelTab = { key: string; label: string; content: ReactNode };

// Interruptor de pestañas genérico — usado en el panel de admin, el de
// terapeuta y el de paciente (antes se llamaba AdminTabs, cuando solo lo
// usaba /dashboard/admin; se renombró al generalizarse a los 3 roles,
// 2026-08-14). El server component ya resolvió y renderizó el contenido de
// todas las pestañas de una sola vez — esto son paneles internos con pocos
// datos por cuenta, no vale la pena complicarlo con fetch por pestaña —
// aquí solo se decide cuál mostrar, sin navegar ni recargar.
//
// La URL sí se actualiza (router.replace, sin agregar entradas al historial
// ni hacer scroll-to-top) para que se pueda refrescar, compartir o volver
// con el botón de "atrás" del navegador a la pestaña correcta — pero el
// cambio visible es instantáneo porque no depende de esa navegación, solo
// de useState.
// Evento para cambiar de pestaña desde fuera de este componente (ej. el
// banner "Elegir plan" del dashboard) sin navegar: el cambio es instantáneo
// porque todo el contenido de las pestañas ya viene renderizado.
export const SELECT_TAB_EVENT = "lemy:select-tab";

export function PanelTabs({
  tabs,
  initialTabKey,
  helpSlugs,
  hardNavKeys,
  softUrl,
}: {
  tabs: PanelTab[];
  initialTabKey: string;
  // pestañas que se abren con carga completa de página en vez de navegación interna: en el iPhone la
  // navegación interna de las pestañas pesadas del admin (Insights, Salud, Usuarios, Bitácora…) cerraba la página.
  hardNavKeys?: string[];
  // true: al cambiar de pestaña solo se cambia el estado y la dirección (history.replaceState), sin
  // pedir nada a Next. Requiere que la página ya traiga el contenido de todas las pestañas.
  softUrl?: boolean;
  // pestaña → URL del artículo del Centro de ayuda (usar ayudaHref). Si se da, aparece siempre un botón "Ayuda" a la derecha
  // de la barra de pestañas (misma posición en todas las pantallas del panel).
  helpSlugs?: Record<string, string>;
}) {
  const [activeKey, setActiveKey] = useState(
    tabs.some((t) => t.key === initialTabKey) ? initialTabKey : tabs[0]?.key
  );
  const router = useRouter();
  const pathname = usePathname();
  const active = tabs.find((t) => t.key === activeKey) ?? tabs[0];

  // Antes initialTabKey solo se leía en el primer render: un link a
  // "/dashboard?tab=suscripcion" desde la misma página hacía que el servidor
  // volviera a renderizar TODO el dashboard (lento) y al final no cambiaba
  // nada en pantalla, porque useState ignora el nuevo valor. Ahora, si
  // llega una pestaña distinta desde la URL, se sincroniza (patrón de React
  // "ajustar estado durante el render", sin useEffect).
  const [prevInitialTabKey, setPrevInitialTabKey] = useState(initialTabKey);
  if (initialTabKey !== prevInitialTabKey) {
    setPrevInitialTabKey(initialTabKey);
    if (tabs.some((t) => t.key === initialTabKey)) setActiveKey(initialTabKey);
  }

  const selectTab = useCallback(
    (key: string) => {
      if (hardNavKeys?.includes(key)) {
        window.location.assign(`${pathname}?tab=${key}`);
        return;
      }
      setActiveKey(key);
      if (softUrl) {
        window.history.replaceState(null, "", `${pathname}?tab=${key}`);
        return;
      }
      router.replace(`${pathname}?tab=${key}`, { scroll: false });
    },
    [router, pathname, hardNavKeys, softUrl]
  );

  useEffect(() => {
    const handler = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (tabs.some((t) => t.key === key)) selectTab(key);
    };
    window.addEventListener(SELECT_TAB_EVENT, handler);
    return () => window.removeEventListener(SELECT_TAB_EVENT, handler);
  }, [tabs, selectTab]);

  return (
    <div>
      {/* Con una sola pestaña no hay nada entre qué elegir — mostrar la
          barra igual solo confundiría (un pill solitario, sin función). Se
          usa así hoy en el panel de paciente (solo "Mis citas"), pensado
          para crecer sin tener que rediseñar nada cuando se agreguen más. */}
      {(tabs.length > 1 || helpSlugs || softUrl) && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-2.5">
            {tabs.length > 1 &&
              tabs.map((t) => (
                <Pill key={t.key} active={t.key === active?.key} onClick={() => selectTab(t.key)}>
                  {t.label}
                </Pill>
              ))}
          </div>
          {(helpSlugs || softUrl) && (
            <div className="flex items-center gap-2">
              <RefreshButton hard={softUrl} />
              {helpSlugs && <HelpTip href={active ? helpSlugs[active.key] : undefined} />}
            </div>
          )}
        </div>
      )}
      {active?.content}
    </div>
  );
}
