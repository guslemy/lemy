import { createHash } from "node:crypto";

// notification_log.related_id es un uuid, pero algunos avisos se identifican con
// un id de Stripe ("in_…", "evt_…", "sub_…"). Esto convierte cualquier texto en
// un uuid estable (mismo texto = mismo uuid), para que el registro de envíos
// pueda evitar duplicados sin tronar por "invalid input syntax for type uuid".
export function uuidFromString(input: string): string {
  const hex = createHash("sha1").update(input).digest("hex").slice(0, 32).split("");
  hex[12] = "5"; // versión 5
  hex[16] = ["8", "9", "a", "b"][parseInt(hex[16], 16) % 4]; // variante RFC 4122
  const h = hex.join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
