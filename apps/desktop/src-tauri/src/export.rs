//! Exports JSON et CSV des événements filtrés et des détections. L'empreinte
//! SHA-256 est calculée en relisant le fichier écrit, puis l'export est inscrit
//! au journal d'audit de l'enquête.

use crate::error::CommandError;
use crate::state::AppState;
use crate::timeline::{detection_dtos, EventDto, FilterDto};
use evidentyx_core::InvestigationId;
use evidentyx_evidence::HashingReader;
use evidentyx_storage::{AuditAction, EventFilter, Storage};
use serde::Serialize;
use std::fs::File;
use std::io::{self, BufWriter, Write};
use std::path::Path;

/// Miroir TypeScript : `ExportResult` dans `apps/desktop/src/api.ts`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportDto {
    pub path: String,
    pub rows: u64,
    pub bytes: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Format {
    Json,
    Csv,
}

fn parse_format(format: &str) -> Result<Format, CommandError> {
    match format {
        "json" => Ok(Format::Json),
        "csv" => Ok(Format::Csv),
        other => Err(CommandError::invalid_argument(format!(
            "Format d'export inconnu : {other}"
        ))),
    }
}

fn io_err(e: io::Error) -> CommandError {
    CommandError::new("io", format!("Export interrompu : {e}"))
}

/// Date ISO 8601 UTC à la microseconde : `2026-11-24T02:17:05.123456Z`.
fn iso_utc(us: i64) -> String {
    let (secs, micros) = (us.div_euclid(1_000_000), us.rem_euclid(1_000_000));
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // Jours depuis 1970 → date civile (algorithme de H. Hinnant).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{micros:06}Z",
        rem / 3600,
        rem / 60 % 60,
        rem % 60
    )
}

/// Cellule CSV (RFC 4180). Une cellule qui commence par `=`, `+`, `-`, `@`,
/// tabulation ou retour chariot est préfixée d'une apostrophe : les journaux
/// contiennent du texte choisi par l'attaquant, qui ne doit pas devenir une
/// formule à l'ouverture dans un tableur.
fn cell(value: &str) -> String {
    let value = if value.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        format!("'{value}")
    } else {
        value.to_owned()
    };
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value
    }
}

fn csv_line(out: &mut impl Write, cells: &[String]) -> io::Result<()> {
    let line: Vec<String> = cells.iter().map(|c| cell(c)).collect();
    writeln!(out, "{}", line.join(","))
}

fn opt<T: ToString>(v: Option<T>) -> String {
    v.map(|v| v.to_string()).unwrap_or_default()
}

const EVENT_COLUMNS: [&str; 22] = [
    "id",
    "time_utc",
    "time_us",
    "time_precision",
    "time_basis",
    "kind",
    "host",
    "source_ip",
    "source_port",
    "destination_ip",
    "destination_port",
    "user",
    "action",
    "outcome",
    "message",
    "evidence_id",
    "line",
    "record",
    "byte_offset",
    "raw_truncated",
    "attributes",
    "raw",
];

fn event_row(e: &EventDto) -> Vec<String> {
    vec![
        e.id.to_string(),
        opt(e.time_us.map(iso_utc)),
        opt(e.time_us),
        opt(e.time_precision),
        opt(e.time_basis),
        e.kind.to_owned(),
        opt(e.host.as_deref()),
        opt(e.source_ip.as_deref()),
        opt(e.source_port),
        opt(e.destination_ip.as_deref()),
        opt(e.destination_port),
        opt(e.user.as_deref()),
        opt(e.action.as_deref()),
        opt(e.outcome),
        e.message.clone(),
        e.evidence_id.to_string(),
        opt(e.line),
        opt(e.record),
        e.byte_offset.to_string(),
        e.raw_truncated.to_string(),
        serde_json::to_string(&e.attributes).unwrap_or_default(),
        e.raw.clone(),
    ]
}

/// Écrit tous les événements retenus par le filtre, page par page.
fn write_events(
    s: &Storage,
    inv: InvestigationId,
    filter: &EventFilter,
    format: Format,
    out: &mut impl Write,
) -> Result<u64, CommandError> {
    const PAGE: u32 = 1000;
    let mut rows = 0u64;
    match format {
        Format::Csv => csv_line(out, &EVENT_COLUMNS.map(String::from)).map_err(io_err)?,
        Format::Json => out.write_all(b"[").map_err(io_err)?,
    }
    loop {
        let page = s.events_window(inv, filter, rows, PAGE)?;
        for e in page.iter().map(|e| EventDto::from(e.clone())) {
            match format {
                Format::Csv => csv_line(out, &event_row(&e)).map_err(io_err)?,
                Format::Json => {
                    out.write_all(if rows == 0 { b"\n" } else { b",\n" })
                        .map_err(io_err)?;
                    serde_json::to_writer(&mut *out, &e)
                        .map_err(|e| io_err(io::Error::other(e)))?;
                }
            }
            rows += 1;
        }
        if page.len() < PAGE as usize {
            break;
        }
    }
    if format == Format::Json {
        out.write_all(b"\n]\n").map_err(io_err)?;
    }
    Ok(rows)
}

