import { createServiceClient } from "@/lib/supabase/service";
import { isTestAccount } from "@/lib/admin-insights";
import { STAGES, STAGE_LABEL, type FollowupKey, type PipelineRow, type PipelineSummary, type StageKey } from "@/lib/pipeline-stages";

export { STAGES, STAGE_LABEL } from "@/lib/pipeline-stages";
export type { FollowupKey, PipelineRow, PipelineSummary, StageKey } from "@/lib/pipeline-stages";

// Pipeline de terapeutas (embudo). TODO se calcula con datos que Lemy ya tiene; nadie mueve
// nada a mano. Las cuentas de prueba se excluyen SIEMPRE (no hay interruptor).
//
// Etapas (en orden) y cómo se detectan:
//   registrado   Cuenta creada con rol terapeuta; aún sin datos de perfil ni onboarding.
//   onboarding   Onboarding sin terminar (ya empezó a llenar su perfil).
//   documentos   Onboarding terminado o documentos subidos, pero sin verificar.
//   verificado   Verificación aprobada (publicado o no).
//   listo        Verificado, publicado y con disponibilidad configurada.
//   activado     Ya recibió su primera cita (solicitud o pagada).
//   prueba       Plan elegido con tarjeta, todavía dentro de sus 15 días gratis (sin primer cobro).
//   cliente      Plan vigente con primer cobro hecho (en Lemy "trialing" se guarda como "active",
//                por eso el primer cobro se infiere: la prueba ya terminó).
//   retenido     Cliente 2 meses o más, con citas en los últimos 30 días.
//   salida       Sin plan activo (día 1 en adelante): canceló, la prueba venció sin plan o la
//                cuenta se archivó/cerró.
// Embajador (recomendó a un terapeuta que se registró) y Resurrección (salió y regresó) NO son
// etapas: son marcas que acompañan a la etapa actual.

const DAY = 24 * 60 * 60 * 1000;
const MAX_ROWS = 50_000;

type Row = Record<string, unknown>;
const ts = (v: unknown) => (v ? new Date(String(v)).getTime() : NaN);

