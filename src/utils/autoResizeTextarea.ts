/**
 * Ajuste la hauteur d'un textarea à son contenu SANS faire sauter la page.
 *
 * Remettre `height: auto` réduit un instant la zone de texte : le conteneur qui
 * défile (fenêtre de devis/facture, page) perdait alors sa position et le texte
 * « remontait » ou « redescendait » à chaque caractère, surtout sur téléphone.
 * On mémorise donc la position de défilement avant, et on la remet après.
 */

export function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 1) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function autoResizeTextarea(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  const scroller = findScrollParent(el);
  const scrollerTop = scroller?.scrollTop ?? 0;
  const winX = window.scrollX;
  const winY = window.scrollY;

  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;

  if (scroller && scroller.scrollTop !== scrollerTop) scroller.scrollTop = scrollerTop;
  if (window.scrollY !== winY) window.scrollTo(winX, winY);
}
