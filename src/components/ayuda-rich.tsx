import Link from "next/link";
import type { ReactNode } from "react";

// Texto enriquecido mínimo para el Centro de ayuda: [texto](/ruta), [texto](https://…) y **negritas**.
// Los títulos ("## ") y las listas ("- ") se manejan en renderCuerpo.
const TOKEN = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g;

export function inline(text: string): ReactNode[] {
  return text.split(TOKEN).map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link;
      const cls = "text-forest underline underline-offset-2 hover:text-rose-deep";
      return href.startsWith("/") ? (
        <Link key={i} href={href} className={cls}>
          {label}
        </Link>
      ) : (
        <a key={i} href={href} target="_blank" rel="noopener noreferrer" className={cls}>
          {label}
        </a>
      );
    }
    const bold = /^\*\*([^*]+)\*\*$/.exec(part);
    if (bold) return <strong key={i}>{bold[1]}</strong>;
    return part;
  });
}

export function stripMd(text: string) {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
}

// Convierte el arreglo `cuerpo` en subtítulos, listas y párrafos.
export function renderCuerpo(cuerpo: string[]) {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    out.push(
      <ul key={`ul-${out.length}`} className="list-disc space-y-1.5 pl-5">
        {list.map((li, i) => (
          <li key={i}>{inline(li)}</li>
        ))}
      </ul>
    );
    list = [];
  };
  for (const block of cuerpo) {
    if (block.startsWith("- ")) {
      list.push(block.slice(2));
      continue;
    }
    flush();
    if (block.startsWith("## ")) {
      out.push(
        <h2 key={`h-${out.length}`} className="pt-3 font-display text-[1.25rem] text-forest">
          {block.slice(3)}
        </h2>
      );
    } else {
      out.push(<p key={`p-${out.length}`}>{inline(block)}</p>);
    }
  }
  flush();
  return out;
}

export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      // < escapado para que el JSON nunca cierre la etiqueta.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
