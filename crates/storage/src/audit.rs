//! Journal d'audit : chaque action sur une enquête, horodatée et chaînée par
//! empreinte SHA-256 à l'action précédente de la même enquête.
//!
//! Empreinte d'une entrée = SHA-256 de
//! `prev_hash \n id \n investigation_id \n at \n action \n detail`.
//! La vérification recalcule toute la chaîne : une entrée modifiée, retirée
//! ou insérée hors de cette API est détectée à sa position.

use crate::error::{Result, StorageError};
use crate::Storage;
use evidentyx_core::{InvestigationId, Timestamp};
use rusqlite::{params, OptionalExtension, Transaction};
use sha2::{Digest, Sha256};

/// Empreinte précédente de la première entrée d'une enquête.
const GENESIS: &str = "0000000000000000000000000000000000000000000000000000000000000000";

/// Actions journalisées. Les identifiants sont stockés : ne jamais les renommer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AuditAction {
    InvestigationCreated,
    StatusChanged,
    EvidenceAdded,
    EvidenceAnalyzed,
    IntegrityChecked,
    EvidenceRemoved,
    Exported,
}

impl AuditAction {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::InvestigationCreated => "investigation_created",
            Self::StatusChanged => "status_changed",
            Self::EvidenceAdded => "evidence_added",
            Self::EvidenceAnalyzed => "evidence_analyzed",
            Self::IntegrityChecked => "integrity_checked",
            Self::EvidenceRemoved => "evidence_removed",
            Self::Exported => "exported",
        }
    }
}

/// Entrée relue du journal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuditEntry {
    pub id: i64,
    pub at: Timestamp,
    /// Identifiant stocké de l'action (voir `AuditAction::as_str`).
    pub action: String,
    pub detail: String,
    pub prev_hash: String,
    pub hash: String,
}

/// Résultat de la vérification de la chaîne d'une enquête.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuditVerification {
    pub entries: u64,
    /// Première entrée dont l'empreinte ou le chaînage ne correspond pas.
    pub broken_at: Option<i64>,
}

