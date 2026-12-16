import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { SubmitButton } from "@/components/ui/submit-button";
import { VerificationReviewButton } from "@/components/verification-review-button";
import { PanelTabs, type PanelTab } from "@/components/panel-tabs";
import { Suspense } from "react";
import { AdminInsightsTab } from "@/components/admin-insights-tab";
import { getInsights } from "@/lib/admin-insights";
import { AdminUserDetail } from "@/components/admin-user-detail";
import { AdminWhatsappTool } from "@/components/admin-whatsapp-tool";
import { getUserDetail, type UserDetail } from "@/lib/admin-user-detail";
import { deactivateUser, reactivateUser, cancelUserSubscription } from "./actions";
import { ADMIN_ACTION_LABEL } from "@/lib/admin-audit";
import { collectHealthSections } from "@/lib/daily-health";
import { loadFinance } from "@/lib/finance-auto";
import { loadPipeline } from "@/lib/pipeline";
import { AdminPipeline } from "@/components/admin-pipeline";
import { AdminFinanzasTab } from "@/components/admin-finanzas-tab";
import { AdminRecoverAppointment } from "@/components/admin-recover-appointment";
import { computeRetention, formatRetentionDate, type RetentionInfo } from "@/lib/account-retention";
import { addEducationalContent, deleteEducationalContent } from "../contenido/actions";

// Panel de administración unificado — antes eran 2 páginas separadas
// (/dashboard/contenido y /dashboard/admin, esta última con la revisión de
// verificaciones metida en un popup dentro de la tabla de usuarios).
// Gustavo pidió fusionarlo en una sola pantalla con pestañas (2026-08-14):
// se abre en "Panel de contenido", y cambiar a "Verificaciones" o "Gestión
// de usuarios" no navega a otro lado — cambia ahí mismo (ver PanelTabs).
//
// Se dividió "Verificaciones" como su propia pestaña (antes vivía dentro de
// Gestión de usuarios) porque revisar documentos es una tarea aparte de
// administrar cuentas — mezclarlas en una sola tabla con pacientes/admins
// de por medio no era lo más eficiente para la tarea de revisión.
//
// Todo se consulta de una sola vez arriba (esto es un panel interno con
// pocos datos, no un endpoint público) y se le pasa ya armado a PanelTabs,
// que decide cuál mostrar sin volver a pedir nada al servidor.

const PLATFORMS = [
  { value: "youtube", label: "YouTube" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "otro", label: "Otro" },
];

const ROLE_LABEL: Record<string, string> = { patient: "Paciente", therapist: "Terapeuta", admin: "Admin" };
const SUB_LABEL: Record<string, string> = {
  active: "Activa",
  trialing: "Prueba",
  past_due: "Pago atrasado",
  canceled: "Cancelada",
  inactive: "Sin suscripción",
};

type VideoRow = {
  id: string;
  title: string;
  platform: string;
  url: string;
  thumbnail_url: string | null;
  educational_content_specialties: { specialty: { nombre_coloquial: string } | null }[] | null;
};

type DocLinks = { cedula: string | null; identificacion: string | null; titulo: string | null };

// Insights y Salud hacen muchas consultas; con el límite por defecto la función podía cortarse y la app
// instalada se quedaba en blanco y regresaba al inicio. Se da más tiempo y esas pestañas se cargan en
// streaming (el esqueleto aparece de inmediato).
export const maxDuration = 60;

// Diagnóstico: deja en los logs de Vercel cuánto tarda cada pestaña pesada ("[diag] ...").
function timed<T>(label: string, p: Promise<T>): Promise<T> {
  const t0 = Date.now();
  return p.then(
    (v) => {
      console.log(`[diag] admin ${label} tardó ${Date.now() - t0} ms`);
      return v;
    },
    (e) => {
      console.error(`[diag] admin ${label} falló tras ${Date.now() - t0} ms`, e);
      throw e;
    }
  );
}

// Si una pestaña pesada falla, el error se queda en esa pestaña y el resto del panel sigue funcionando.
function TabError({ what }: { what: string }) {
  return (
    <p className="rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
      No se pudo cargar {what}. Toca &quot;Actualizar&quot; para intentarlo de nuevo.
    </p>
  );
}

async function InsightsLoader({ promise, periodKey }: { promise: Promise<Awaited<ReturnType<typeof getInsights>>>; periodKey: string }) {
  try {
    const data = await promise;
    return <AdminInsightsTab data={data} periodKey={periodKey} />;
  } catch {
    return <TabError what="Insights" />;
  }
}

// Embudo de terapeutas: va arriba de Insights, así sus KPIs son lo primero que se ve al entrar.
async function PipelineLoader({ promise }: { promise: ReturnType<typeof loadPipeline> }) {
  try {
    return <AdminPipeline data={await promise} />;
  } catch (err) {
    console.error("Error cargando el embudo:", err);
    return <TabError what="el embudo" />;
  }
}

async function AuditLoader({ promise }: { promise: Promise<Parameters<typeof BitacoraTab>[0]["rows"]> }) {
  try {
    return <BitacoraTab rows={await promise} />;
  } catch {
    return <TabError what="la bitácora" />;
  }
}

async function FinanzasLoader({ promise }: { promise: ReturnType<typeof loadFinance> }) {
  try {
    return <AdminFinanzasTab data={await promise} />;
  } catch {
    return <TabError what="Finanzas" />;
  }
}

