import { Fragment } from "react";
import { type Block, type Inline, parseMarkdown } from "./markdown";

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case "text":
            return <Fragment key={i}>{n.text}</Fragment>;
          case "strong":
            return <strong key={i}><Inlines nodes={n.children} /></strong>;
          case "em":
            return <em key={i}><Inlines nodes={n.children} /></em>;
          case "code":
            return <code key={i} className="rounded bg-gray-100 px-1 py-0.5 font-mono text-[0.85em]">{n.text}</code>;
          case "link":
            return (
              <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" className="text-brand-primary underline">
                <Inlines nodes={n.children} />
              </a>
            );
        }
      })}
    </>
  );
}

function BlockView({ block }: { block: Block }) {
  if (block.t === "p") {
    return (
      <p>
        {block.lines.map((line, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            <Inlines nodes={line} />
          </Fragment>
        ))}
      </p>
    );
  }
  const List = block.t === "ul" ? "ul" : "ol";
  return (
    <List className={block.t === "ul" ? "list-disc pl-5" : "list-decimal pl-5"}>
      {block.items.map((item, i) => (
        <li key={i}><Inlines nodes={item} /></li>
      ))}
    </List>
  );
}

/** A description with simple formatting ("- " bullets, bold, italic, links). Never renders raw HTML. */
export function MarkdownText({ text, className = "" }: { text: string; className?: string }) {
  const blocks = parseMarkdown(text);
  if (blocks.length === 0) return null;
  return (
    <div className={`space-y-2 text-sm break-words text-gray-800 ${className}`}>
      {blocks.map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </div>
  );
}
