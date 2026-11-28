import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles/tokens.css";
import "./styles/base.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Élément racine #root introuvable");
}

// Application de bureau, pas page web : ni zoom de la page ni menu contextuel du
// moteur web (« Inspecter »), sauf en développement où ils servent au débogage.
// Le menu reste disponible dans les champs de saisie (copier, coller).
if (!import.meta.env.DEV) {
  window.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement | null;
    if (!t?.closest("input, textarea, [contenteditable='true']")) e.preventDefault();
  });
  window.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) e.preventDefault();
    },
    { passive: false },
  );
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && ["+", "-", "=", "0"].includes(e.key)) e.preventDefault();
  });
}

// Catalogue du système de design : disponible uniquement en développement,
// via l'adresse http://localhost:1420/#catalogue. Exclu de la version publiée.
const DesignCatalog = import.meta.env.DEV
  ? lazy(() => import("./dev/DesignCatalog").then((m) => ({ default: m.DesignCatalog })))
  : null;

const showCatalog = DesignCatalog !== null && window.location.hash === "#catalogue";

createRoot(root).render(
  <StrictMode>
    {showCatalog && DesignCatalog ? (
      <Suspense fallback={null}>
        <DesignCatalog />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
