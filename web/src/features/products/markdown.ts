/**
 * A deliberately small Markdown subset for product descriptions, like chat apps support:
 * "- " (or "* ", "+ ") bullets, "1. " numbered lines, **bold**, *italic*, `code`, [text](https://…) and bare
 * http(s) links. Anything else, HTML included, stays plain text: the result is turned into React elements,
 * never into an HTML string.
 */
export type Inline =
  | { t: "text"; text: string }
  | { t: "strong" | "em"; children: Inline[] }
  | { t: "code"; text: string }
  | { t: "link"; href: string; children: Inline[] };

export type Block =
  | { t: "p"; lines: Inline[][] }
  | { t: "ul" | "ol"; items: Inline[][] };

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\))|(\*[^*\s][^*\n]*?\*)|(https?:\/\/[^\s<]+)/g;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*)$/;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ t: "text", text: text.slice(last, at) });
    last = at + m[0].length;
    if (m[1]) out.push({ t: "code", text: m[1].slice(1, -1) });
    else if (m[2]) out.push({ t: "strong", children: parseInline(m[2].slice(2, -2)) });
    else if (m[3]) {
      const label = m[3].slice(1, m[3].indexOf("]("));
      out.push({ t: "link", href: m[4], children: parseInline(label) });
    } else if (m[5]) out.push({ t: "em", children: parseInline(m[5].slice(1, -1)) });
    else if (m[6]) {
      // Punctuation that ends a sentence is not part of the address.
      const url = m[6].replace(/[.,;:!?)]+$/, "");
      out.push({ t: "link", href: url, children: [{ t: "text", text: url }] });
      if (url.length < m[6].length) out.push({ t: "text", text: m[6].slice(url.length) });
    }
  }
  if (last < text.length) out.push({ t: "text", text: text.slice(last) });
  return out;
}

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let open: Block | null = null;
  const close = () => {
    if (open) blocks.push(open);
    open = null;
  };

  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (line.trim() === "") {
      close();
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      if (!open || open.t !== kind) {
        close();
        open = { t: kind, items: [] };
      }
      open.items.push(parseInline((bullet ?? numbered)![1]));
    } else {
      if (!open || open.t !== "p") {
        close();
        open = { t: "p", lines: [] };
      }
      open.lines.push(parseInline(line.trim()));
    }
  }
  close();
  return blocks;
}
