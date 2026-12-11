/**
 * Clavier du téléphone : garder visible le champ dans lequel on écrit.
 *
 * Sur iPhone, le clavier se pose PAR-DESSUS la page : une fenêtre (devis, facture)
 * centrée à l'écran garde sa taille et sa moitié basse passe sous le clavier.
 * Ici on suit la zone réellement visible (visualViewport) pour :
 *  1. exposer sa hauteur/position en variables CSS (`--vvh`, `--vv-top`) et poser
 *     la classe `kb-open` sur <html> — index.css s'en sert pour ramener les
 *     fenêtres dans la zone visible ;
 *  2. faire défiler jusqu'au champ actif, et suivre le curseur quand un long
 *     texte s'allonge.
 */
import { findScrollParent } from "./autoResizeTextarea";

const KEYBOARD_MIN_HEIGHT = 120; // px : en dessous, ce n'est pas un clavier

function isTextField(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return !["checkbox", "radio", "button", "submit", "file", "range", "color"].includes(el.type);
  }
  return false;
}

export function initMobileKeyboard(): void {
  if (typeof window === "undefined") return;
  const vv = window.visualViewport;
  if (!vv) return;
  if (!window.matchMedia?.("(pointer: coarse)").matches) return;

  const root = document.documentElement;
  let keyboardOpen = false;
  let frame = 0;

  const ensureFieldVisible = () => {
    const el = document.activeElement;
    if (!isTextField(el)) return;

    const rect = el.getBoundingClientRect();
    const visibleTop = vv.offsetTop + 8;
    const visibleBottom = vv.offsetTop + vv.height - 16;
    const visibleHeight = visibleBottom - visibleTop;

    let delta = 0;
    if (rect.height <= visibleHeight) {
      // Le champ tient à l'écran : le montrer en entier
      if (rect.bottom > visibleBottom) delta = rect.bottom - visibleBottom;
      else if (rect.top < visibleTop) delta = rect.top - visibleTop;
    } else {
      // Long texte : suivre l'endroit où l'on écrit (fin du texte = bas du champ)
      const atEnd = (el.selectionEnd ?? 0) >= el.value.length - 1;
      if (atEnd && rect.bottom > visibleBottom) delta = rect.bottom - visibleBottom;
      else if (!atEnd && rect.top > visibleBottom - 60) delta = rect.top - visibleTop;
    }
    if (Math.abs(delta) < 2) return;

    const scroller = findScrollParent(el);
    if (scroller) scroller.scrollTop += delta;
    else window.scrollBy(0, delta);
  };

  const schedule = (delay = 0) => {
    window.setTimeout(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(ensureFieldVisible);
    }, delay);
  };

  const onViewportChange = () => {
    const hidden = window.innerHeight - vv.height;
    const open = hidden > KEYBOARD_MIN_HEIGHT;
    root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    root.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
    if (open !== keyboardOpen) {
      keyboardOpen = open;
      root.classList.toggle("kb-open", open);
    }
    if (open) schedule(60);
  };

  vv.addEventListener("resize", onViewportChange);
  vv.addEventListener("scroll", onViewportChange);
  document.addEventListener("focusin", () => schedule(350)); // laisser le clavier monter
  document.addEventListener("input", () => { if (keyboardOpen) schedule(0); }, true);
  onViewportChange();
}