fn entry_hash(
    prev: &str,
    id: i64,
    investigation: i64,
    at: i64,
    action: &str,
    detail: &str,
) -> String {
    let digest = Sha256::digest(format!(
        "{prev}\n{id}\n{investigation}\n{at}\n{action}\n{detail}"
    ));
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// Ajoute une entrée dans la transaction donnée (l'action et sa trace sont
/// enregistrées ensemble, ou pas du tout).
pub(crate) fn append(
    tx: &Transaction<'_>,
    now: Timestamp,
    investigation: InvestigationId,
    action: AuditAction,
    detail: &str,
) -> Result<()> {
    let last: Option<(i64, String)> = tx
        .query_row(
            "SELECT at, hash FROM audit_log WHERE investigation_id = ?1 ORDER BY id DESC LIMIT 1",
            [investigation.get()],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    // Horodatage jamais antérieur à l'entrée précédente, même si l'horloge recule.
    let at = last
        .as_ref()
        .map_or(now.unix_millis(), |(t, _)| now.unix_millis().max(*t));
    let prev = last.map_or_else(|| GENESIS.to_owned(), |(_, h)| h);
    let id: i64 = tx.query_row("SELECT coalesce(max(id), 0) + 1 FROM audit_log", [], |r| {
        r.get(0)
    })?;
    let hash = entry_hash(&prev, id, investigation.get(), at, action.as_str(), detail);
    tx.execute(
        "INSERT INTO audit_log (id, investigation_id, at, action, detail, prev_hash, hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            id,
            investigation.get(),
            at,
            action.as_str(),
            detail,
            prev,
            hash
        ],
    )?;
    Ok(())
}

impl Storage {
    /// Journalise une action décidée hors du stockage (analyse, export).
    pub fn record_audit(
        &mut self,
        investigation: InvestigationId,
        action: AuditAction,
        detail: &str,
    ) -> Result<()> {
        self.investigation(investigation)?;
        let now = self.clock.now();
        let tx = self.conn.transaction()?;
        append(&tx, now, investigation, action, detail)?;
        tx.commit()?;
        Ok(())
    }

    /// Journal d'une enquête, du plus ancien au plus récent.
    pub fn audit_log(&self, investigation: InvestigationId) -> Result<Vec<AuditEntry>> {
        self.investigation(investigation)?;
        let mut stmt = self.conn.prepare(
            "SELECT id, at, action, detail, prev_hash, hash FROM audit_log
             WHERE investigation_id = ?1 ORDER BY id",
        )?;
        let rows = stmt.query_map([investigation.get()], |r| {
            Ok(AuditEntry {
                id: r.get(0)?,
                at: Timestamp::from_unix_millis(r.get(1)?),
                action: r.get(2)?,
                detail: r.get(3)?,
                prev_hash: r.get(4)?,
                hash: r.get(5)?,
            })
        })?;
        rows.map(|r| r.map_err(StorageError::from)).collect()
    }

    /// Recalcule la chaîne : chaque entrée doit pointer sur l'empreinte de la
    /// précédente et son empreinte doit correspondre à son contenu.
    pub fn verify_audit(&self, investigation: InvestigationId) -> Result<AuditVerification> {
        let entries = self.audit_log(investigation)?;
        let mut prev = GENESIS.to_owned();
        let broken_at = entries
            .iter()
            .find(|e| {
                let expected = entry_hash(
                    &prev,
                    e.id,
                    investigation.get(),
                    e.at.unix_millis(),
                    &e.action,
                    &e.detail,
                );
                let broken = e.prev_hash != prev || e.hash != expected;
                prev.clone_from(&e.hash);
                broken
            })
            .map(|e| e.id);
        Ok(AuditVerification {
            entries: entries.len() as u64,
            broken_at,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use evidentyx_core::{InvestigationDescription, InvestigationName};

    fn setup() -> (Storage, InvestigationId) {
        let mut db = Storage::open_in_memory().unwrap();
        let inv = db
            .create_investigation(
                &InvestigationName::parse("Audit").unwrap(),
                &InvestigationDescription::default(),
            )
            .unwrap();
        db.record_audit(inv.id, AuditAction::EvidenceAnalyzed, "auth.log")
            .unwrap();
        db.record_audit(inv.id, AuditAction::Exported, "export.csv")
            .unwrap();
        (db, inv.id)
    }

    #[test]
    fn chaine_intacte() {
        let (db, id) = setup();
        let log = db.audit_log(id).unwrap();
        assert_eq!(log.len(), 3);
        assert_eq!(log[0].action, "investigation_created");
        assert_eq!(log[0].prev_hash, GENESIS);
        assert_eq!(log[1].prev_hash, log[0].hash);
        assert_eq!(
            db.verify_audit(id).unwrap(),
            AuditVerification {
                entries: 3,
                broken_at: None
            }
        );
    }

    #[test]
    fn modification_refusee() {
        let (db, _) = setup();
        assert!(db
            .conn
            .execute("UPDATE audit_log SET detail = 'x'", [])
            .is_err());
    }

    #[test]
    fn falsification_detectee() {
        let (db, id) = setup();
        let second = db.audit_log(id).unwrap()[1].id;
        db.conn
            .execute_batch("DROP TRIGGER audit_log_immuable")
            .unwrap();
        db.conn
            .execute(
                "UPDATE audit_log SET detail = 'autre' WHERE id = ?1",
                [second],
            )
            .unwrap();
        assert_eq!(db.verify_audit(id).unwrap().broken_at, Some(second));
    }

    #[test]
    fn retrait_detecte() {
        let (db, id) = setup();
        let log = db.audit_log(id).unwrap();
        db.conn
            .execute("DELETE FROM audit_log WHERE id = ?1", [log[1].id])
            .unwrap();
        assert_eq!(db.verify_audit(id).unwrap().broken_at, Some(log[2].id));
    }
}
