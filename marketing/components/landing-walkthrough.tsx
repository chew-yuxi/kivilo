"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useRef, useState, type PointerEvent, type SVGProps } from "react";
import styles from "./landing-walkthrough.module.css";

type Tool = "Circle" | "Freehand" | "Arrow";
type Point = { x: number; y: number };
type Mark = { tool: Tool; points: Point[] };
const sampleMarks: Record<Tool, Point[]> = {
  Circle: [{ x: 1126, y: 670 }, { x: 1244, y: 825 }],
  Freehand: [{ x: 1142, y: 694 }, { x: 1185, y: 674 }, { x: 1228, y: 702 }, { x: 1236, y: 752 }, { x: 1222, y: 812 }, { x: 1175, y: 822 }, { x: 1136, y: 780 }, { x: 1130, y: 730 }, { x: 1142, y: 694 }],
  Arrow: [{ x: 1060, y: 615 }, { x: 1176, y: 740 }],
};
const itemNotes = "Scuff on the lower-right door. Both doors open and close smoothly.";

// The capture photo and synced inventory detail share one annotation in photo coordinates.
function MarkedPhoto({ mark, original = false, detail = false, interaction }: {
  mark: Mark;
  original?: boolean;
  detail?: boolean;
  interaction?: SVGProps<SVGSVGElement>;
}) {
  const id = useId();
  const first = mark.points[0];
  const last = mark.points[mark.points.length - 1];
  const rx = Math.max(Math.abs(last.x - first.x) / 2, 1);
  const ry = Math.max(Math.abs(last.y - first.y) / 2, 1);
  const cx = (first.x + last.x) / 2;
  const cy = (first.y + last.y) / 2;
  const path = mark.tool === "Circle"
    ? ["M", cx - rx, cy, "a", rx, ry, "0 1 0", rx * 2, "0 a", rx, ry, "0 1 0", -rx * 2, 0].join(" ")
    : mark.points.map((point, index) => [index ? "L" : "M", point.x, point.y].join(" ")).join(" ");
  const left = Math.max(0, Math.min(930, ...mark.points.map(point => point.x - 50)));
  const top = Math.max(0, Math.min(540, ...mark.points.map(point => point.y - 50)));
  const right = Math.min(1500, Math.max(1360, ...mark.points.map(point => point.x + 50)));
  const bottom = Math.min(1000, Math.max(910, ...mark.points.map(point => point.y + 50)));
  const detailViewBox = `${left} ${top} ${right - left} ${bottom - top}`;

  return (
    <svg className={styles.photo + (detail ? " " + styles.detailPhoto : "")} viewBox={detail ? detailViewBox : "0 0 1500 1000"} role="img"
      aria-label={original ? "Photograph of a light oak living room sideboard with a lower-right scuff." : "Sideboard photo with a " + mark.tool.toLowerCase() + " annotation."}
      {...interaction}>
      <image href="/art/sideboard-inspect.jpg" x="0" y="0" width="1500" height="1000" />
      <defs><marker id={id + "-arrow"} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10Z" fill="#ec4899" stroke="white" strokeWidth=".7" /></marker></defs>
      {!original && <g fill="none" strokeLinecap="round" strokeLinejoin="round" data-demo-mark={mark.tool}>
        <path d={path} stroke="white" strokeWidth="15" />
        <path d={path} stroke="#ec4899" strokeWidth="8" markerEnd={mark.tool === "Arrow" ? "url(#" + id + "-arrow)" : undefined} />
      </g>}
    </svg>
  );
}

