import type Stripe from "stripe";

// Branding de Lemy en la página de pago de Stripe. Los cobros son Direct charges
// en la cuenta Express del terapeuta, así que Checkout usa el branding de ESA
// cuenta (no el de la plataforma). Si está vacío, Stripe muestra el texto del
// estado de cuenta (p. ej. "Gema Gabri"). Aquí se le pone logo, ícono, color y nombre.
// Idempotente y nunca lanza: si falla, el pago sigue funcionando sin branding.
// Para cambiar el logo: reemplaza los PNG de /public/brand y sube BRANDING_VERSION.
const BRANDING_VERSION = "v2";
const LOGO_PATH = "/brand/stripe-logo.png"; // horizontal, crema con transparencia (sale sobre el verde)
const ICON_PATH = "/brand/stripe-icon.png"; // isotipo cuadrado sobre verde
const PRIMARY = "#172620";
const SECONDARY = "#A38373";

const done = new Set<string>();

export async function ensureLemyBranding(stripe: Stripe, accountId: string, therapistName?: string | null): Promise<void> {
  if (done.has(accountId)) return;
  try {
    const account = await stripe.accounts.retrieve(accountId);
    if (account.metadata?.lemy_branding === BRANDING_VERSION) {
      done.add(accountId);
      return;
    }

    const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx";
    const upload = async (path: string, purpose: "business_logo" | "business_icon") => {
      const res = await fetch(`${base}${path}`);
      if (!res.ok) throw new Error(`No se pudo leer ${path} (${res.status})`);
      const data = Buffer.from(await res.arrayBuffer());
      const file = await stripe.files.create({
        purpose,
        file: { data, name: `lemy-${purpose}.png`, type: "application/octet-stream" },
      });
      return file.id;
    };
    const logo = await upload(LOGO_PATH, "business_logo");
    const icon = await upload(ICON_PATH, "business_icon");

    await stripe.accounts.update(accountId, {
      settings: { branding: { logo, icon, primary_color: PRIMARY, secondary_color: SECONDARY } },
    });

    // Nombre comercial: por separado, porque en cuentas Express puede estar restringido.
    if (!account.business_profile?.name) {
      try {
        await stripe.accounts.update(accountId, {
          business_profile: { name: therapistName ? `Lemy · ${therapistName}` : "Lemy" },
        });
      } catch (err) {
        console.error("[branding] no se pudo fijar el nombre comercial:", err instanceof Error ? err.message : err);
      }
    }

    await stripe.accounts.update(accountId, { metadata: { ...account.metadata, lemy_branding: BRANDING_VERSION } });
    done.add(accountId);
  } catch (err) {
    console.error("[branding] no se pudo aplicar el branding de Lemy:", err instanceof Error ? err.message : err);
  }
}
