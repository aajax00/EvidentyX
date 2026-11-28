import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Database,
  ExternalLink,
  Info,
  Keyboard,
  LayoutList,
  MonitorCog,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import {
  getStorageInfo,
  type InvestigationSort,
  type StatusFilter,
  type StorageInfo,
} from "../api";
import {
  Button,
  Panel,
  SegmentedControl,
  Select,
  Switch,
  useToast,
} from "../components/ui";
import { useEngine } from "../engine";
import appIcon from "../assets/app-icon.png";
import { useRouter } from "../shell/router";
import { useReducedMotion } from "../motion/useReducedMotion";
import { useSettings } from "../settings/SettingsProvider";
import { Kbd } from "../shell/Kbd";
import type { Settings } from "../api";

const SORT_OPTIONS: ReadonlyArray<{ value: InvestigationSort; label: string }> =
  [
    { value: "updated_desc", label: "Dernière modification" },
    { value: "created_desc", label: "Date de création" },
    { value: "name_asc", label: "Nom (A → Z)" },
  ];

const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ["mod+k", "Ouvrir la palette de commandes"],
  ["mod+n", "Nouvelle enquête"],
  ["mod+b", "Replier ou déplier la barre latérale"],
  ["/", "Rechercher dans la liste des enquêtes"],
  ["Échap", "Fermer une boîte de dialogue ou la palette"],
];

type Tab = "animations" | "interface" | "list" | "data" | "shortcuts" | "about";

const TABS: ReadonlyArray<{ id: Tab; label: string; icon: LucideIcon }> = [
  { id: "animations", label: "Animations", icon: Sparkles },
  { id: "interface", label: "Interface", icon: MonitorCog },
  { id: "list", label: "Liste des enquêtes", icon: LayoutList },
  { id: "data", label: "Données", icon: Database },
  { id: "shortcuts", label: "Raccourcis", icon: Keyboard },
  { id: "about", label: "À propos", icon: Info },
];

const REPO = "https://github.com/aajax00/EvidentyX";

const PRINCIPLES: ReadonlyArray<[string, string]> = [
  [
    "Déterministe",
    "Aucune IA générative : mêmes données et mêmes règles, même résultat.",
  ],
  ["Explicable", "Chaque détection renvoie aux événements qui la justifient."],
  [
    "Respectueuse des preuves",
    "Fichiers jamais modifiés ; intégrité garantie par SHA-256.",
  ],
  ["Locale", "Aucune télémétrie, aucun compte, aucun envoi de données."],
];