async function HealthLoader({ promise }: { promise: ReturnType<typeof collectHealthSections> }) {
  let healthSections: Awaited<ReturnType<typeof collectHealthSections>>;
  try {
    healthSections = await promise;
  } catch {
    return <TabError what="Salud" />;
  }
  return (
    <div>
      <p className="text-[0.85rem] text-[#5A665F]">
        Lo mismo que recibes en el correo diario &quot;Salud del entorno de Lemy&quot;, calculado ahora mismo.
      </p>
      <div className="mt-4 space-y-3">
        {healthSections.map((sec) => (
          <div key={sec.title} className={`rounded-2xl border px-5 py-4 ${sec.ok ? "border-line bg-card" : "border-rose-deep/40 bg-rose/10"}`}>
            <p className="text-[0.92rem] font-medium text-forest">
              {sec.ok ? "✅" : "⚠️"} {sec.title}
            </p>
            <ul className="mt-2 space-y-1 text-[0.85rem] text-[#3E4B44]">
              {sec.lines.map((l, i) => (
                <li key={i} dangerouslySetInnerHTML={{ __html: l }} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    qc?: string;
    uid?: string;
    desactivado?: string;
    citas?: string;
    reembolsos?: string;
    reembolsos_fallidos?: string;
    reactivado?: string;
    verificacion_actualizada?: string;
    guardado?: string;
    eliminado?: string;
    error?: string;
    dias?: string;
    pruebas?: string;
    ficha?: string;
    resetpw?: string;
    rol?: string;
    estado?: string;
    sus?: string;
    stripe?: string;
    verif?: string;
    arch?: string;
  }>;
}) {
  const {
    tab,
    q,
    qc,
    uid,
    desactivado,
    citas,
    reembolsos,
    reembolsos_fallidos,
    reactivado,
    verificacion_actualizada,
    guardado,
    eliminado,
    error,
    dias,
    pruebas,
    ficha,
    resetpw,
    rol,
    estado,
    sus,
    stripe: stripeFilter,
    verif,
    arch,
  } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: myProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (myProfile?.role !== "admin") redirect("/dashboard");

  const serviceClient = createServiceClient();

  const [
    { data: profiles },
    { data: therapistRows },
    { data: authUsers },
    { data: specialties },
    { data: rawVideos },
  ] = await Promise.all([
    serviceClient
      .from("profiles")
      .select("id, role, full_name, phone, deactivated_at, account_closed_at, created_at")
      .order("created_at", { ascending: false }),
    serviceClient
      .from("therapists")
      .select(
        "id, slug, display_name, subscription_status, subscription_plan, stripe_connect_charges_enabled, is_published, verification_status, verified_by, verified_at, subscription_cancel_at"
      ),
    // listUsers pagina de a 1000 por default — de sobra para el tamaño
    // actual de Lemy. Si algún día se acerca a ese límite, hay que paginar.
    serviceClient.auth.admin.listUsers({ perPage: 1000 }),
    supabase.from("specialties").select("id, nombre_coloquial").order("nombre_coloquial"),
    supabase
      .from("educational_content")
      .select(
        "id, title, platform, url, thumbnail_url, created_at, educational_content_specialties ( specialty:specialties ( nombre_coloquial ) )"
      )
      .order("created_at", { ascending: false }),
  ]);

  // Quién ha dado permiso de WhatsApp (0045) — solo se consulta al estar en la
  // pestaña "WhatsApp manual". Consulta aparte: si la columna aún no existe,
  // queda vacío y el resto del panel funciona igual.
  const { data: waOptRows } = await serviceClient.from("profiles").select("id, whatsapp_opt_in");
  const waOptInIds = new Set((waOptRows ?? []).filter((r) => r.whatsapp_opt_in).map((r) => r.id));

  const therapistById = new Map((therapistRows ?? []).map((t) => [t.id, t]));
  const emailById = new Map((authUsers?.users ?? []).map((u) => [u.id, u.email ?? ""]));
  const videos = (rawVideos ?? []) as unknown as VideoRow[];

  // ── Pestaña: Comunicaciones (historial de correos, a petición de
  // Gustavo 2026-09-27) — solo trae los correos de un usuario concreto
  // cuando ya se eligió uno (?uid=), para no cargar toda la tabla de golpe.
  const { data: emailLogRows } = uid
    ? await serviceClient
        .from("email_log")
        .select("id, notification_type, subject, html, sent_at")
        .eq("recipient_id", uid)
        .order("sent_at", { ascending: false })
        .limit(200)
    : { data: [] as { id: string; notification_type: string; subject: string; html: string; sent_at: string }[] };

  // Documentos de verificación: una consulta para todos los terapeutas +
  // URLs firmadas (el bucket es privado, ver migración 0030) — válidas 20
  // minutos, de sobra para revisar en una sesión; si expiran, recargar la
  // página las regenera. Se agrupan por terapeuta DESPUÉS de esperar todas
  // las promesas (no dentro del map) para no pisarse entre sí escribiendo
  // al mismo Map de forma concurrente.
  const therapistIds = (therapistRows ?? []).map((t) => t.id);
  const { data: credentialRows } = therapistIds.length
    ? await serviceClient
        .from("therapist_credentials")
        .select("therapist_id, tipo, documento_url")
        .in("therapist_id", therapistIds)
        .in("tipo", ["cedula", "identificacion", "titulo"])
    : { data: [] as { therapist_id: string; tipo: string; documento_url: string | null }[] };

  const signedResults = await Promise.all(
    (credentialRows ?? [])
      .filter((row): row is typeof row & { documento_url: string } => Boolean(row.documento_url))
      .map(async (row) => {
        const { data: signed } = await serviceClient.storage
          .from("therapist-documents")
          .createSignedUrl(row.documento_url, 60 * 20);
        return { therapist_id: row.therapist_id, tipo: row.tipo, url: signed?.signedUrl ?? null };
      })
  );

  const documentsByTherapist = new Map<string, DocLinks>();
  for (const r of signedResults) {
    const entry = documentsByTherapist.get(r.therapist_id) ?? {
      cedula: null,
      identificacion: null,
      titulo: null,
    };
    if (r.tipo === "cedula") entry.cedula = r.url;
    if (r.tipo === "identificacion") entry.identificacion = r.url;
    if (r.tipo === "titulo") entry.titulo = r.url;
    documentsByTherapist.set(r.therapist_id, entry);
  }

  // ── Pestaña: Verificaciones ──────────────────────────────────────────
  // Solo terapeutas, sin verificar primero — es la lista de "qué hay que
  // revisar hoy", no un directorio general de cuentas.
  // (2026-10-19) Primero los que ya subieron cédula e identificación y esperan
  // revisión (se resaltan en color), luego los pendientes que aún no suben
  // todo, y al final los ya verificados.
  const awaitingReviewIds = new Set(
    (therapistRows ?? [])
      .filter((t) => {
        const docs = documentsByTherapist.get(t.id);
        return t.verification_status === "pending" && Boolean(docs?.cedula && docs?.identificacion);
      })
      .map((t) => t.id)
  );
  const reviewRank = (t: { id: string; verification_status: string }) =>
    awaitingReviewIds.has(t.id) ? 0 : t.verification_status === "verified" ? 2 : 1;
  const therapistsForReview = (therapistRows ?? [])
    .slice()
    .sort((a, b) => {
      const ra = reviewRank(a);
      const rb = reviewRank(b);
      if (ra !== rb) return ra - rb;
      return (a.display_name || "").localeCompare(b.display_name || "", "es");
    });

  // ── Pestaña: Gestión de usuarios ─────────────────────────────────────
  const query = (q ?? "").trim().toLowerCase();

  // Cuentas archivadas: fecha en que serían elegibles para revisión de
  // eliminación (ver lib/account-retention). Solo se consulta para las
  // desactivadas, en la pestaña de usuarios.
  const archivedIds = (profiles ?? []).filter((p) => p.deactivated_at).map((p) => p.id);
  const lastApptByUser = new Map<string, string>();
  if (archivedIds.length) {
    const [{ data: asTherapist }, { data: asPatient }] = await Promise.all([
      serviceClient.from("appointments").select("therapist_id, scheduled_at").in("therapist_id", archivedIds),
      serviceClient.from("appointments").select("patient_id, scheduled_at").in("patient_id", archivedIds),
    ]);
    const bump = (id: string | null, at: string | null) => {
      if (!id || !at) return;
      const prev = lastApptByUser.get(id);
      if (!prev || at > prev) lastApptByUser.set(id, at);
    };
    (asTherapist ?? []).forEach((r) => bump(r.therapist_id as string, r.scheduled_at as string));
    (asPatient ?? []).forEach((r) => bump(r.patient_id as string, r.scheduled_at as string));
  }
  const lastSignInById = new Map((authUsers?.users ?? []).map((u) => [u.id, u.last_sign_in_at ?? null]));
  // eslint-disable-next-line react-hooks/purity
  const nowMsAdmin = Date.now();

  const userRows = (profiles ?? [])
    .map((p) => ({
      ...p,
      email: emailById.get(p.id) ?? "",
      therapist: therapistById.get(p.id) ?? null,
      retention: p.deactivated_at
        ? computeRetention([p.deactivated_at, lastSignInById.get(p.id), lastApptByUser.get(p.id)], nowMsAdmin)
        : null,
    }))
    .filter((r) => {
      if (!query) return true;
      return (
        (r.full_name ?? "").toLowerCase().includes(query) ||
        r.email.toLowerCase().includes(query) ||
        (r.phone ?? "").replace(/\D/g, "").includes(query.replace(/\D/g, "") || "\u0000")
      );
     })
    .filter((r) => {
      // Filtros por característica (selects de la sección "Usuarios").
      if (rol && r.role !== rol) return false;
      if (estado === "activa" && (r.deactivated_at || r.account_closed_at)) return false;
      if (estado === "archivada" && !r.deactivated_at && !r.account_closed_at) return false;
      if (arch === "retencion" && !(r.deactivated_at && !r.retention?.readyForReview)) return false;
      if (arch === "lista" && !(r.deactivated_at && r.retention?.readyForReview)) return false;
      if (sus) {
        const st = r.therapist?.subscription_status ?? null;
        if (sus === "cancelacion") {
          if (!(r.therapist?.subscription_cancel_at && st === "active")) return false;
        } else if (sus === "ninguna") {
          if (!r.therapist || (st && st !== "inactive")) return false;
        } else if (st !== sus) return false;
      }
      if (stripeFilter) {
        if (!r.therapist) return false;
        if (stripeFilter === "si" && !r.therapist.stripe_connect_charges_enabled) return false;
        if (stripeFilter === "no" && r.therapist.stripe_connect_charges_enabled) return false;
      }
      if (verif) {
        if (!r.therapist) return false;
        const v = r.therapist.verification_status;
        if (verif === "verificado" && v !== "verified") return false;
        if (verif === "rechazado" && v !== "rejected") return false;
        if (verif === "docs" && !awaitingReviewIds.has(r.id)) return false;
        if (verif === "sin_docs" && !(v === "pending" && !awaitingReviewIds.has(r.id))) return false;
      }
      return true;
    });

  // Ficha de un usuario (?ficha=<id>): solo se calcula cuando se pide, para no
  // consultar todas las tablas en cada visita al panel.
  const fichaAuth = ficha ? (authUsers?.users ?? []).find((u) => u.id === ficha) : undefined;
  const userDetail = ficha
    ? await getUserDetail(
        ficha,
        fichaAuth
          ? {
              id: fichaAuth.id,
              email: fichaAuth.email,
              created_at: fichaAuth.created_at,
              last_sign_in_at: fichaAuth.last_sign_in_at,
              providers: ((fichaAuth.app_metadata?.providers as string[] | undefined) ??
                (fichaAuth.app_metadata?.provider ? [String(fichaAuth.app_metadata.provider)] : [])) as string[],
            }
          : null
      )
    : null;

  // Mismo patrón de búsqueda por nombre/correo que "Gestión de usuarios",
  // pero con su propio parámetro (?qc=) para no pisarse con el de esa
  // pestaña si ambas quedan con texto buscado a la vez.
  const queryComs = (qc ?? "").trim().toLowerCase();
  const comsUserRows = (profiles ?? [])
    .map((p) => ({ id: p.id, full_name: p.full_name, email: emailById.get(p.id) ?? "" }))
    .filter((r) => {
      if (!queryComs) return false; // sin buscar nada, no listamos a todo el mundo de una vez
      return (r.full_name ?? "").toLowerCase().includes(queryComs) || r.email.toLowerCase().includes(queryComs);
    });

  const selectedComsUser = uid
    ? {
        id: uid,
        full_name: (profiles ?? []).find((p) => p.id === uid)?.full_name ?? null,
        email: emailById.get(uid) ?? "",
      }
    : null;

  // Pestaña Insights (KPIs para dirección): solo se calcula cuando se está
  // viendo (?tab=insights), para no cargar todas las tablas en cada visita al
  // panel. Cambiar de pestaña vuelve a pedir la página con ese parámetro.
  const insightsPeriodKey = ["7", "30", "90", "todo"].includes(dias ?? "") ? (dias as string) : "30";
  const insightsPromise = timed("insights", getInsights({
          days: insightsPeriodKey === "todo" ? null : Number(insightsPeriodKey),
          includeTests: pruebas === "1",
          authUsers: (authUsers?.users ?? []).map((u) => ({
            id: u.id,
            email: u.email,
            last_sign_in_at: u.last_sign_in_at,
          })),
        }));

  // Embudo de terapeutas (siempre sin cuentas de prueba). Guarda los cambios de etapa al calcularse.
  const pipelinePromise = timed("embudo", loadPipeline({ sync: true }));

  // Pestaña Bitácora: solo se consulta al abrirla (?tab=bitacora).
  const auditPromise = Promise.resolve(
    serviceClient
      .from("admin_audit_log")
      .select("id, created_at, actor_email, action, target_email, details")
      .order("created_at", { ascending: false })
      .limit(200)
  ).then((r) => r.data ?? []);

  // Pestaña Salud: se calcula al abrirla (?tab=salud), igual que el correo diario.
  const healthPromise = timed("salud", collectHealthSections(serviceClient));

  // Pestaña Finanzas: libro de caja manual + cobros de Stripe y comisiones.
  const financePromise = timed("finanzas", loadFinance());

  const tabs: PanelTab[] = [
    {
      key: "insights",
      label: "Insights",
      content: (
        <>
          <Suspense fallback={<p className="text-[0.9rem] text-[#7C877F]">Cargando embudo…</p>}>
            <PipelineLoader promise={pipelinePromise} />
          </Suspense>
          <h2 className="mb-3 mt-10 font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Insights generales</h2>
          <Suspense fallback={<p className="text-[0.9rem] text-[#7C877F]">Cargando insights…</p>}>
            <InsightsLoader promise={insightsPromise} periodKey={insightsPeriodKey} />
          </Suspense>
        </>
      ),
    },
    {
      key: "contenido",
      label: "Panel de contenido",
      content: (
        <ContenidoTab
          specialties={specialties ?? []}
          videos={videos}
          guardado={guardado}
          eliminado={eliminado}
          error={error}
        />
      ),
    },
    {
      key: "usuarios",
      label: "Usuarios",
      content: (
        <UsuariosTab
          rows={userRows}
          q={q}
          detail={userDetail}
          desactivado={desactivado}
          citasInfo={citas !== undefined ? { citas: Number(citas) || 0, reembolsos: Number(reembolsos) || 0, fallidos: Number(reembolsos_fallidos) || 0 } : null}
          reactivado={reactivado}
          resetpw={resetpw}
          error={error}
          pendingTherapists={therapistsForReview.filter((t) => awaitingReviewIds.has(t.id))}
          withoutDocsCount={(therapistRows ?? []).filter((t) => t.verification_status === "pending" && !awaitingReviewIds.has(t.id)).length}
          emailById={emailById}
          documentsByTherapist={documentsByTherapist}
          awaitingReviewIds={awaitingReviewIds}
          verificacionActualizada={verificacion_actualizada}
          filters={{ rol, estado, sus, stripe: stripeFilter, verif, arch }}
        />
      ),
    },
    {
      key: "whatsapp",
      label: "WhatsApp manual",
      content: (
        <AdminWhatsappTool
          users={(profiles ?? [])
            .filter((p) => p.role !== "admin")
            .map((p) => ({
              id: p.id,
              name: p.full_name ?? "",
              email: emailById.get(p.id) ?? "",
              phone: p.phone ?? null,
              role: p.role,
              optIn: waOptInIds.has(p.id),
            }))}
        />
      ),
    },
    {
      key: "comunicaciones",
      label: "Comunicaciones",
      content: (
        <ComunicacionesTab
          qc={qc}
          matches={comsUserRows}
          selectedUser={selectedComsUser}
          emails={emailLogRows ?? []}
        />
      ),
    },
    {
      key: "finanzas",
      label: "Finanzas",
      content: (
        <Suspense fallback={<p className="text-[0.9rem] text-[#7C877F]">Cargando finanzas…</p>}>
          <FinanzasLoader promise={financePromise} />
        </Suspense>
      ),
    },
    {
      key: "salud",
      label: "Salud",
      content: (
        <Suspense fallback={<p className="text-[0.9rem] text-[#7C877F]">Cargando salud del entorno…</p>}>
          <HealthLoader promise={healthPromise} />
        </Suspense>
      ),
    },
    {
      key: "bitacora",
      label: "Bitácora",
      content: (
        <Suspense fallback={<p className="text-[0.9rem] text-[#7C877F]">Cargando bitácora…</p>}>
          <AuditLoader promise={auditPromise} />
        </Suspense>
      ),
    },
  ];

  const initialTabKey =tabs.some((t) => t.key === tab) ? (tab as string) : "insights";

  return (
    <>
      <SiteHeader />

      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[980px]">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">
            Panel de administración
          </p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.3rem]">
            Todo en un solo lugar
          </h1>

          <div className="mt-8">
            <PanelTabs
              tabs={tabs}
              initialTabKey={initialTabKey}
              // Cambiar de pestaña no navega (en el iPhone la navegación interna cerraba la página): todo el
              // contenido ya viene en la página y solo se actualiza la dirección con la API del navegador.
              softUrl
            />
          </div>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}

function ContenidoTab({
  specialties,
  videos,
  guardado,
  eliminado,
  error,
}: {
  specialties: { id: string; nombre_coloquial: string }[];
  videos: VideoRow[];
  guardado?: string;
  eliminado?: string;
  error?: string;
}) {
  return (
    <div>
      <p className="text-[0.95rem] text-[#3E4B44]">
        Cada video puede tener una o varias palabras clave. Aparecen en el buscador cuando alguien
        filtra por alguna de ellas, para que llegue más preparad@ a su consulta.
      </p>

      {guardado === "1" && <Banner>Video agregado.</Banner>}
      {eliminado === "1" && <Banner>Video eliminado.</Banner>}
      {error === "1" && <Banner tone="error">Falta título, link o al menos una palabra clave.</Banner>}

      <form
        action={addEducationalContent}
        className="signature-corner mt-6 space-y-4 rounded-[28px] border border-line bg-card p-7"
      >
        <h2 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">
          Agregar video
        </h2>

        <Field label="Título">
          <input
            name="title"
            required
            className="input-lemy"
            placeholder="Ej. Qué es la ansiedad y cómo se siente"
          />
        </Field>

        <div>
          <span className="mb-2 block text-[0.85rem] font-medium text-forest">
            Palabras clave (elige todas las que apliquen)
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {specialties.map((s) => (
              <label key={s.id} className="flex items-center gap-2.5 text-[0.88rem] text-[#3E4B44]">
                <input type="checkbox" name="specialties" value={s.id} className="h-4 w-4 accent-forest" />
                {s.nombre_coloquial}
              </label>
            ))}
          </div>
        </div>

        <Field label="Plataforma">
          <select name="platform" defaultValue="youtube" className="input-lemy">
            {PLATFORMS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Link del video" hint="No hace falta que empiece con https:// — lo agregamos nosotros">
          <input name="url" type="text" required className="input-lemy" placeholder="youtube.com/..." />
        </Field>

        <Field
          label="Thumbnail (opcional)"
          hint="Solo hace falta para Instagram/TikTok — en YouTube la tomamos automáticamente. Si la dejas vacía, se usa una portada ilustrada de Lemy."
        >
          <input name="thumbnail_url" type="text" className="input-lemy" placeholder="Link a una imagen (opcional)" />
        </Field>

        <SubmitButton pendingText="Guardando…">Guardar video</SubmitButton>
      </form>

      <div className="mt-8 space-y-3">
        {videos.length === 0 && (
          <p className="text-[0.9rem] text-[#5A665F]">Todavía no has agregado ningún video.</p>
        )}

        {videos.map((v) => (
          <div
            key={v.id}
            className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-card px-5 py-4"
          >
            <div className="min-w-0">
              <p className="truncate text-[0.95rem] font-medium text-forest">{v.title}</p>
              <p className="mt-0.5 truncate text-[0.8rem] text-[#5A665F]">
                {(v.educational_content_specialties ?? [])
                  .map((es) => es.specialty?.nombre_coloquial)
                  .filter(Boolean)
                  .join(", ") || "—"}{" "}
                · {v.platform}
              </p>
            </div>
            <div className="flex flex-none items-center gap-4">
              <a
                href={v.url}
                target="_blank"
                rel="noreferrer"
                className="text-[0.85rem] font-medium text-forest hover:text-rose-deep"
              >
                Ver ↗
              </a>
              <form action={deleteEducationalContent}>
                <input type="hidden" name="id" value={v.id} />
                <button type="submit" className="text-[0.85rem] font-medium text-rose-deep hover:text-[#a86356]">
                  Eliminar
                </button>
              </form>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function VerificacionesTab({
  therapists,
  emailById,
  documentsByTherapist,
  awaitingReviewIds,
  verificacionActualizada,
  withoutDocsCount,
}: {
  therapists: {
    id: string;
    display_name: string;
    verification_status: string;
    verified_by: string | null;
    verified_at: string | null;
  }[];
  emailById: Map<string, string>;
  documentsByTherapist: Map<string, DocLinks>;
  awaitingReviewIds: Set<string>;
  verificacionActualizada?: string;
  withoutDocsCount?: number;
}) {
  const awaitingCount = awaitingReviewIds.size;

  return (
    <div>
      <p className="text-[0.95rem] text-[#3E4B44]">
        {awaitingCount === 0
          ? "No hay verificaciones esperando revisión."
          : awaitingCount === 1
            ? "1 terapeuta subió sus documentos y espera revisión."
            : `${awaitingCount} terapeutas subieron sus documentos y esperan revisión.`}
        {withoutDocsCount ? ` (${withoutDocsCount} más aún no suben sus documentos.)` : ""}
      </p>

      {verificacionActualizada === "1" && <Banner>Verificación actualizada.</Banner>}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[480px] text-left text-[0.85rem]">
          <thead className="bg-forest/[0.04] text-[0.72rem] uppercase tracking-[0.06em] text-[#7C877F]">
            <tr>
              <th className="px-4 py-3">Terapeuta</th>
              <th className="px-4 py-3">Estado</th>
            </tr>
          </thead>
          <tbody>
            {therapists.map((t) => (
              <tr
                key={t.id}
                className={`border-t border-line ${awaitingReviewIds.has(t.id) ? "bg-rose/15" : ""}`}
              >
                <td className="px-4 py-3 text-forest">
                  {t.display_name || "—"}
                  {awaitingReviewIds.has(t.id) && (
                    <span className="ml-2 rounded-full bg-rose-deep px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.04em] text-white">
                      Docs enviados
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <VerificationReviewButton
                    highlight={awaitingReviewIds.has(t.id)}
                    therapistId={t.id}
                    name={t.display_name || "—"}
                    status={t.verification_status}
                    verifiedByEmail={t.verified_by ? emailById.get(t.verified_by) ?? null : null}
                    verifiedAt={t.verified_at}
                    documents={
                      documentsByTherapist.get(t.id) ?? { cedula: null, identificacion: null, titulo: null }
                    }
                  />
                </td>
              </tr>
            ))}
            {therapists.length === 0 && (
              <tr>
                <td colSpan={2} className="px-4 py-6 text-center text-[#8B978F]">
                  Nada pendiente por ahora.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UsuariosTab({
  rows,
  q,
  detail,
  desactivado,
  citasInfo,
  reactivado,
  resetpw,
  error,
  pendingTherapists,
  withoutDocsCount,
  emailById,
  documentsByTherapist,
  awaitingReviewIds,
  verificacionActualizada,
  filters,
}: {
  pendingTherapists: {
    id: string;
    display_name: string;
    verification_status: string;
    verified_by: string | null;
    verified_at: string | null;
  }[];
  withoutDocsCount: number;
  emailById: Map<string, string>;
  documentsByTherapist: Map<string, DocLinks>;
  awaitingReviewIds: Set<string>;
  verificacionActualizada?: string;
  filters: { rol?: string; estado?: string; sus?: string; stripe?: string; verif?: string; arch?: string };
  rows: {
    id: string;
    role: string;
    full_name: string | null;
    deactivated_at: string | null;
    account_closed_at?: string | null;
    retention: RetentionInfo | null;
    email: string;
    therapist: {
      subscription_status: string | null;
      subscription_plan: string | null;
      subscription_cancel_at?: string | null;
      stripe_connect_charges_enabled: boolean;
      verification_status: string;
      verified_by?: string | null;
      verified_at?: string | null;
      display_name?: string;
    } | null;
  }[];
  q?: string;
  detail: UserDetail | null;
  desactivado?: string;
  citasInfo?: { citas: number; reembolsos: number; fallidos: number } | null;
  reactivado?: string;
  resetpw?: string;
  error?: string;
}) {
  const query = (q ?? "").trim();
  const backHref = `/dashboard/admin?tab=usuarios${query ? `&q=${encodeURIComponent(query)}` : ""}`;

  return (
    <div>
      {detail && <AdminUserDetail data={detail} backHref={backHref} resetpw={resetpw} />}

      <h2 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Verificaciones pendientes</h2>
      <div className="mt-3">
        <VerificacionesTab
          therapists={pendingTherapists}
          emailById={emailById}
          documentsByTherapist={documentsByTherapist}
          awaitingReviewIds={awaitingReviewIds}
          verificacionActualizada={verificacionActualizada}
          withoutDocsCount={withoutDocsCount}
        />
      </div>

      <h2 className="mt-12 font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Usuarios</h2>
      <p className="mt-3 text-[0.9rem] text-[#7C877F]">
        {rows.length} cuenta{rows.length === 1 ? "" : "s"}
        {query && ` que coinciden con "${query}"`}
      </p>

      {desactivado === "1" && (
        <Banner>Cuenta archivada. Sus datos y expedientes se conservan; puedes reactivarla cuando quieras.</Banner>
      )}
      {desactivado === "2" && (
        <Banner>
          Cuenta archivada y suscripción cancelada en Stripe (sin más cobros). Sus datos y expedientes se conservan; si la
          reactivas, tendrá que contratar el plan de nuevo.
        </Banner>
      )}
      {citasInfo && citasInfo.citas > 0 && (
        <Banner>
          Se cancelaron {citasInfo.citas} cita{citasInfo.citas === 1 ? "" : "s"} futura{citasInfo.citas === 1 ? "" : "s"} y se avisó a
          sus pacientes. Reembolsos con tarjeta: {citasInfo.reembolsos}.
        </Banner>
      )}
      {citasInfo && citasInfo.fallidos > 0 && (
        <Banner tone="error">
          {citasInfo.fallidos} reembolso{citasInfo.fallidos === 1 ? "" : "s"} no se pudo{citasInfo.fallidos === 1 ? "" : "ieron"} hacer solo.
          Revísalo{citasInfo.fallidos === 1 ? "" : "s"} en el panel de Stripe del terapeuta o reembolsa a mano.
        </Banner>
      )}
      {desactivado === "3" && (
        <Banner>
          Suscripción cancelada al final del periodo pagado. La cuenta sigue activa y la persona recibió un correo.
        </Banner>
      )}
      {error === "stripecancel" && (
        <Banner tone="error">No se pudo programar la cancelación en Stripe. Intenta de nuevo o cancélala a mano en Stripe.</Banner>
      )}
      {error === "sinsub" &&<Banner tone="error">Esa persona no tiene una suscripción que cancelar.</Banner>}
      {error === "stripe" && (
        <Banner tone="error">
          La cuenta se desactivó, pero NO se pudo cancelar la suscripción en Stripe. Cancélala a mano en el panel de Stripe para
          que no se le siga cobrando.
        </Banner>
      )}
      {reactivado === "1" && <Banner>Cuenta reactivada.</Banner>}
      {error === "self" && (
        <Banner tone="error">No puedes desactivar tu propia cuenta de admin desde aquí.</Banner>
      )}

      <form key={`q-${q ?? ""}`} method="GET" className="mt-6 flex gap-2.5">
        <input type="hidden" name="tab" value="usuarios" />
        <input
          type="text"
          name="q"
          defaultValue={q ?? ""}
          placeholder="Buscar por nombre, correo o teléfono…"
          className="input-lemy flex-1"
        />
        <button
          type="submit"
          className="rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-sage-white hover:bg-forest-deep"
        >
          Buscar
        </button>
      </form>

      <form
        key={JSON.stringify([q ?? "", filters])}
        method="GET"
        className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
      >
        <input type="hidden" name="tab" value="usuarios" />
        {q ? <input type="hidden" name="q" value={q} /> : null}
        {[
          { name: "rol", label: "Rol", value: filters.rol, opts: [["patient", "Paciente"], ["therapist", "Terapeuta"], ["admin", "Admin"]] },
          { name: "estado", label: "Estado", value: filters.estado, opts: [["activa", "Activa"], ["archivada", "Archivada"]] },
          {
            name: "sus",
            label: "Suscripción",
            value: filters.sus,
            opts: [
              ["active", "Activa"],
              ["trialing", "Prueba"],
              ["past_due", "Pago atrasado"],
              ["canceled", "Cancelada"],
              ["cancelacion", "Cancelación programada"],
              ["ninguna", "Sin suscripción"],
            ],
          },
          { name: "stripe", label: "Stripe Connect", value: filters.stripe, opts: [["si", "Conectado"], ["no", "No conectado"]] },
          {
            name: "verif",
            label: "Verificación",
            value: filters.verif,
            opts: [
              ["verificado", "Verificado"],
              ["docs", "Docs enviados (por revisar)"],
              ["sin_docs", "Sin documentos"],
              ["rechazado", "Rechazado"],
            ],
          },
          {
            name: "arch",
            label: "Archivado",
            value: filters.arch,
            opts: [["retencion", "En retención"], ["lista", "Lista para revisión de eliminación"]],
          },
        ].map((f) => (
          <label key={f.name} className="text-[0.72rem] uppercase tracking-[0.06em] text-[#7C877F]">
            {f.label}
            <select name={f.name} defaultValue={f.value ?? ""} className="input-lemy mt-1 w-full text-[0.82rem] normal-case tracking-normal text-[#3E4B44]">
              <option value="">Todos</option>
              {f.opts.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div className="col-span-2 flex items-end gap-3 sm:col-span-3 lg:col-span-6">
          <button
            type="submit"
            className="rounded-full bg-forest px-5 py-2 text-sm font-semibold text-sage-white hover:bg-forest-deep"
          >
            Filtrar
          </button>
          <Link href={`/dashboard/admin?tab=usuarios${q ? `&q=${encodeURIComponent(q)}` : ""}`} className="text-[0.82rem] text-[#7C877F] underline">
            Limpiar filtros
          </Link>
        </div>
      </form>

      <p className="mt-3 text-[0.8rem] text-[#8B978F]">
        Toca el nombre de alguien (o &quot;Ver ficha&quot;) para ver todo el detalle de su cuenta.
      </p>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[720px] text-left text-[0.85rem]">
          <thead className="bg-forest/[0.04] text-[0.72rem] uppercase tracking-[0.06em] text-[#7C877F]">
            <tr>
              <th className="px-4 py-3">Nombre</th>
              <th className="px-4 py-3">Correo</th>
              <th className="px-4 py-3">Rol</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Suscripción / Stripe</th>
              <th className="px-4 py-3">Verificación</th>
              <th className="px-4 py-3">Acción</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-4 py-3 text-forest">
                  <Link
                    href={`/dashboard/admin?tab=usuarios&ficha=${r.id}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                    className="underline decoration-forest/30 underline-offset-2 hover:decoration-forest"
                  >
                    {r.full_name || "—"}
                  </Link>
                </td>
                <td className="px-4 py-3 text-[#5A665F]">{r.email}</td>
                <td className="px-4 py-3">{ROLE_LABEL[r.role] ?? r.role}</td>
                <td className="px-4 py-3">
                  {r.deactivated_at ? (
                    <>
                      <span className="text-rose-deep">Archivada</span>
                      {r.retention && (
                        <span className="mt-0.5 block text-[0.72rem] text-[#8B978F]">
                          {r.retention.readyForReview
                            ? "Lista para revisión de eliminación"
                            : `Revisión de eliminación: ${formatRetentionDate(r.retention.reviewOn)}`}
                        </span>
                      )}
                    </>
                  ) : r.account_closed_at ? (
                    <>
                      <span className="text-rose-deep">Cerrada por el usuario</span>
                      <span className="mt-0.5 block text-[0.72rem] text-[#8B978F]">No puede iniciar sesión · se purga a los 90 días</span>
                    </>
                  ) : (
                    <span className="text-forest">Activa</span>
                  )}
                </td>
                <td className="px-4 py-3 text-[#5A665F]">
                  {r.therapist ? (
                    <>
                      {SUB_LABEL[r.therapist.subscription_status ?? "inactive"] ?? "—"}
                      {r.therapist.subscription_plan ? ` (${r.therapist.subscription_plan})` : ""}
                      {" · Stripe Connect: "}
                      {r.therapist.stripe_connect_charges_enabled ? "conectado" : "no conectado"}
                      {r.therapist.subscription_cancel_at && r.therapist.subscription_status === "active" && (
                        <span className="mt-0.5 block text-[0.72rem] font-medium text-rose-deep">
                          Cancelación programada: termina el {formatRetentionDate(new Date(r.therapist.subscription_cancel_at))}
                        </span>
                      )}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3">
                  {r.therapist ? (
                    <VerificationReviewButton
                      highlight={awaitingReviewIds.has(r.id)}
                      therapistId={r.id}
                      name={r.full_name || "—"}
                      status={r.therapist.verification_status}
                      verifiedByEmail={r.therapist.verified_by ? emailById.get(r.therapist.verified_by) ?? null : null}
                      verifiedAt={r.therapist.verified_at ?? null}
                      documents={documentsByTherapist.get(r.id) ?? { cedula: null, identificacion: null, titulo: null }}
                    />
                  ) : (
                    <span className="text-[#B7C0BB]">—</span>
                  )}
                </td>
                <td className="space-y-1.5 px-4 py-3">
                  <Link
                    href={`/dashboard/admin?tab=usuarios&ficha=${r.id}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                    className="block text-[0.8rem] font-medium text-forest underline"
                  >
                    Ver ficha
                  </Link>
                  {r.role === "admin" ? (
                    <span className="text-[#B7C0BB]">—</span>
                  ) : r.deactivated_at || r.account_closed_at ? (
                    <form action={reactivateUser}>
                      <input type="hidden" name="user_id" value={r.id} />
                      <button
                        type="submit"
                        className="rounded-full border border-forest/30 px-4 py-1.5 text-[0.8rem] font-medium text-forest hover:bg-forest/[0.06]"
                      >
                        Reactivar
                      </button>
                    </form>
                  ) : (
                    <>
                      {r.therapist?.subscription_status === "active" && !r.therapist.subscription_cancel_at && (
                        <form action={cancelUserSubscription}>
                          <input type="hidden" name="user_id" value={r.id} />
                          <ConfirmSubmitButton
                            confirmMessage={`¿Cancelar la suscripción de ${r.full_name || r.email} al final de su periodo pagado? Conserva el acceso a su cuenta y se le avisa por correo.`}
                            className="rounded-full border border-forest/30 px-4 py-1.5 text-[0.8rem] font-medium text-forest hover:bg-forest/[0.06]"
                          >
                            Cancelar suscripción
                          </ConfirmSubmitButton>
                        </form>
                      )}
                      <form action={deactivateUser}>
                        <input type="hidden" name="user_id" value={r.id} />
                        <ConfirmSubmitButton
                          confirmMessage={`¿Archivar la cuenta de ${r.full_name || r.email}? No podrá iniciar sesión y su perfil se oculta. Si tiene suscripción, se cancela de inmediato (sin reembolso). Sus citas futuras se cancelan, se reembolsa lo pagado con tarjeta y se avisa a sus pacientes. Sus datos y expedientes se conservan y tú puedes reactivarla cuando quieras.`}
                          className="rounded-full border border-rose-deep/30 px-4 py-1.5 text-[0.8rem] font-medium text-rose-deep hover:bg-rose/10"
                        >
                          Desactivar (archivar)
                        </ConfirmSubmitButton>
                      </form>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Historial de correos por usuario — a petición de Gustavo (2026-09-27),
// para poder revisar el contenido exacto de un correo cuando un cliente
// habla haciendo referencia a "el correo que me llegó tal día". Solo trae
// correos mandados DESPUÉS de que se agregó email_log (migración
// 0043) — no hay forma de recuperar contenido de correos anteriores.
function BitacoraTab({
  rows,
}: {
  rows: { id: string; created_at: string; actor_email: string | null; action: string; target_email: string | null; details: unknown }[];
}) {
  return (
    <div>
      <p className="text-[0.85rem] text-[#5A665F]">
        Últimas {rows.length} acciones del equipo sobre cuentas (archivar, reactivar, cancelar suscripción, verificaciones). Horas en CDMX.
      </p>
      <div className="mt-4 space-y-2">
        {rows.map((r) => {
          const details = (r.details && typeof r.details === "object" ? r.details : {}) as Record<string, unknown>;
          const extra = Object.entries(details)
            .filter(([, v]) => v !== null && v !== "" && v !== undefined)
            .map(([k, v]) => `${k}: ${String(v)}`)
            .join(" · ");
          return (
            <div key={r.id} className="rounded-2xl border border-line bg-card px-5 py-3">
              <p className="text-[0.9rem] font-medium text-forest">
                {ADMIN_ACTION_LABEL[r.action] ?? r.action}
                {r.target_email ? ` — ${r.target_email}` : ""}
              </p>
              <p className="mt-0.5 text-[0.78rem] text-[#8B978F]">
                {new Date(r.created_at).toLocaleString("es-MX", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "America/Mexico_City",
                })}
                {" · por "}
                {r.actor_email ?? "—"}
              </p>
              {extra && <p className="mt-1 break-words text-[0.76rem] text-[#7C877F]">{extra}</p>}
            </div>
          );
        })}
        {rows.length === 0 && (
          <p className="rounded-2xl border border-line px-5 py-6 text-center text-[0.85rem] text-[#8B978F]">
            Todavía no hay acciones registradas.
          </p>
        )}
      </div>
    </div>
  );
}

function ComunicacionesTab({
  qc,
  matches,
  selectedUser,
  emails,
}: {
  qc?: string;
  matches: { id: string; full_name: string | null; email: string }[];
  selectedUser: { id: string; full_name: string | null; email: string } | null;
  emails: { id: string; notification_type: string; subject: string; html: string; sent_at: string }[];
}) {
  return (
    <div>
      <AdminRecoverAppointment />
      <p className="text-[0.95rem] text-[#3E4B44]">
        Busca a un usuario para ver los correos que le hemos mandado, con el contenido exacto de cada
        uno.
      </p>

      <form method="GET" className="mt-6 flex gap-2.5">
        <input type="hidden" name="tab" value="comunicaciones" />
        <input
          type="text"
          name="qc"
          defaultValue={qc ?? ""}
          placeholder="Buscar por nombre o correo…"
          className="input-lemy flex-1"
        />
        <button
          type="submit"
          className="rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-sage-white hover:bg-forest-deep"
        >
          Buscar
        </button>
      </form>

      {qc && !selectedUser && (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[480px] text-left text-[0.85rem]">
            <thead className="bg-forest/[0.04] text-[0.72rem] uppercase tracking-[0.06em] text-[#7C877F]">
              <tr>
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Correo</th>
                <th className="px-4 py-3">Acción</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <td className="px-4 py-3 text-forest">{m.full_name || "—"}</td>
                  <td className="px-4 py-3 text-[#5A665F]">{m.email}</td>
                  <td className="px-4 py-3">
                    <a
                      href={`?tab=comunicaciones&qc=${encodeURIComponent(qc)}&uid=${m.id}`}
                      className="text-[0.85rem] font-medium text-forest hover:text-rose-deep"
                    >
                      Ver correos →
                    </a>
                  </td>
                </tr>
              ))}
              {matches.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-[#8B978F]">
                    Nadie coincide con &quot;{qc}&quot;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {selectedUser && (
        <div className="mt-6">
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-forest/[0.04] px-5 py-4">
            <div>
              <p className="font-medium text-forest">{selectedUser.full_name || "—"}</p>
              <p className="text-[0.85rem] text-[#5A665F]">{selectedUser.email}</p>
            </div>
            <a
              href="?tab=comunicaciones"
              className="text-[0.85rem] font-medium text-forest hover:text-rose-deep"
            >
              ← Buscar a alguien más
            </a>
          </div>

          <p className="mt-5 text-[0.85rem] text-[#7C877F]">
            {emails.length} correo{emails.length === 1 ? "" : "s"} registrado{emails.length === 1 ? "" : "s"}
            {emails.length > 0 && " · haz clic en uno para ver el contenido completo"}
          </p>

          <div className="mt-3 space-y-2.5">
            {emails.map((e) => (
              <details
                key={e.id}
                className="group overflow-hidden rounded-2xl border border-line bg-card"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-[0.9rem] font-medium text-forest">{e.subject}</p>
                    <p className="mt-0.5 text-[0.78rem] text-[#8B978F]">
                      {new Date(e.sent_at).toLocaleString("es-MX", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "America/Mexico_City",
                      })}
                      {" · "}
                      {e.notification_type}
                    </p>
                  </div>
                  <span className="flex-none text-[0.8rem] text-forest group-open:hidden">Ver →</span>
                  <span className="hidden flex-none text-[0.8rem] text-forest group-open:inline">Ocultar</span>
                </summary>
                <div className="border-t border-line">
                  <iframe
                    srcDoc={e.html}
                    sandbox=""
                    title={e.subject}
                    className="h-[520px] w-full bg-white"
                  />
                </div>
              </details>
            ))}
            {emails.length === 0 && (
              <p className="rounded-2xl border border-line px-5 py-6 text-center text-[0.85rem] text-[#8B978F]">
                No hay correos registrados para este usuario todavía (solo se guardan los mandados
                después de activar este historial).
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[0.85rem] font-medium text-forest">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[0.78rem] text-[#7C877F]">{hint}</span>}
    </label>
  );
}

function Banner({ children, tone = "ok" }: { children: ReactNode; tone?: "ok" | "error" }) {
  return (
    <p
      className={`mt-4 rounded-2xl border px-5 py-3 text-[0.9rem] ${
        tone === "error"
          ? "border-rose-deep/40 bg-rose/10 text-rose-deep"
          : "border-line bg-forest/[0.06] text-forest"
      }`}
    >
      {children}
    </p>
  );
}
