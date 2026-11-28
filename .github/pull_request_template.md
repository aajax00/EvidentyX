## Objet

<!-- Que change cette pull request, et pourquoi ? Une phrase suffit. -->

Étape de la [feuille de route](../blob/main/docs/feuille-de-route.md) : <!-- ex. 4.2, ou « hors feuille de route » -->
Issue liée : <!-- ex. Closes #12 -->

## Type

- [ ] `feat` — nouvelle fonctionnalité
- [ ] `fix` — correction
- [ ] `docs` / `test` / `refactor` / `chore` / `ci` / `build`

## Changements

<!-- Liste courte des changements visibles et techniques. -->

## Comment tester

<!-- Étapes pour vérifier à la main (mode démo `npm run dev` ou application `npm run tauri dev`). -->

## Captures d'écran

<!-- Pour tout changement d'interface : avant / après. -->

## Vérifications

- [ ] `cargo fmt --all`
- [ ] `cargo clippy --workspace --all-targets -- -D warnings`
- [ ] `cargo test --workspace`
- [ ] `npm test` et `npm run build` (dans `apps/desktop`)
- [ ] `CHANGELOG.md` mis à jour (section « Non publié »)
- [ ] Documentation à jour (guide intégré, `docs/`, ADR si décision technique)
- [ ] Nouvelle dépendance justifiée (utilité, maintenance, licence)
- [ ] Aucune fonctionnalité non implémentée présentée comme disponible
- [ ] Aucune donnée réelle ni secret dans le code, les tests ou les captures
