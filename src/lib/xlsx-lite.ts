// Generador mínimo de .xlsx en el navegador (sin dependencias). Cada hoja es
// [nombre, filas[][]]; la primera fila se estiliza como encabezado.
// Adaptado del portal de control financiero de Lemy.

type Cell = string | number | null | undefined;
export type Sheet = [string, Cell[][]];

const encoder = new TextEncoder();
const xml = (v: unknown) =>
  String(v ?? "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] as string);
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const doc = (s: string) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s;

function column(n: number): string {
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

function worksheet(rows: Cell[][]): string {
  const cells = rows
    .map((row, i) => {
      const r = i + 1;
      const values = row
        .map((value, j) => {
          const addr = column(j) + r;
          const style = i === 0 ? ' s="1"' : "";
          return typeof value === "number" && Number.isFinite(value)
            ? `<c r="${addr}"${style}><v>${value}</v></c>`
            : `<c r="${addr}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r}">${values}</row>`;
    })
    .join("");
  return doc(
    `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultColWidth="20" defaultRowHeight="16"/><sheetData>${cells}</sheetData><autoFilter ref="A1:${column(Math.max(0, rows[0].length - 1))}${rows.length}"/></worksheet>`,
  );
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function header(size: number, specs: [number, number, number?][]): Uint8Array {
  const buffer = new Uint8Array(size);
  const view = new DataView(buffer.buffer);
  for (const [at, n, bits] of specs) {
    if (bits === 16) view.setUint16(at, n, true);
    else view.setUint32(at, n, true);
  }
  return buffer;
}

function zip(files: Record<string, string>): Blob {
  let offset = 0;
  let directory = 0;
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  for (const [file, source] of Object.entries(files)) {
    const name = encoder.encode(file);
    const bytes = encoder.encode(source);
    const digest = crc32(bytes);
    const local = header(30, [[0, 0x04034b50], [4, 20, 16], [14, digest], [18, bytes.length], [22, bytes.length], [26, name.length, 16]]);
    const entry = header(46, [[0, 0x02014b50], [4, 20, 16], [6, 20, 16], [16, digest], [20, bytes.length], [24, bytes.length], [28, name.length, 16], [42, offset]]);
    chunks.push(local, name, bytes);
    central.push(entry, name);
    offset += local.length + name.length + bytes.length;
    directory += entry.length + name.length;
  }
  const count = Object.keys(files).length;
  const end = header(22, [[0, 0x06054b50], [8, count, 16], [10, count, 16], [12, directory], [16, offset]]);
  return new Blob([...chunks, ...central, end] as BlobPart[], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function xlsx(sheets: Sheet[]): Blob {
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const relPkg = "http://schemas.openxmlformats.org/package/2006/relationships";
  const ft = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const paths = sheets.map((_, i) => `worksheets/sheet${i + 1}.xml`);
  const files: Record<string, string> = {
    "[Content_Types].xml": doc(
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ft}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ft}styles+xml"/>${paths.map((p) => `<Override PartName="/xl/${p}" ContentType="${ft}worksheet+xml"/>`).join("")}</Types>`,
    ),
    "_rels/.rels": doc(`<Relationships xmlns="${relPkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": doc(
      `<workbook xmlns="${NS}" xmlns:r="${rel}"><sheets>${sheets.map(([name], i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": doc(
      `<Relationships xmlns="${relPkg}">${paths.map((p, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="${p}"/>`).join("")}<Relationship Id="rId${paths.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": doc(
      `<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF23404A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
  };
  sheets.forEach(([, rows], i) => {
    files["xl/" + paths[i]] = worksheet(rows);
  });
  return zip(files);
}
