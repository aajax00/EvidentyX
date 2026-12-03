import { useEffect, useState } from "react";
import { Network, Route, ShieldCheck } from "lucide-react";
import { attackPath, runDetections, toCommandError, type Detection, type Hop } from "../api";
import { Button, EmptyState, Spinner } from "../components/ui";
import { isInternalIp } from "./EntityGraph";
import { formatMs } from "./eventFormat";

const SEVERITIES = [
  { id: "critical", label: "Critique" },
  { id: "high", label: "Élevée" },
  { id: "medium", label: "Moyenne" },
  { id: "low", label: "Faible" },
] as const;

const LABEL: Record<Detection["severity"], string> = { critical: "Critique", high: "Élevée", medium: "Moyenne", low: "Faible" };
const number = new Intl.NumberFormat("fr-FR");

/**
 * Détections de l'enquête : règles versionnées appliquées à tous ses événements.
 * Un clic affiche dans la chronologie les événements qui justifient la détection.
 */
export function DetectionsView({
  investigationId,
  utc,
  onOpen,
  onShowPath,
}: {
  investigationId: number;
  utc: boolean;
  onOpen: (d: Detection) => void;
  onShowPath: (fromUs: number, toUs: number, view: "events" | "graph") => void;
}) {
  const [list, setList] = useState<Detection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [severity, setSeverity] = useState<Detection["severity"] | null>(null);

  useEffect(() => {
    runDetections(investigationId)
      .then(setList)
      .catch((e: unknown) => setError(toCommandError(e).message));
  }, [investigationId]);

  if (error) return <p className="page-error">Détections indisponibles : {error}</p>;
  if (!list)
    return (
      <p className="page-inline">
        <Spinner size="sm" /> Application des règles…
      </p>
    );
  if (list.length === 0)
    return (
      <EmptyState icon={ShieldCheck} title="Aucune détection">
        Aucune règle ne s'est déclenchée sur les événements de cette enquête. Les règles appliquées sont décrites dans le guide.
      </EmptyState>
    );

  const shown = severity ? list.filter((d) => d.severity === severity) : list;
  const period = (d: Detection) =>
    `${formatMs(Math.floor(d.firstUs / 1000), utc)} → ${formatMs(Math.floor(d.lastUs / 1000), utc)}`;

  return (
    <div className="detections">
      <p className="detections__note">
        Toutes les détections de l'enquête (les filtres de la chronologie ne s'appliquent pas ici). Une détection signale un
        comportement à vérifier, pas une compromission avérée.
      </p>
      <AttackPath investigationId={investigationId} detections={list} utc={utc} onShow={onShowPath} />
      <div className="sev-strip" role="group" aria-label="Filtrer par gravité">
        {SEVERITIES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`sev-card sev-card--${s.id}${severity === s.id ? " sev-card--active" : ""}`}
            aria-pressed={severity === s.id}
            onClick={() => setSeverity((cur) => (cur === s.id ? null : s.id))}
          >
            <span className="section-title">{s.label}</span>
            <span className="mono sev-card__count">{list.filter((d) => d.severity === s.id).length}</span>
          </button>
        ))}
      </div>
      <div className="timeline-table detections__table" role="table" aria-label="Détections">
        <div className="detections__row timeline-row--head" role="row">
          <span role="columnheader">Gravité</span>
          <span role="columnheader">Règle</span>
          <span role="columnheader">Adresse source</span>
          <span role="columnheader">Période</span>
          <span role="columnheader">Événements</span>
        </div>
        <div className="detections__scroller">
          {shown.map((d) => (
            <button
              key={`${d.ruleId}-${d.sourceIp}-${d.firstUs}`}
              type="button"
              role="row"
              className="detections__row"
              title={`${d.description} Cliquer pour afficher les événements.`}
              onClick={() => onOpen(d)}
            >
              <span role="cell">
                <span className={`ui-badge ui-badge--${d.severity === "medium" ? "warning" : d.severity === "low" ? "info" : "danger"}`}>
                  {LABEL[d.severity]}
                </span>
              </span>
              <span role="cell" className="detections__rule">
                {d.title}
                {d.action && <span className="mono"> · {d.action}</span>}{" "}
                <span className="mono detections__version">{d.ruleId} v{d.ruleVersion}</span>
              </span>
              <span role="cell" className="mono">{d.sourceIp}</span>
              <span role="cell" className="mono detections__muted">{period(d)}</span>
              <span role="cell" className="mono">
                {number.format(d.events)} <span className="detections__muted">(pic {number.format(d.peak)})</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Chemin d'attaque : depuis une adresse en cause (externe d'abord), les alertes
 * de la source suivies de machine en machine dans l'ordre du temps.
 */
function AttackPath({
  investigationId,
  detections,
  utc,
  onShow,
}: {
  investigationId: number;
  detections: Detection[];
  utc: boolean;
  onShow: (fromUs: number, toUs: number, view: "events" | "graph") => void;
}) {
  const starts = [...new Set(detections.map((d) => d.sourceIp))].sort(
    (a, b) => Number(isInternalIp(a)) - Number(isInternalIp(b)) || a.localeCompare(b),
  );
  const [start, setStart] = useState(starts[0] ?? "");
  const [hops, setHops] = useState<Hop[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trace = () => {
    const from = Math.min(...detections.filter((d) => d.sourceIp === start).map((d) => d.firstUs));
    setError(null);
    attackPath(investigationId, start, from)
      .then(setHops)
      .catch((e: unknown) => setError(toCommandError(e).message));
  };
  const at = (us: number) => formatMs(Math.floor(us / 1000), utc);
  const first = hops?.[0]?.firstUs ?? 0;
  const last = hops ? Math.max(...hops.map((h) => h.lastUs)) : 0;

  return (
    <section className="attack-path" aria-label="Chemin d'attaque">
      <div className="attack-path__bar">
        <span className="section-title">Chemin d'attaque depuis</span>
        <select className="ui-input mono" value={start} onChange={(e) => (setStart(e.target.value), setHops(null))}>
          {starts.map((ip) => (
            <option key={ip} value={ip}>
              {ip} {isInternalIp(ip) ? "(interne)" : "(externe)"}
            </option>
          ))}
        </select>
        <Button size="sm" icon={Route} onClick={trace}>
          Retracer
        </Button>
        {hops && hops.length > 0 && (
          <>
            <Button size="sm" variant="ghost" onClick={() => onShow(first, last, "events")}>
              Chronologie
            </Button>
            <Button size="sm" variant="ghost" icon={Network} onClick={() => onShow(first, last, "graph")}>
              Graphe
            </Button>
          </>
        )}
      </div>
      {error && <p className="page-error">{error}</p>}
      {hops && hops.length === 0 && (
        <p className="detections__note">
          Aucune alerte de la source ne part de cette adresse : le chemin ne peut pas être suivi (les règles à seuil seules
          ne relient pas les machines).
        </p>
      )}
      {hops && hops.length > 0 && (
        <ol className="attack-path__steps">
          {hops.map((h, i) => (
            <li key={i}>
              <span className="mono attack-path__index">{String(i + 1).padStart(2, "0")}</span>
              <span className="mono detections__muted">
                {at(h.firstUs)} → {at(h.lastUs)}
              </span>
              <span className="mono">
                {h.sourceIp} → {h.destinationIp}
                {h.host && <span className="detections__muted"> ({h.host})</span>}
              </span>
              <span className="mono">{h.action ?? "—"}</span>
              <span className="mono detections__muted">{number.format(h.events)} évts</span>
            </li>
          ))}
        </ol>
      )}
      {hops && hops.length > 0 && (
        <p className="detections__note">
          Une machine atteinte par une alerte depuis une machine déjà compromise est compromise à son tour. C'est une
          reconstruction à vérifier dans la chronologie, pas une preuve de chaque rebond.
        </p>
      )}
    </section>
  );
}
