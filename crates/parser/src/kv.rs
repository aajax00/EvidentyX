//! Journaux `clé=valeur` (logfmt) : `2026-11-24T00:00:20Z src=10.0.0.1 user=bob msg="texte libre"`.
//!
//! Une ligne par enregistrement ; les valeurs entre guillemets peuvent contenir
//! des espaces (`\"` échappe un guillemet). Les mots isolés qui précèdent la
//! première paire forment l'horodatage (`timestamp`). Les lignes vides et les
//! commentaires (`#`) sont ignorés. Les champs sont rattachés comme ceux du JSON.

use crate::fields::{map_fields, Scalar};
use crate::json::{read_line_bounded, trim_ascii};
use crate::{Format, ParseContext, ParseError, ParseReport, MAX_RECORD_BYTES};
use evidentyx_core::{NewEvent, SourceRef};
use std::io::{BufReader, Read};
use std::sync::atomic::Ordering;

/// Paires minimales pour qu'une ligne soit reconnue comme `clé=valeur`.
const MIN_PAIRS: usize = 3;

/// Découpe une ligne en champs ; `None` si elle compte moins de `MIN_PAIRS` paires.
fn split(line: &str) -> Option<Vec<(String, Scalar)>> {
    let mut fields: Vec<(String, Scalar)> = Vec::new();
    let mut leading: Vec<String> = Vec::new();
    let mut chars = line.chars().peekable();
    loop {
        while chars.next_if(|c| c.is_whitespace()).is_some() {}
        if chars.peek().is_none() {
            break;
        }
        // Jeton : clé (jusqu'à `=`) puis valeur, éventuellement entre guillemets.
        let mut token = String::new();
        let mut key: Option<String> = None;
        while let Some(&c) = chars.peek() {
            if c.is_whitespace() {
                break;
            }
            chars.next();
            if c == '=' && key.is_none() && !token.is_empty() {
                key = Some(std::mem::take(&mut token));
                if chars.peek() == Some(&'"') {
                    chars.next();
                    while let Some(c) = chars.next() {
                        match c {
                            '\\' if chars.peek() == Some(&'"') => {
                                token.push(chars.next().unwrap_or('"'))
                            }
                            '"' => break,
                            _ => token.push(c),
                        }
                    }
                }
            } else {
                token.push(c);
            }
        }
        match key {
            Some(k) => fields.push((k, Scalar::Text(token))),
            None if fields.is_empty() => leading.push(token),
            None => {} // mot isolé après les paires : conservé dans la ligne brute.
        }
    }
    if fields.len() < MIN_PAIRS {
        return None;
    }
    if !leading.is_empty()
        && !fields
            .iter()
            .any(|(k, _)| k.eq_ignore_ascii_case("timestamp"))
    {
        fields.insert(0, ("timestamp".into(), Scalar::Text(leading.join(" "))));
    }
    Some(fields)
}

fn content_lines(head: &[u8]) -> impl Iterator<Item = &str> {
    // Dernière ligne possiblement tronquée par la fenêtre de lecture : ignorée.
    let text = std::str::from_utf8(head)
        .unwrap_or_else(|e| std::str::from_utf8(&head[..e.valid_up_to()]).unwrap_or_default());
    let complete = text.rfind('\n').map_or("", |i| &text[..i]);
    complete
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .take(50)
}

/// Au moins 80 % des premières lignes significatives sont des lignes `clé=valeur`.
pub fn detect(head: &[u8]) -> Option<Format> {
    let (mut total, mut ok) = (0, 0);
    for line in content_lines(head) {
        total += 1;
        ok += usize::from(split(line).is_some());
    }
    (total > 0 && ok * 5 >= total * 4).then_some(Format::KeyValue)
}

pub fn parse(
    reader: impl Read,
    ctx: ParseContext<'_>,
    sink: &mut dyn FnMut(NewEvent) -> Result<(), String>,
) -> Result<ParseReport, ParseError> {
    let mut report = ParseReport::new(Format::KeyValue);
    let mut reader = BufReader::with_capacity(1 << 16, reader);
    let (mut offset, mut line_no, mut record_no) = (0u64, 0u64, 0u64);
    let mut buf = Vec::new();
    loop {
        if ctx.cancel.load(Ordering::Relaxed) {
            return Err(ParseError::Cancelled);
        }
        buf.clear();
        let n = read_line_bounded(&mut reader, &mut buf)?;
        if n == 0 {
            break;
        }
        line_no += 1;
        let start = offset;
        offset += n as u64;
        report.bytes = offset;
        if line_no.is_multiple_of(256) {
            (ctx.on_progress)(offset);
        }
        let mut content: &[u8] = &buf;
        if line_no == 1 && content.starts_with(&[0xEF, 0xBB, 0xBF]) {
            content = &content[3..];
        }
        let trimmed = trim_ascii(content);
        if trimmed.is_empty() || trimmed.starts_with(b"#") {
            continue;
        }
        report.records += 1;
        if buf.len() > MAX_RECORD_BYTES {
            report.error(
                line_no,
                start,
                format!("ligne trop longue (plus de {MAX_RECORD_BYTES} octets)"),
            );
            continue;
        }
        let text = String::from_utf8_lossy(trimmed);
        let Some(fields) = split(&text) else {
            report.error(line_no, start, "ligne sans paires clé=valeur");
            continue;
        };
        if report.time_field.is_none() {
            report.time_field = fields
                .iter()
                .find(|(k, _)| crate::fields::TIME.contains(&crate::fields::norm(k).as_str()))
                .map(|(k, _)| k.clone());
        }
        record_no += 1;
        let source = SourceRef {
            evidence_id: ctx.evidence_id,
            byte_offset: start,
            line: Some(line_no),
            record: Some(record_no),
        };
        let event = map_fields(source, &text, fields);
        if let Err(e) = event.validate() {
            report.error(line_no, start, e.to_string());
            continue;
        }
        sink(event).map_err(ParseError::Sink)?;
        report.events += 1;
    }
    (ctx.on_progress)(offset);
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decoupe_guillemets_et_horodatage() {
        let f = split(r#"2026-11-24T00:00:20Z src=10.0.0.1 user=bob msg="échec \"root\" ici" n=3"#)
            .unwrap();
        let get = |k: &str| f.iter().find(|(key, _)| key == k).map(|(_, v)| v.text());
        assert_eq!(get("timestamp").as_deref(), Some("2026-11-24T00:00:20Z"));
        assert_eq!(get("msg").as_deref(), Some("échec \"root\" ici"));
        assert_eq!(get("n").as_deref(), Some("3"));
        assert!(split("Nov 24 sshd: connexion refusée a=1").is_none());
    }

    #[test]
    fn detection_ignore_commentaires() {
        let head =
            b"# commentaire\n2026-11-24T00:00:20Z a=1 b=2 c=3\n2026-11-24T00:00:21Z a=1 b=2 c=3\n";
        assert_eq!(detect(head), Some(Format::KeyValue));
        assert_eq!(detect(b"a,b,c\n1,2,3\n"), None);
    }
}
