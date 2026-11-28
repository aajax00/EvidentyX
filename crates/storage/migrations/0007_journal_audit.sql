-- Migration 0007 : journal d'audit des actions, chaîné par empreinte.
--
-- Chaque entrée porte l'empreinte SHA-256 de l'entrée précédente de la même
-- enquête (64 zéros pour la première) et sa propre empreinte, calculée sur
-- ses champs et cette empreinte précédente : modifier, insérer ou retirer une
-- entrée rompt la chaîne, ce que `verify_audit` signale. Les entrées ne
-- peuvent pas être modifiées ; elles disparaissent seulement avec l'enquête.

CREATE TABLE audit_log (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    investigation_id INTEGER NOT NULL REFERENCES investigations (id) ON DELETE CASCADE,
    at               INTEGER NOT NULL,
    action           TEXT    NOT NULL CHECK (length(action) > 0),
    detail           TEXT    NOT NULL,
    prev_hash        TEXT    NOT NULL CHECK (length(prev_hash) = 64),
    hash             TEXT    NOT NULL UNIQUE CHECK (length(hash) = 64)
) STRICT;

CREATE INDEX audit_by_investigation ON audit_log (investigation_id, id);

CREATE TRIGGER audit_log_immuable BEFORE UPDATE ON audit_log
BEGIN
    SELECT RAISE(ABORT, 'journal d''audit non modifiable');
END;