fn write_detections(
    s: &Storage,
    inv: InvestigationId,
    format: Format,
    out: &mut impl Write,
) -> Result<u64, CommandError> {
    let list = detection_dtos(s, inv)?;
    match format {
        Format::Json => {
            serde_json::to_writer_pretty(&mut *out, &list)
                .map_err(|e| io_err(io::Error::other(e)))?;
            out.write_all(b"\n").map_err(io_err)?;
        }
        Format::Csv => {
            let head = [
                "rule_id",
                "rule_version",
                "title",
                "severity",
                "source_ip",
                "action",
                "first_utc",
                "last_utc",
                "first_us",
                "last_us",
                "events",
                "peak",
                "event_ids",
            ];
            csv_line(out, &head.map(String::from)).map_err(io_err)?;
            for d in &list {
                let ids: Vec<String> = d.event_ids.iter().map(i64::to_string).collect();
                csv_line(
                    out,
                    &[
                        d.rule_id.to_owned(),
                        d.rule_version.to_string(),
                        d.title.to_owned(),
                        d.severity.to_owned(),
                        d.source_ip.clone(),
                        opt(d.action.as_deref()),
                        iso_utc(d.first_us),
                        iso_utc(d.last_us),
                        d.first_us.to_string(),
                        d.last_us.to_string(),
                        d.events.to_string(),
                        d.peak.to_string(),
                        ids.join(" "),
                    ],
                )
                .map_err(io_err)?;
            }
        }
    }
    Ok(list.len() as u64)
}

/// Écrit le fichier, en calcule l'empreinte et journalise l'export. Un
/// fichier partiel est supprimé en cas d'erreur.
fn export(
    s: &mut Storage,
    inv: InvestigationId,
    path: &str,
    what: &str,
    write: impl FnOnce(&Storage, &mut BufWriter<File>) -> Result<u64, CommandError>,
) -> Result<ExportDto, CommandError> {
    // Vérifie l'enquête avant de créer le fichier.
    s.investigation(inv)?;
    let p = Path::new(path);
    let result = (|| {
        let mut out = BufWriter::new(File::create(p).map_err(io_err)?);
        let rows = write(s, &mut out)?;
        out.into_inner()
            .map_err(|e| io_err(e.into_error()))?
            .sync_all()
            .map_err(io_err)?;
        let mut reader = HashingReader::new(File::open(p).map_err(io_err)?);
        io::copy(&mut reader, &mut io::sink()).map_err(io_err)?;
        let bytes = reader.bytes_read();
        Ok::<_, CommandError>((rows, bytes, reader.finish().to_string()))
    })();
    let (rows, bytes, sha256) = result.inspect_err(|_| {
        let _ = std::fs::remove_file(p);
    })?;
    let name = p.file_name().map_or(path.into(), |n| n.to_string_lossy());
    s.record_audit(
        inv,
        AuditAction::Exported,
        &format!("{what} · {rows} lignes · {name} · SHA-256 {sha256}"),
    )?;
    Ok(ExportDto {
        path: path.to_owned(),
        rows,
        bytes,
        sha256,
    })
}

/// Exporte les événements retenus par le filtre de la chronologie.
// shortcut: le stockage reste verrouillé pendant l'export ; passer à une connexion de lecture dédiée si les gros exports bloquent l'interface.
#[tauri::command(async)]
pub fn export_events(
    state: tauri::State<'_, AppState>,
    investigation_id: i64,
    filter: FilterDto,
    format: String,
    path: String,
) -> Result<ExportDto, CommandError> {
    let format = parse_format(&format)?;
    let filter = EventFilter::try_from(filter)?;
    let what = format!(
        "Événements filtrés ({})",
        if format == Format::Csv { "CSV" } else { "JSON" }
    );
    let inv = InvestigationId::new(investigation_id);
    state.with_storage(|s| {
        export(s, inv, &path, &what, |s, out| {
            write_events(s, inv, &filter, format, out)
        })
    })
}

/// Exporte les détections de l'enquête.
#[tauri::command(async)]
pub fn export_detections(
    state: tauri::State<'_, AppState>,
    investigation_id: i64,
    format: String,
    path: String,
) -> Result<ExportDto, CommandError> {
    let format = parse_format(&format)?;
    let what = format!(
        "Détections ({})",
        if format == Format::Csv { "CSV" } else { "JSON" }
    );
    let inv = InvestigationId::new(investigation_id);
    state.with_storage(|s| {
        export(s, inv, &path, &what, |s, out| {
            write_detections(s, inv, format, out)
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn date_iso() {
        assert_eq!(iso_utc(0), "1970-01-01T00:00:00.000000Z");
        assert_eq!(
            iso_utc(1_795_399_025_123_456),
            "2026-11-23T01:57:05.123456Z"
        );
        assert_eq!(iso_utc(951_782_400_000_000), "2000-02-29T00:00:00.000000Z");
        assert_eq!(iso_utc(-1), "1969-12-31T23:59:59.999999Z");
    }

    #[test]
    fn cellules_csv() {
        assert_eq!(cell("abc"), "abc");
        assert_eq!(cell("a,b"), "\"a,b\"");
        assert_eq!(cell("dit \"non\""), "\"dit \"\"non\"\"\"");
        assert_eq!(cell("=cmd|' /C calc'!A0"), "'=cmd|' /C calc'!A0");
        assert_eq!(cell("-1"), "'-1");
    }

    #[test]
    fn export_complet_et_journalise() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("vide.csv");
        let mut db = Storage::open_in_memory().unwrap();
        let inv = db
            .create_investigation(
                &evidentyx_core::InvestigationName::parse("Export").unwrap(),
                &evidentyx_core::InvestigationDescription::default(),
            )
            .unwrap()
            .id;
        let r = export(&mut db, inv, path.to_str().unwrap(), "Test", |s, out| {
            write_events(s, inv, &EventFilter::default(), Format::Csv, out)
        })
        .unwrap();
        let content = std::fs::read(&path).unwrap();
        assert_eq!(r.rows, 0);
        assert_eq!(r.bytes, content.len() as u64);
        assert!(content.starts_with(b"id,time_utc,"));
        let log = db.audit_log(inv).unwrap();
        assert_eq!(log.last().unwrap().action, "exported");
        assert!(log.last().unwrap().detail.ends_with(&r.sha256));
    }
}
