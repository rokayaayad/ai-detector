import { useEffect, useRef, useState } from "react";
import type { Box } from "../screenshot/layout";

export interface Redline { key: string; label: string; ids: string[]; box?: Box }

interface Props {
  title: string;
  html?: string;
  image?: { url: string; width: number; height: number };
  /** Width the page is laid out at. It is then scaled to fit. */
  layoutWidth?: number;
  redlines?: Redline[];
  onSize?: (height: number) => void;
}

const MAX_HEIGHT = 12000;
const LABEL_HEIGHT = 18;

/** Puts each label above its box, or below it when that spot is off the page or already taken. */
function placeLabels(boxes: { key: string; label: string; box: Box }[], scale: number, width: number) {
  const taken: Box[] = [];
  return boxes.map(({ key, label, box }) => {
    const w = label.length * 6.3 + 14;
    const x = Math.max(0, Math.min(box.x * scale, width - w));
    const top = box.y * scale;
    const bottom = (box.y + box.h) * scale;
    const free = (y: number) => y >= 0 && !taken.some((t) => x < t.x + t.w && t.x < x + w && y < t.y + t.h && t.y < y + LABEL_HEIGHT);
    const y = [top - LABEL_HEIGHT, bottom, bottom + LABEL_HEIGHT, top].find(free) ?? bottom;
    taken.push({ x, y, w, h: LABEL_HEIGHT });
    return { key, label, box, x, y };
  });
}

/** Shows a page at full height, scaled to its container, with scripts disabled. */
export function Frame({ title, html, image, layoutWidth = 1280, redlines = [], onSize }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [boxes, setBoxes] = useState<{ key: string; label: string; box: Box }[]>([]);
  const inner = image ? image.width : layoutWidth;
  const scale = width / inner;

  useEffect(() => {
    const el = holder.current!;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const measure = () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    // Collapse first: a tall frame would otherwise report its own height back.
    frame.current!.style.height = "100px";
    const next = Math.min(MAX_HEIGHT, Math.max(doc.body.scrollHeight, Math.min(doc.documentElement.scrollHeight, doc.body.getBoundingClientRect().bottom)));
    frame.current!.style.height = `${next}px`;
    setHeight(next);
  };

  useEffect(() => {
    if (image) {
      setBoxes(redlines.flatMap((r) => (r.box ? [{ key: r.key, label: r.label, box: r.box }] : [])));
      return;
    }
    const doc = frame.current?.contentDocument;
    if (!doc || !height) return;
    const next: typeof boxes = [];
    for (const line of redlines)
      for (const id of line.ids.slice(0, 6)) {
        const rect = doc.querySelector(`[data-unslop-id="${id}"]`)?.getBoundingClientRect();
        if (!rect || rect.width < 4 || rect.height < 4 || rect.top > MAX_HEIGHT) continue;
        const x = Math.max(0, rect.left);
        next.push({ key: `${line.key}-${id}`, label: line.label, box: { x, y: rect.top, w: Math.min(inner, rect.right) - x, h: rect.height } });
      }
    setBoxes(next);
  }, [redlines, height, image, inner]);

  const full = image ? image.height : height;
  useEffect(() => onSize?.(full * scale), [full, scale, onSize]);

  return (
    <div ref={holder} className="relative w-full overflow-hidden bg-white" style={{ height: full ? full * scale : 420 }}>
      {image ? (
        <img src={image.url} alt={title} className="block w-full" />
      ) : (
        <iframe
          ref={frame}
          title={title}
          // Same origin so the page can be measured. No allow-scripts, so nothing in it can run.
          sandbox="allow-same-origin"
          srcDoc={html}
          tabIndex={-1}
          onLoad={() => {
            measure();
            frame.current?.contentDocument?.fonts.ready.then(measure);
          }}
          className="pointer-events-none block origin-top-left border-0"
          style={{ width: inner, height: height || 800, transform: `scale(${scale || 1})` }}
        />
      )}
      {scale > 0 && placeLabels(boxes, scale, width).map(({ key, label, box, x, y }) => (
        <div key={key} aria-hidden="true">
          <div className="pointer-events-none absolute outline-[1.5px] outline-pencil" style={{ left: box.x * scale + 1, top: box.y * scale + 1, width: box.w * scale - 2, height: box.h * scale - 2 }} />
          <span className="pointer-events-none absolute bg-pencil px-1.5 text-[11px] leading-[18px] font-medium whitespace-nowrap text-white" style={{ left: x, top: y }}>{label}</span>
        </div>
      ))}
    </div>
  );
}
