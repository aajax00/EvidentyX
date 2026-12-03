import { useEffect, useState } from "react";
import { ListOrdered } from "lucide-react";
import { attackPath, toCommandError, type Detection, type Hop } from "../api";
import { Button, Spinner } from "../components/ui";
import { isInternalIp } from "./EntityGraph";

const COL = 290;
const ROW = 92;
const W = 170;
const H = 54;
const PAD = 16;

/** « 24/11 02:17 » dans le fuseau d'affichage. */
function shortTime(us: number, utc: boolean): string {
  return new Date(Math.floor(us / 1000)).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    ...(utc ? { timeZone: "UTC" } : {}),
  });
}

export interface ChainNode {
  ip: string;
  host: string | null;
  /** Rang d'atteinte : 0 pour l'attaquant, n pour une machine atteinte depuis le rang n-1. */
  col: number;
  row: number;
  reachedUs: number | null;
}

export interface ChainEdge {
  from: string;
  to: string;
  /** Numéros des étapes (1 = première) qui empruntent ce lien. */
  steps: number[];
}

/** Disposition en colonnes : chaque machine se place une colonne après celle qui l'a atteinte en premier. */
export function chainLayout(
  start: string,
  hops: Hop[],
): { nodes: ChainNode[]; edges: ChainEdge[] } {
  const nodes = new Map<string, ChainNode>([
    [start, { ip: start, host: null, col: 0, row: 0, reachedUs: null }],
  ]);
  const edges = new Map<string, ChainEdge>();
  hops.forEach((h, i) => {
    const src = nodes.get(h.sourceIp);
    if (!src) return;
    if (!nodes.has(h.destinationIp)) {
      const col = src.col + 1;
      const row = [...nodes.values()].filter((n) => n.col === col).length;
      nodes.set(h.destinationIp, {
        ip: h.destinationIp,
        host: h.host,
        col,
        row,
        reachedUs: h.firstUs,
      });
    }
    const key = `${h.sourceIp}>${h.destinationIp}`;
    const edge = edges.get(key) ?? {
      from: h.sourceIp,
      to: h.destinationIp,
      steps: [],
    };
    edge.steps.push(i + 1);
    edges.set(key, edge);
  });
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

/** Points d'attache d'un lien selon la position relative des deux machines. */
function anchors(a: ChainNode, b: ChainNode) {
  const ax = PAD + a.col * COL;
  const ay = PAD + a.row * ROW;
  const bx = PAD + b.col * COL;
  const by = PAD + b.row * ROW;
  if (b.col > a.col)
    return {
      x1: ax + W,
      y1: ay + H / 2,
      x2: bx,
      y2: by + H / 2,
      horizontal: true,
    };
  if (b.col < a.col)
    return {
      x1: ax,
      y1: ay + H / 2,
      x2: bx + W,
      y2: by + H / 2,
      horizontal: true,
    };
  const down = b.row > a.row;
  return {
    x1: ax + W / 2,
    y1: down ? ay + H : ay,
    x2: bx + W / 2,
    y2: down ? by : by + H,
    horizontal: false,
  };
}

/**
 * Chaîne d'attaque : machines dans l'ordre où elles ont été atteintes, liens
 * numérotés par étape, liste chronologique des étapes dessous.
 */
export function AttackChain({
  investigationId,
  detections,
  utc,
  onShowEvents,
}: {
  investigationId: number;
  detections: Detection[];
  utc: boolean;
  onShowEvents: (fromUs: number, toUs: number) => void;
}) {
  const starts = [...new Set(detections.map((d) => d.sourceIp))].sort(
    (a, b) =>
      Number(isInternalIp(a)) - Number(isInternalIp(b)) || a.localeCompare(b),
  );
  const [start, setStart] = useState(starts[0] ?? "");
  const [hops, setHops] = useState<Hop[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!start) return;
    setHops(null);
    const from = Math.min(
      ...detections.filter((d) => d.sourceIp === start).map((d) => d.firstUs),
    );
    attackPath(investigationId, start, from)
      .then(setHops)
      .catch((e: unknown) => setError(toCommandError(e).message));
  }, [investigationId, start, detections]);

  return (
    <section className="attack-chain" aria-label="Chaîne d'attaque">
      <header className="attack-chain__bar">
        <span className="section-title">Chaîne d'attaque depuis</span>
        {starts.length > 1 ? (
          <select
            className="ui-input mono"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          >
            {starts.map((ip) => (
              <option key={ip} value={ip}>
                {ip} {isInternalIp(ip) ? "(interne)" : "(externe)"}
              </option>
            ))}
          </select>
        ) : (
          <span className="mono">{start}</span>
        )}
        {hops && hops.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            icon={ListOrdered}
            onClick={() =>
              onShowEvents(
                hops[0]!.firstUs,
                Math.max(...hops.map((h) => h.lastUs)),
              )
            }
          >
            Voir les alertes dans la chronologie
          </Button>
        )}
      </header>

      {error ? (
        <p className="page-error">{error}</p>
      ) : !hops ? (
        <p className="page-inline">
          <Spinner size="sm" /> Reconstruction…
        </p>
      ) : hops.length === 0 ? (
        <p className="detections__note">
          Aucune alerte de la source ne part de cette adresse : la chaîne ne
          peut pas être suivie.
        </p>
      ) : (
        <ChainDiagram start={start} hops={hops} utc={utc} />
      )}
    </section>
  );
}

