import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { runDetections, toCommandError, type Detection } from "../api";
import { EmptyState, Spinner } from "../components/ui";
import { AttackChain } from "./AttackChain";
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
      <AttackChain
        investigationId={investigationId}
        detections={list}
        utc={utc}
        onShowEvents={(from, to) => onShowPath(from, to, "events")}
      />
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