async function fetchAll(build: (a: number, b: number) => PromiseLike<{ data: Row[] | null }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += 1000) {
    const { data } = await build(from, from + 999);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

type Computed = Omit<PipelineRow, "since" | "daysInStage" | "resurrected"> & { sinceGuess: number };
type Ambiguous = { id: string; name: string; patientAppointments: number; createdAt: string };

// Calcula la etapa de cada terapeuta (sin guardar nada).
async function computeStages(db: ReturnType<typeof createServiceClient>) {
  const now = Date.now();
  const [therapists, profiles, creds, slots, appts, usersRes] = await Promise.all([
    fetchAll((a, b) =>
      db
        .from("therapists")
        .select(
          "id, display_name, created_at, subscription_status, subscription_plan, trial_ends_at, is_published, verification_status, verified_at, subscription_cancel_at, subscription_past_due_since, subscription_current_period_end, referred_by, photo_url, bio, tagline, profession, first_paid_at"
        )
        .range(a, b)
    ),
    fetchAll((a, b) =>
      db.from("profiles").select("id, full_name, role, created_at, onboarding_completed_at, deactivated_at, account_closed_at, utm_source").range(a, b)
    ).catch(async () =>
      // Si la migración 0046 (utm) aún no está, se pide sin origen.
      fetchAll((a, b) => db.from("profiles").select("id, full_name, role, created_at, onboarding_completed_at, deactivated_at, account_closed_at").range(a, b))
    ),
    fetchAll((a, b) => db.from("therapist_credentials").select("therapist_id, tipo, documento_url").in("tipo", ["cedula", "identificacion"]).not("documento_url", "is", null).range(a, b)),
    fetchAll((a, b) => db.from("availability_slots").select("therapist_id").range(a, b)),
    fetchAll((a, b) => db.from("appointments").select("therapist_id, patient_id, status, created_at, scheduled_at").range(a, b)),
    db.auth.admin.listUsers({ perPage: 1000 }),
  ]);

  const emailById = new Map((usersRes.data?.users ?? []).map((u) => [u.id, (u.email ?? "").toLowerCase()]));
  const profileById = new Map(profiles.map((p) => [String(p.id), p]));

  const docs = new Map<string, Set<string>>();
  for (const c of creds) {
    const k = String(c.therapist_id);
    (docs.get(k) ?? docs.set(k, new Set()).get(k)!).add(String(c.tipo));
  }
  const hasSlots = new Set(slots.map((s) => String(s.therapist_id)));

  // Citas "reales": no canceladas ni con el pago sin completar.
  const patientAppts = new Map<string, number>(); // citas que la cuenta agendó COMO PACIENTE
  for (const a of appts) {
    patientAppts.set(String(a.patient_id), (patientAppts.get(String(a.patient_id)) ?? 0) + 1);
  }
  const firstAppt = new Map<string, number>();
  const lastHeld = new Map<string, number>();
  for (const a of appts) {
    const id = String(a.therapist_id);
    if (a.status !== "cancelled" && a.status !== "pending_payment") {
      const c = ts(a.created_at);
      if (!firstAppt.has(id) || c < firstAppt.get(id)!) firstAppt.set(id, c);
    }
    if (a.status === "confirmed" || a.status === "completed") {
      const s = ts(a.scheduled_at);
      if (s <= now && (!lastHeld.has(id) || s > lastHeld.get(id)!)) lastHeld.set(id, s);
    }
  }

  const referrers = new Set(therapists.map((t) => String(t.referred_by ?? "")).filter(Boolean));

  const out: Computed[] = [];
  const ambiguous: Ambiguous[] = [];
  const meta = new Map<string, { createdAt: number; verifiedAt: number; firstAppt: number | null; trialEnds: number; subscribedLike: boolean; paid: boolean }>();

  for (const t of therapists) {
    const id = String(t.id);
    const p = profileById.get(id);
    if (!p || p.role !== "therapist") continue;
    const name = String(t.display_name ?? p.full_name ?? "");
    if (isTestAccount(emailById.get(id) ?? "", name.toLowerCase())) continue;

    const created = ts(t.created_at);
    const status = String(t.subscription_status ?? "inactive");
    const trialEnds = ts(t.trial_ends_at);
    const trialActive = trialEnds > now;
    const verified = t.verification_status === "verified";
    const d = docs.get(id);
    const hasDocs = Boolean(d?.has("cedula") && d?.has("identificacion"));
    const onboardingDone = Boolean(p.onboarding_completed_at);
    // onboarding_completed_at se rellenó en bloque al crear esa función (migración 0058), así que
    // por sí solo NO prueba que la persona haya avanzado: se exige además algún dato de perfil.
    const hasProfileData = Boolean(t.photo_url || t.bio || t.tagline || t.profession);
    const hasAppt = firstAppt.has(id);
    const planActive = status === "active" || status === "past_due";
    const closed = Boolean(p.deactivated_at || p.account_closed_at);
    const plan = planActive ? (t.subscription_plan === "plus" ? "plus" : "base") : "sin plan";

    // Cuenta "ambigua": se activó como terapeuta pero no construyó NADA (sin perfil, documentos,
    // disponibilidad, plan ni citas) y SÍ usó Lemy como paciente. Lo más probable es que sea un
    // paciente con el rol equivocado: no cuenta en el embudo y se ofrece convertirla a paciente.
    // Una cuenta vacía SIN citas como paciente sí cuenta (puede ser un prospecto que abandonó).
    const isEmptyShell = !hasProfileData && !hasDocs && !hasAppt && !planActive && !hasSlots.has(id);
    if (isEmptyShell && (patientAppts.get(id) ?? 0) > 0) {
      ambiguous.push({ id, name, patientAppointments: patientAppts.get(id) ?? 0, createdAt: new Date(created).toISOString() });
      continue;
    }
    // Hasta dónde llegó, sin contar el plan: sirve para saber DÓNDE abandonó quien sale.
    const progress: StageKey = hasAppt
      ? "activado"
      : verified && t.is_published && hasSlots.has(id)
        ? "listo"
        : verified
          ? "verificado"
          : hasDocs || (onboardingDone && hasProfileData)
            ? "documentos"
            : hasProfileData
              ? "onboarding"
              : "registrado";

    let stage: StageKey;
    let sinceGuess = created;
    let exitReason: string | null = null;
    let stuck: string | null = null;
    let atRisk: string | null = null;
    let missing: string | null = null;
    let followupKey: FollowupKey | null = null;
    const daysSince = (from: number) => (now - from) / DAY;

    if (closed || status === "canceled" || (!planActive && !trialActive)) {
      stage = "salida";
      exitReason = closed
        ? "Cuenta archivada o cerrada"
        : status === "canceled"
          ? "Canceló su plan"
          : `Prueba vencida sin plan · se quedó en ${STAGE_LABEL[progress]}`;
      sinceGuess = closed
        ? ts(p.deactivated_at ?? p.account_closed_at)
        : status === "canceled"
          ? ts(t.subscription_current_period_end) || trialEnds || created
          : trialEnds || created;
    } else if (planActive) {
      const clientSince = trialEnds <= now ? trialEnds : created;
      if (trialActive) {
        stage = "prueba";
        sinceGuess = created;
        missing = "Esperar el primer cobro al terminar la prueba";
      } else {
        const retained = daysSince(clientSince) >= 60 && (lastHeld.get(id) ?? 0) >= now - 30 * DAY;
        stage = retained ? "retenido" : "cliente";
        sinceGuess = clientSince;
      }
      if (status === "past_due") atRisk = "Pago atrasado";
      else if (t.subscription_cancel_at) atRisk = "Cancelación programada";
      else if (stage !== "prueba" && (lastHeld.get(id) ?? 0) < now - 30 * DAY && daysSince(clientSince) >= 30) atRisk = "Sin citas en 30 días";
    } else if (hasAppt) {
      stage = "activado";
      sinceGuess = firstAppt.get(id)!;
      missing = "Elegir plan y registrar tarjeta";
      followupKey = "sin_plan";
    } else if (verified && t.is_published && hasSlots.has(id)) {
      stage = "listo";
      sinceGuess = Math.max(ts(t.verified_at) || created, created);
      missing = "Recibir su primera cita";
      followupKey = "sin_primera_cita";
      if (daysSince(sinceGuess) >= 14) stuck = "Listo para citas, sin ninguna cita en 14 días";
    } else if (verified) {
      stage = "verificado";
      sinceGuess = ts(t.verified_at) || created;
      if (!t.is_published) {
        missing = "Publicar su perfil";
        followupKey = "sin_publicar";
        if (daysSince(sinceGuess) >= 3) stuck = "Verificado sin publicar en 3 días";
      } else {
        missing = "Configurar su disponibilidad";
        followupKey = "sin_disponibilidad";
        if (daysSince(sinceGuess) >= 3) stuck = "Verificado sin disponibilidad a los 3 días";
      }
    } else if (hasDocs || (onboardingDone && hasProfileData)) {
      stage = "documentos";
      sinceGuess = created;
      if (hasDocs) {
        missing = "Revisión de documentos (equipo Lemy)";
        sinceGuess = created;
      } else {
        missing = "Subir cédula e identificación";
        followupKey = "sin_documentos";
        if (daysSince(created) >= 3) stuck = "Sin documentos a los 3 días";
      }
    } else if (hasProfileData) {
      stage = "onboarding";
      missing = "Terminar el onboarding";
      followupKey = "onboarding_detenido";
      if (daysSince(created) >= 2) stuck = "Onboarding detenido más de 48 h";
    } else {
      stage = "registrado";
      missing = "Iniciar el onboarding";
      followupKey = "sin_onboarding";
      if (daysSince(created) >= 1) stuck = "No inicia el onboarding en 24 h";
    }

    // Día 10 de prueba sin plan: aplica a cualquiera que aún no tenga plan.
    if (!stuck && !planActive && trialActive && stage !== "salida") {
      const trialDay = daysSince(trialEnds - 15 * DAY);
      if (trialDay >= 10) stuck = "Día 10 de prueba sin plan elegido";
    }

    const utm = String(p.utm_source ?? "").trim();
    out.push({
      id,
      name,
      stage,
      stuck,
      atRisk,
      missing,
      followupKey,
      ambassador: referrers.has(id),
      exitReason,
      abandonedAt: stage === "salida" ? progress : null,
      plan,
      origin: utm || "Directo",
      createdAt: new Date(created).toISOString(),
      sinceGuess: Number.isFinite(sinceGuess) ? sinceGuess : created,
    });
    meta.set(id, {
      createdAt: created,
      verifiedAt: ts(t.verified_at),
      firstAppt: firstAppt.get(id) ?? null,
      trialEnds,
      subscribedLike: planActive || status === "canceled",
      // Primer cobro EXACTO: fecha del primer pago real (monto > 0) guardada desde Stripe. Ya no se
      // infiere de "la prueba terminó y el plan figura activo" (eso contaba cuentas de cortesía y pagos fallidos).
      paid: Boolean(t.first_paid_at),
    });
  }
  return { computed: out, meta, now, ambiguous };
}

// Calcula las etapas, guarda los cambios (historial) y arma el resumen para el panel y el correo.
export async function loadPipeline(opts: { sync?: boolean } = {}): Promise<PipelineSummary> {
  const db = createServiceClient();
  const { computed, meta, now, ambiguous } = await computeStages(db);

  const [stored, hist] = await Promise.all([
    fetchAll((a, b) => db.from("therapist_pipeline").select("therapist_id, stage, stage_since, exit_reason, resurrected_at").range(a, b)),
    fetchAll((a, b) =>
      db
        .from("therapist_stage_history")
        .select("therapist_id, from_stage, to_stage, changed_at, details")
        .gte("changed_at", new Date(now - 40 * DAY).toISOString())
        .range(a, b)
    ),
  ]);
  const byId = new Map(stored.map((r) => [String(r.therapist_id), r]));

  const sinceById = new Map<string, number>();
  const resurrectedById = new Map<string, boolean>();

  for (const c of computed) {
    const old = byId.get(c.id);
    if (!old) {
      sinceById.set(c.id, c.sinceGuess);
      resurrectedById.set(c.id, false);
      if (opts.sync) {
        await db.from("therapist_pipeline").upsert({ therapist_id: c.id, stage: c.stage, stage_since: new Date(c.sinceGuess).toISOString(), exit_reason: c.exitReason, updated_at: new Date(now).toISOString() });
        await db.from("therapist_stage_history").insert({ therapist_id: c.id, from_stage: null, to_stage: c.stage, changed_at: new Date(now).toISOString(), details: { inicial: true, estimadoDesde: new Date(c.sinceGuess).toISOString(), motivo: c.exitReason } });
      }
      continue;
    }
    const oldStage = String(old.stage);
    if (oldStage === c.stage) {
      sinceById.set(c.id, ts(old.stage_since));
      resurrectedById.set(c.id, Boolean(old.resurrected_at));
      if (opts.sync && c.exitReason !== (old.exit_reason ?? null)) {
        await db.from("therapist_pipeline").update({ exit_reason: c.exitReason, updated_at: new Date(now).toISOString() }).eq("therapist_id", c.id);
      }
      continue;
    }
    // Cambio de etapa. Resurrección: estuvo en "salida" al menos 1 día y volvió a tener plan o a avanzar.
    const wasOut = oldStage === "salida";
    const outLongEnough = wasOut && now - ts(old.stage_since) >= DAY;
    const resurrected = Boolean(old.resurrected_at) || (outLongEnough && c.stage !== "salida");
    sinceById.set(c.id, now);
    resurrectedById.set(c.id, resurrected);
    if (opts.sync) {
      await db
        .from("therapist_pipeline")
        .update({
          stage: c.stage,
          stage_since: new Date(now).toISOString(),
          exit_reason: c.exitReason,
          resurrected_at: resurrected && !old.resurrected_at ? new Date(now).toISOString() : (old.resurrected_at as string | null),
          updated_at: new Date(now).toISOString(),
        })
        .eq("therapist_id", c.id)
        .eq("stage", oldStage); // evita duplicar si dos cálculos corren a la vez
      await db.from("therapist_stage_history").insert({
        therapist_id: c.id,
        from_stage: oldStage,
        to_stage: c.stage,
        changed_at: new Date(now).toISOString(),
        details: { resurreccion: outLongEnough && c.stage !== "salida", motivo: c.exitReason ?? (wasOut ? String(old.exit_reason ?? "") : null) },
      });
    }
  }

  const rows: PipelineRow[] = computed.map((c) => {
    const since = sinceById.get(c.id) ?? c.sinceGuess;
    return {
      id: c.id,
      name: c.name,
      stage: c.stage,
      since: new Date(since).toISOString(),
      daysInStage: Math.max(0, Math.floor((now - since) / DAY)),
      stuck: c.stuck,
      atRisk: c.atRisk,
      missing: c.missing,
      followupKey: c.followupKey,
      ambassador: c.ambassador,
      resurrected: resurrectedById.get(c.id) ?? false,
      exitReason: c.exitReason,
      abandonedAt: c.abandonedAt,
      plan: c.plan,
      origin: c.origin,
      createdAt: c.createdAt,
    };
  });

  const counts: Record<string, number> = {};
  for (const s of STAGES) counts[s.key] = 0;
  for (const r of rows) counts[r.stage]++;

  // "Han llegado al menos a…": se infiere de lo que cada terapeuta ya hizo (no de su etapa
  // actual), así quien salió no desaparece de los pasos que sí alcanzó. El cobro se infiere:
  // en Lemy la prueba también figura como "active".
  const reachedN = (pred: (id: string) => boolean) => rows.filter((r) => pred(r.id)).length;
  const reached = [
    { label: "Registrados", n: rows.length },
    { label: "Verificados", n: reachedN((id) => meta.get(id)!.verifiedAt > 0) },
    { label: "Con su primera cita", n: reachedN((id) => meta.get(id)!.firstAppt !== null) },
    { label: "Eligieron plan", n: reachedN((id) => meta.get(id)!.subscribedLike) },
    { label: "Primer cobro", n: reachedN((id) => meta.get(id)!.paid) },
    { label: "Retenidos (2+ meses)", n: rows.filter((r) => r.stage === "retenido").length },
  ];

  const medianDays: Record<string, number | null> = {};
  for (const s of STAGES) {
    const ds = rows.filter((r) => r.stage === s.key).map((r) => r.daysInStage).sort((a, b) => a - b);
    medianDays[s.key] = ds.length ? ds[Math.floor(ds.length / 2)] : null;
  }

  // KPIs
  const created = (id: string) => meta.get(id)!.createdAt;
  const inRange = (id: string, fromDays: number, toDays: number) => created(id) <= now - fromDays * DAY && created(id) > now - toDays * DAY;
  const cohort7 = rows.filter((r) => inRange(r.id, 7, 37));
  const cohort14 = rows.filter((r) => inRange(r.id, 14, 44));
  const trialEnded = rows.filter((r) => {
    const te = meta.get(r.id)!.trialEnds;
    return te <= now && te > now - 90 * DAY;
  });
  const histNew = hist.filter((h) => ts(h.changed_at) >= now - 30 * DAY);
  const exitsList = histNew.filter((h) => h.to_stage === "salida" && !(h.details as Row | null)?.inicial);
  const reasonCount = new Map<string, number>();
  for (const h of exitsList) {
    const r = String((h.details as Row | null)?.motivo || "Sin motivo");
    reasonCount.set(r, (reasonCount.get(r) ?? 0) + 1);
  }

  const kpis: PipelineSummary["kpis"] = {
    newRegistrations: {
      cur: rows.filter((r) => created(r.id) >= now - 7 * DAY).length,
      prev: rows.filter((r) => created(r.id) < now - 7 * DAY && created(r.id) >= now - 14 * DAY).length,
    },
    verifiedIn7: {
      done: cohort7.filter((r) => { const m = meta.get(r.id)!; return m.verifiedAt > 0 && m.verifiedAt - m.createdAt <= 7 * DAY; }).length,
      of: cohort7.length,
    },
    activatedIn14: {
      done: cohort14.filter((r) => { const m = meta.get(r.id)!; return m.firstAppt !== null && m.firstAppt - m.createdAt <= 14 * DAY; }).length,
      of: cohort14.length,
    },
    trialToPaid: {
      done: trialEnded.filter((r) => meta.get(r.id)!.paid).length,
      of: trialEnded.length,
    },
    // Cliente activo = etapa Cliente o Retenido Y con primer cobro real. Es la ÚNICA definición:
    // el panel, Insights y el correo diario usan este mismo número.
    activeClients: rows.filter((r) => (r.stage === "cliente" || r.stage === "retenido") && meta.get(r.id)!.paid).length,
    // Con plan vigente pero sin cobro real (cuentas de cortesía como la de la cofundadora) y con pago atrasado.
    complimentaryClients: rows.filter((r) => (r.stage === "cliente" || r.stage === "retenido") && !meta.get(r.id)!.paid).length,
    pastDueClients: rows.filter((r) => (r.stage === "cliente" || r.stage === "retenido") && r.atRisk === "Pago atrasado").length,
    stuck: rows.filter((r) => r.stuck).length,
    atRisk: rows.filter((r) => r.atRisk).length,
    ambassadors: rows.filter((r) => r.ambassador).length,
    resurrections30: histNew.filter((h) => (h.details as Row | null)?.resurreccion === true).length,
    exits30: {
      total: exitsList.length,
      byReason: [...reasonCount.entries()].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    },
  };

  // Dónde se quedaron quienes están en Salida (por la etapa más avanzada que alcanzaron).
  const exitsByStage = STAGES.filter((s) => s.key !== "salida")
    .map((s) => ({ stage: s.key as StageKey, n: rows.filter((r) => r.stage === "salida" && r.abandonedAt === s.key).length }))
    .filter((x) => x.n > 0);

  return {
    generatedAt: new Date(now).toISOString(),
    ambiguous,
    exitsByStage,
    rows,
    counts,
    reached,
    medianDays,
    kpis,
    origins: [...new Set(rows.map((r) => r.origin))].sort(),
  };
}

// Cambios de etapa de las últimas 24 h (para el correo diario).
export async function recentStageChanges(hours = 24) {
  const db = createServiceClient();
  const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  const { data } = await db
    .from("therapist_stage_history")
    .select("therapist_id, from_stage, to_stage, changed_at, details")
    .gte("changed_at", since)
    .order("changed_at", { ascending: false })
    .limit(300);
  return (data ?? []).filter((h) => !(h.details as Row | null)?.inicial);
}
