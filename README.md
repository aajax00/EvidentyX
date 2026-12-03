<p align="center"><img src="docs/assets/logo.png" alt="Logo EVIDENTYX" width="280"></p>

# EVIDENTYX

**Plateforme d'investigation numérique et de reconstruction d'incidents**

[![Publication](https://img.shields.io/github/v/release/aajax00/EvidentyX?include_prereleases&label=version)](https://github.com/aajax00/EvidentyX/releases)
[![Intégration continue](https://github.com/aajax00/EvidentyX/actions/workflows/ci.yml/badge.svg)](https://github.com/aajax00/EvidentyX/actions/workflows/ci.yml)
[![Licence](https://img.shields.io/badge/licence-Apache%202.0-blue)](LICENSE)
![Plateformes](https://img.shields.io/badge/plateformes-Linux%20%7C%20Windows%20%7C%20macOS-informational)

> *Chaque trace. Chaque connexion. Chaque vérité.*

EVIDENTYX est une application de bureau open source, multiplateforme (Linux, Windows, macOS) et fonctionnant entièrement hors ligne. Elle transforme des preuves numériques fragmentées (journaux, captures réseau) en enquêtes structurées, chronologiques et explicables.

- **Déterministe** : aucune IA générative, aucun service cloud. Une même entrée et les mêmes règles produisent toujours le même résultat.
- **Explicable** : chaque corrélation et chaque détection renvoie aux événements sources qui la justifient.
- **Respectueuse des preuves** : les fichiers sources ne sont jamais modifiés ; leur intégrité est garantie par SHA-256.
- **Locale** : aucune télémétrie, aucun compte, aucun envoi de données.

## Fonctionnalités

| Domaine | Disponible |
|---|---|
| Enquêtes | Création, archivage (lecture seule), recherche, tableau de bord |
| Preuves | Ajout par sélection ou glisser-déposer, empreinte SHA-256, vérification d'intégrité, fichiers jamais modifiés |
| Formats | JSON / JSON Lines, CSV, Syslog (RFC 3164, 5424), journaux d'accès Apache et Nginx, journaux clé=valeur (logfmt), PCAP / PCAPNG |
| Chronologie | Liste virtualisée (millions d'événements), filtres, fuseau local ou UTC, heures incertaines signalées, détail avec texte brut et position dans la preuve |
| Corrélation | Regroupements par adresse, compte, hôte ou flux réseau ; pivots en un clic |
| Graphe | Entités illustrées (poste, Internet, serveur, compte), relations nommées, inspecteur, isolation |
| Détection | Moteur de règles versionnées et déterministes (force brute, pulvérisation de mots de passe, balayage) — affichage à venir |
| Aide | Guide d'utilisation intégré |

## État du projet

⚠️ **Développement précoce — version 0.3.0.** Enquêtes, import de preuves (empreinte SHA-256, intégrité), extraction d'événements (JSON, CSV, Syslog, Apache/Nginx, PCAP), chronologie filtrable, regroupements, pivots et graphe des entités disponibles ; détection et rapports arrivent avec la phase 4.

| Phase | Contenu | État |
|---|---|---|
| 1 — Fondations | Dépôt, workspace Rust, Tauri 2, React/TypeScript, système de design, gestion des enquêtes | ✅ Terminée (`v0.1.0`) |
| 2 — Ingestion | Modèle canonique, JSON, CSV, Syslog, Apache/Nginx, PCAP, hachage SHA-256 | ✅ Terminée (`v0.2.0`) |
| 3 — Moteur d'enquête | Normalisation, SQLite, chronologie, corrélation, graphe | ✅ Terminée (`v0.3.0`) |
| 4 — Détection et rapports | Règles de détection, coffre de preuves, exports PDF/JSON/CSV | 🟡 Prochaine |
| 5 — Stabilisation | Tests, sécurité, performances, paquets signés | ⚪ Planifiée |

Le détail est dans [`docs/feuille-de-route.md`](docs/feuille-de-route.md).

## Installation

Les paquets (Linux, Windows, macOS) sont joints aux [publications](https://github.com/aajax00/EvidentyX/releases). Voir le [guide d'installation](docs/installation.md).

## Démarrage rapide (développeurs)

Prérequis :

- [Rust](https://rustup.rs) ≥ 1.90 ;
- [Node.js](https://nodejs.org) ≥ 20.19 ;
- les [dépendances système de Tauri](https://v2.tauri.app/start/prerequisites/). Sous Debian/Ubuntu :

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev pkg-config
```

Lancer l'application en mode développement :

```bash
git clone https://github.com/aajax00/EvidentyX.git
cd EvidentyX/apps/desktop
npm install
npm run tauri dev
```

Lancer les tests (l'interface doit avoir été construite une fois avec `npm run build`, car l'hôte Tauri l'embarque à la compilation) :

```bash
cargo test --workspace
```

## Documentation

- [Architecture](docs/architecture.md)
- [Système de design](docs/systeme-de-design.md)
- [Installation](docs/installation.md)
- [Publier une version](docs/publication.md)
- [Décisions techniques (ADR)](docs/decisions/)
- [Contribuer](CONTRIBUTING.md)
- [Politique de sécurité](SECURITY.md)
- [Journal des modifications](CHANGELOG.md)

## Contribuer et signaler

- Un bug ? [Ouvrir un rapport](https://github.com/aajax00/EvidentyX/issues/new?template=bug.yml).
- Une idée ? [Proposer une fonctionnalité](https://github.com/aajax00/EvidentyX/issues/new?template=fonctionnalite.yml).
- Une faille de sécurité ? Voir la [politique de sécurité](SECURITY.md), jamais d'issue publique.
- Contribuer au code : [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Distribué sous licence [Apache 2.0](LICENSE).
