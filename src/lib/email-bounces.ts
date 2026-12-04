// Clasificación de rebotes de correo. Meta: no confundir "esta dirección no existe" (culpa del
// paciente/terapeuta que la escribió mal) con "nos están bloqueando" (reputación de envío de Lemy).
// Solo lo primero se le avisa al terapeuta; lo segundo alerta al equipo, nunca a terceros.
const BLOCK_RE = /spam|blocked|block list|blacklist|reputation|policy|denied|dmarc|spf|dkim|rate limit|throttl|too many|suspicious|rejected due/i;
const INVALID_RE = /does not exist|doesn'?t exist|no such user|user unknown|unknown (user|recipient)|invalid (address|recipient|mailbox)|mailbox (not found|unavailable)|recipient address rejected: user|nosuchuser|550[ -]5\.1\.1|address not found/i;

export type BounceClass = "direccion_invalida" | "incierto";

export function classifyBounce(type: string | null | undefined, subType: string | null | undefined, message: string | null | undefined): BounceClass {
  const msg = message ?? "";
  if (BLOCK_RE.test(msg)) return "incierto";
  if (type === "Permanent" && subType === "NoEmail") return "direccion_invalida";
  if (type === "Permanent" && INVALID_RE.test(msg)) return "direccion_invalida";
  return "incierto";
}
