import { useEffect, useState } from "react";
import { getAuditLog, toCommandError, type AuditLog } from "../api";
import { Badge, Panel, Spinner } from "../components/ui";
import { formatDateTime } from "../format";

const ACTIONS: Record<string, string> = {
  investigation_created: "Création de l'enquête",
  status_changed: "Changement de statut",
  evidence_added: "Ajout de preuve",
  evidence_analyzed: "Analyse",
  integrity_checked: "Vérification d'intégrité",
  evidence_removed: "Retrait de preuve",
  exported: "Export",
};

/**
 * Journal d'audit : actions horodatées, chaînées par empreinte SHA-256 ; la
 * chaîne est revérifiée à chaque affichage.
 */
export function AuditPanel({ investigationId, version }: { investigationId: number; version: number }) {
  const [log, setLog] = useState<AuditLog | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAuditLog(investigationId)
      .then((l) => {
        setLog(l);
        setError(null);
      })
      .catch((e: unknown) => setError(toCommandError(e).message));
  }, [investigationId, version]);

  const status =
    log &&
    (log.brokenAt === null ? (
      <Badge tone="success">Chaîne intègre · {log.entries.length} entrées</Badge>
    ) : (
      <Badge tone="danger">Chaîne rompue à l'entrée #{log.brokenAt}</Badge>
    ));

  return (
    <Panel title="Journal d'audit" className="ui-panel--flush" actions={status}>
      {error ? (
        <p className="page-error dash-pad">{error}</p>
      ) : !log ? (
        <p className="page-inline dash-pad">
          <Spinner size="sm" /> Vérification de la chaîne…
        </p>
      ) : log.entries.length === 0 ? (
        <p className="text-muted dash-pad">Aucune action journalisée (enquête antérieure au journal d'audit).</p>
      ) : (
        <div className="audit-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Date</th>
                <th scope="col">Action</th>
                <th scope="col">Détail</th>
                <th scope="col">Empreinte</th>
              </tr>
            </thead>
            <tbody>
              {[...log.entries].reverse().map((e) => (
                <tr key={e.id} className={e.id === log.brokenAt ? "audit-broken" : undefined}>
                  <td className="mono">{e.id}</td>
                  <td className="mono">{formatDateTime(e.at)}</td>
                  <td>{ACTIONS[e.action] ?? e.action}</td>
                  <td className="mono audit-detail">{e.detail}</td>
                  <td className="mono" title={e.hash}>
                    {e.hash.slice(0, 12)}…
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