export function SettingsPage({ section }: { section?: string | undefined }) {
  const [tab, setTab] = useState<Tab>(
    TABS.some((t) => t.id === section) ? (section as Tab) : "animations",
  );
  const engine = useEngine();
  const { navigate } = useRouter();
  const version = engine.kind === "ready" ? engine.info.appVersion : "—";
  const { settings, update } = useSettings();
  const { notify } = useToast();
  const reducedMotion = useReducedMotion();
  const [storage, setStorage] = useState<StorageInfo | null>(null);

  useEffect(() => {
    getStorageInfo()
      .then(setStorage)
      .catch(() => setStorage(null));
  }, []);

  const change = (changes: Partial<Settings>) => {
    update(changes).catch((e: { message?: string }) =>
      notify(
        `Réglage non enregistré : ${e.message ?? "erreur inconnue"}`,
        "danger",
      ),
    );
  };

  return (
    <div className="page">
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Sections des paramètres">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`settings-nav__item${tab === t.id ? " settings-nav__item--active" : ""}`}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={15} aria-hidden="true" /> {t.label}
            </button>
          ))}
        </nav>
        <div className="settings-content">
          {tab === "animations" && (
            <Panel title="Animations">
              {reducedMotion && (
                <p className="settings-note">
                  Votre système demande de réduire les animations : elles
                  restent désactivées, quels que soient ces réglages.
                </p>
              )}
              <Switch
                label="Écran d'ouverture"
                description="Le logo se dessine au lancement de l'application (environ 2 secondes, passable d'un clic)."
                checked={settings.splashScreen}
                disabled={reducedMotion}
                onChange={(v) => change({ splashScreen: v })}
              />
              <Switch
                label="Animation d'arrière-plan"
                description="Un réseau de points relié lentement, discret, derrière l'interface."
                checked={settings.backgroundAnimation}
                disabled={reducedMotion}
                onChange={(v) => change({ backgroundAnimation: v })}
              />
            </Panel>
          )}

          {tab === "interface" && (
            <Panel title="Interface">
              <Switch
                label="Barre latérale repliée au démarrage"
                description="Elle reste repliable à tout moment avec Ctrl+B."
                checked={settings.sidebarCollapsed}
                onChange={(v) => change({ sidebarCollapsed: v })}
              />
              <Switch
                label="Heures des événements en UTC"
                description="Sinon, heure locale de cet ordinateur. Modifiable aussi depuis la chronologie."
                checked={settings.displayUtc}
                onChange={(v) => change({ displayUtc: v })}
              />
            </Panel>
          )}

          {tab === "list" && (
            <Panel title="Liste des enquêtes">
              <div className="settings-row">
                <div className="settings-row__text">
                  <span className="settings-row__label">
                    Affichage par défaut
                  </span>
                  <span className="settings-row__description">
                    Statut sélectionné à l'ouverture de la liste.
                  </span>
                </div>
                <SegmentedControl<StatusFilter>
                  label="Statut par défaut"
                  value={settings.defaultStatusFilter}
                  onChange={(v) => change({ defaultStatusFilter: v })}
                  options={[
                    { value: "active", label: "Actives" },
                    { value: "archived", label: "Archivées" },
                    { value: "all", label: "Toutes" },
                  ]}
                />
              </div>
              <div className="settings-row">
                <div className="settings-row__text">
                  <span className="settings-row__label">Tri par défaut</span>
                  <span className="settings-row__description">
                    Ordre appliqué à l'ouverture de la liste.
                  </span>
                </div>
                <Select
                  label="Tri"
                  value={settings.defaultSort}
                  options={SORT_OPTIONS}
                  onChange={(v) => change({ defaultSort: v })}
                />
              </div>
            </Panel>
          )}

          {tab === "data" && (
            <Panel title="Données">
              <dl className="page-facts">
                <dt>Base de données</dt>
                <dd className="mono selectable">{storage?.path ?? "—"}</dd>
                <dt>Version du schéma</dt>
                <dd className="mono">{storage?.schemaVersion ?? "—"}</dd>
                <dt>Confidentialité</dt>
                <dd>
                  Les données restent sur ce poste : aucun compte, aucune
                  télémétrie, aucun envoi.
                </dd>
              </dl>
              {storage?.error && (
                <p className="page-error settings-error">{storage.error}</p>
              )}
            </Panel>
          )}

          {tab === "shortcuts" && (
            <Panel title="Raccourcis clavier">
              <dl className="shortcut-list">
                {SHORTCUTS.map(([keys, action]) => (
                  <div key={keys}>
                    <dt>
                      <Kbd shortcut={keys} />
                    </dt>
                    <dd>{action}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          )}
          {tab === "about" && (
            <Panel title="À propos">
              <div className="about">
                <div className="about__head">
                  <img
                    src={appIcon}
                    alt=""
                    className="about__icon"
                    draggable={false}
                  />
                  <div>
                    <p className="about__name">
                      EVIDENTY<span className="about__x">X</span>
                    </p>
                    <p className="mono about__meta">Version {version}</p>
                    <p className="about__meta">
                      par <span className="about__author">aajax00</span> ·
                      licence Apache 2.0
                    </p>
                  </div>
                </div>
                <p>
                  Plateforme d'investigation numérique et de reconstruction
                  d'incidents, entièrement hors ligne.
                </p>
                <AboutAction
                  icon={BookOpen}
                  label="Ouvrir le guide"
                  onClick={() => navigate({ page: "guide" })}
                >
                  Ce que fait chaque écran et comment lire les résultats.
                </AboutAction>
                <AboutAction
                  icon={ExternalLink}
                  label="Code source et versions"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(REPO)
                      .then(() => notify(`Adresse copiée : ${REPO}`))
                      .catch(() => notify(REPO))
                  }
                >
                  Dépôt public : code, notes de version et téléchargements.
                  L'adresse est copiée (aucune connexion depuis l'application).
                </AboutAction>
                <dl className="about__principles">
                  {PRINCIPLES.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mono about__footer">
                  EVIDENTYX v{version} — aucune télémétrie, aucun serveur
                  central.
                </p>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function AboutAction({
  icon: Icon,
  label,
  onClick,
  children,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <div className="about__action">
      <Button icon={Icon} onClick={onClick}>
        {label}
      </Button>
      <p className="about__hint">{children}</p>
    </div>
  );
}
