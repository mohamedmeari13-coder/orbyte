import type { ReactNode } from "react";

/**
 * The store's information pages are written with three conventions only: blank lines between
 * paragraphs, "## " for a heading and "- " for list items. Rendered as elements, never as HTML.
 */
export function Prose({ text, idPrefix = "s" }: { text: string; idPrefix?: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const out: ReactNode[] = [];
  blocks.forEach((block, i) => {
    const lines = block.split("\n").filter((l) => l.trim());
    let para: string[] = [];
    let list: string[] = [];
    const flush = (k: string) => {
      if (para.length) out.push(<p key={`p${i}${k}`}>{para.join(" ")}</p>);
      if (list.length)
        out.push(
          <ul key={`u${i}${k}`}>
            {list.map((li, j) => (
              <li key={j}>{li}</li>
            ))}
          </ul>,
        );
      para = [];
      list = [];
    };
    lines.forEach((line, j) => {
      if (line.startsWith("## ")) {
        flush(`h${j}`);
        out.push(
          <h2 key={`h${i}-${j}`} id={`${idPrefix}-${i}-${j}`}>
            {line.slice(3).trim()}
          </h2>,
        );
      } else if (/^[-•] /.test(line)) {
        if (para.length) flush(`b${j}`);
        list.push(line.slice(2).trim());
      } else {
        if (list.length) flush(`l${j}`);
        para.push(line.trim());
      }
    });
    flush("end");
  });
  return <div className="prose">{out}</div>;
}
