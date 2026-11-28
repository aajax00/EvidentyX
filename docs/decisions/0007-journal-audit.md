# ADR 0007 — Journal d'audit chaîné

- Statut : accepté
- Date : 2026-11-28

## Contexte

Une enquête doit pouvoir montrer qui a fait quoi et quand sur ses preuves (chaîne de possession), et qu'aucune trace n'a été modifiée après coup.

## Décision

- **Table `audit_log`** (migration 0007) : une entrée par action, rattachée à une enquête : création, changement de statut, ajout, analyse, vérification d'intégrité, retrait de preuve, export.
- **Chaînage** : chaque entrée stocke l'empreinte SHA-256 de l'entrée précédente de la même enquête (64 zéros pour la première) et sa propre empreinte, calculée sur `prev_hash \n id \n investigation_id \n at \n action \n detail`.
- **Atomicité** : l'entrée est écrite dans la même transaction que l'action qu'elle trace (sauf l'analyse et l'export, décidés hors du stockage, journalisés juste après).
- **Immuabilité** : un déclencheur refuse toute modification ; les entrées ne disparaissent qu'avec l'enquête (suppression en cascade).
- **Vérification** : la chaîne est recalculée à chaque affichage ; la première entrée incohérente (modifiée, retirée ou insérée hors de l'API) est signalée.
- **Horodatage** : jamais antérieur à l'entrée précédente, même si l'horloge système recule.

## Conséquences

- Les enquêtes créées avant la migration 0007 n'ont pas d'historique antérieur : leur chaîne commence à la première action suivante.
- Le chaînage détecte la falsification, il ne l'empêche pas : quelqu'un qui réécrit toute la base peut recalculer la chaîne. Une ancre externe (empreinte de la dernière entrée imprimée dans le rapport PDF, étape 4.5) permettra de le constater.
- Le renommage et la modification de la description ne sont pas journalisés (métadonnées, pas d'action sur les preuves).