export function LandingWalkthrough() {
  const [mark, setMark] = useState<Mark>({ tool: "Circle", points: sampleMarks.Circle });
  const [original, setOriginal] = useState(false);
  const [touchDrawing, setTouchDrawing] = useState(false);
  const drawing = useRef<{ pointer: number; mark: Mark } | null>(null);
  const id = useId();

  function pointAt(event: PointerEvent<SVGSVGElement>): Point {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1500, (event.clientX - box.left) / box.width * 1500)),
      y: Math.max(0, Math.min(1000, (event.clientY - box.top) / box.height * 1000)),
    };
  }

  function draw(event: PointerEvent<SVGSVGElement>) {
    const stroke = drawing.current;
    if (!stroke || stroke.pointer !== event.pointerId) return;
    const point = pointAt(event);
    const next = { tool: stroke.mark.tool, points: stroke.mark.tool === "Freehand" ? [...stroke.mark.points, point] : [stroke.mark.points[0], point] };
    drawing.current = { pointer: event.pointerId, mark: next };
    setMark(next);
  }

  return (
    <div id="live-markup" className={styles.sandbox} role="region" aria-label="Interactive handover photo markup studio">
      <div className={styles.sandboxLeft}>
        <div className={styles.captureFrame}>
          <div className={styles.captureBar}>
            <span>Try marking this photo directly</span>
            <span className={styles.captureTag}>{original ? "ORIGINAL" : "MARKED COPY"}</span>
          </div>
          <MarkedPhoto mark={mark} original={original} interaction={{
            className: styles.photo + " " + styles.drawingSurface,
            style: { touchAction: touchDrawing ? "none" : "auto" },
            onPointerDown: (event) => {
              if (!event.isPrimary || event.button !== 0 || (event.pointerType === "touch" && !touchDrawing)) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const start = pointAt(event);
              const next = { tool: mark.tool, points: [start, start] };
              drawing.current = { pointer: event.pointerId, mark: next };
              setOriginal(false); setMark(next);
            },
            onPointerMove: draw,
            onPointerUp: (event) => { if (drawing.current?.pointer !== event.pointerId) return; draw(event); drawing.current = null; setTouchDrawing(false); },
            onPointerCancel: (event) => { if (drawing.current?.pointer !== event.pointerId) return; drawing.current = null; setTouchDrawing(false); },
            onLostPointerCapture: (event) => { if (drawing.current?.pointer !== event.pointerId) return; drawing.current = null; setTouchDrawing(false); },
          }} />
          <div className={styles.photoControls}>
            <div className={styles.markTools} role="group" aria-label="Photo annotation tools" aria-describedby={id + "-hint"}>
              {(["Circle", "Freehand", "Arrow"] as const).map((tool) => (
                <button key={tool} type="button" aria-pressed={!original && mark.tool === tool}
                  onClick={() => { setMark({ tool, points: sampleMarks[tool] }); setOriginal(false); setTouchDrawing(true); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    {tool === "Circle" ? <circle cx="12" cy="12" r="8" /> : <path d={tool === "Arrow" ? "M5 19 19 5M7 5h12v12" : "M4 17c2-14 6-14 5-3s5 8 5-1 5-8 6-3"} />}
                  </svg>{tool}
                </button>
              ))}
            </div>
            <div className={styles.photoActions}>
              <p id={id + "-hint"}>Draw on the cabinet to update the line beside it.</p>
              <button type="button" aria-pressed={original} onClick={() => { setOriginal(!original); setTouchDrawing(false); }}>{original ? "Show marks" : "See original"}</button>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.sandboxRight}>
        <div className={styles.inventoryPaper}>
          <div className={styles.inventoryHeader}><strong>Living room inventory</strong><span>3 items</span></div>
          <div className={styles.inventoryRow}><span>Walls &amp; ceiling</span><span className={styles.good}>Good</span></div>
          <div className={styles.inventoryRow}><span>Floor</span><span className={styles.good}>Good</span></div>
          <div className={styles.selectedItem}>
            <div className={styles.itemHeading}><h4>Sideboard</h4><span className={styles.condition}>Fair</span></div>
            <p>{itemNotes}</p>
            <figure className={styles.attachedPhoto}><MarkedPhoto mark={mark} detail /><figcaption>Synced detail crop<br /><strong>1 marked photo</strong></figcaption></figure>
          </div>
        </div>
        <div className={styles.sandboxFooter}>
          <a className={styles.reportDownload} href="/reports/property-condition-report.pdf" target="_blank" rel="noopener noreferrer">
            <Image src="/reports/report-cover.webp" width={1191} height={1684} sizes="64px" loading="eager" unoptimized alt="" />
            <span><strong>See the output PDF</strong><span>Download signed report sample</span></span>
          </a>
          <Link className={styles.sandboxCta} href="https://my.kivilo.app/inspections" prefetch={false}>
            Start your first handover
          </Link>
        </div>
      </div>
      <span className={styles.srOnly} role="status">{original ? "Viewing the original. Inventory and report keep the marks." : mark.tool + " annotation shown in the image, inventory and report."}</span>
    </div>
  );
}