/** Schéma et liste des étapes d'une chaîne d'attaque (sans chargement). */
export function ChainDiagram({
  start,
  hops,
  utc,
}: {
  start: string;
  hops: Hop[];
  utc: boolean;
}) {
  const at = (us: number) => shortTime(us, utc);
  const { nodes, edges } = chainLayout(start, hops);
  const byIp = new Map(nodes.map((n) => [n.ip, n]));
  const width = PAD * 2 + Math.max(...nodes.map((n) => n.col)) * COL + W;
  const height = PAD * 2 + Math.max(...nodes.map((n) => n.row)) * ROW + H;
  return (
    <>
      <div className="attack-chain__canvas">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label="Schéma de la chaîne d'attaque"
        >
          <defs>
            <marker
              id="chain-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M0,0 L10,5 L0,10 z" className="attack-chain__arrow" />
            </marker>
          </defs>
          {edges.map((e) => {
            const a = byIp.get(e.from)!;
            const b = byIp.get(e.to)!;
            const p = anchors(a, b);
            const bend = p.horizontal ? (p.x2 - p.x1) / 2 : (p.y2 - p.y1) / 2;
            const d = p.horizontal
              ? `M${p.x1},${p.y1} C${p.x1 + bend},${p.y1} ${p.x2 - bend},${p.y2} ${p.x2},${p.y2}`
              : `M${p.x1},${p.y1} C${p.x1},${p.y1 + bend} ${p.x2},${p.y2 - bend} ${p.x2},${p.y2}`;
            const label = e.steps.join(" · ");
            const lx = (p.x1 + p.x2) / 2;
            const ly = (p.y1 + p.y2) / 2;
            return (
              <g key={`${e.from}>${e.to}`}>
                <path
                  d={d}
                  className="attack-chain__edge"
                  markerEnd="url(#chain-arrow)"
                />
                <rect
                  x={lx - label.length * 3.6 - 6}
                  y={ly - 9}
                  width={label.length * 7.2 + 12}
                  height={18}
                  className="attack-chain__badge"
                />
                <text
                  x={lx}
                  y={ly + 4}
                  textAnchor="middle"
                  className="attack-chain__badge-text"
                >
                  {label}
                </text>
              </g>
            );
          })}
          {nodes.map((n) => {
            const x = PAD + n.col * COL;
            const y = PAD + n.row * ROW;
            const attacker = n.col === 0;
            return (
              <g
                key={n.ip}
                className={
                  attacker
                    ? "attack-chain__node attack-chain__node--attacker"
                    : "attack-chain__node"
                }
              >
                <rect x={x} y={y} width={W} height={H} />
                <text x={x + 10} y={y + 20} className="attack-chain__name">
                  {attacker ? "Attaquant" : (n.host ?? "machine")}
                </text>
                <text x={x + 10} y={y + 36} className="attack-chain__ip">
                  {n.ip}
                </text>
                {n.reachedUs !== null && (
                  <text x={x + 10} y={y + 48} className="attack-chain__time">
                    atteinte {at(n.reachedUs)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <ol className="attack-chain__steps">
        {hops.map((h, i) => (
          <li key={i}>
            <span className="attack-chain__step">{i + 1}</span>
            <span className="mono detections__muted">{at(h.firstUs)}</span>
            <span className="mono">{h.action ?? "—"}</span>
            <span className="mono detections__muted">
              {byIp.get(h.sourceIp)?.host ?? h.sourceIp} →{" "}
              {h.host ?? h.destinationIp} · {h.events} évts
            </span>
          </li>
        ))}
      </ol>
      <p className="detections__note">
        Reconstruction à vérifier : une machine atteinte par une alerte depuis
        une machine déjà compromise est considérée compromise à son tour.
      </p>
    </>
  );
}
