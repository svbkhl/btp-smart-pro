/**
 * PDF « Rapport d'intervention ».
 *
 * Même présentation que les devis et factures : bannière de l'entreprise
 * (thème Eau'pération) ou en-tête sobre pour les autres entreprises, bloc client,
 * fiche de l'intervention, rubriques rédigées, photos, pièces jointes, signatures.
 */

import jsPDF from "jspdf";
import type { UserSettings } from "@/hooks/useUserSettings";
import type { InterventionReport } from "@/hooks/useInterventionReports";
import { stripBuildingUnit } from "@/utils/formatAddress";
import { getTheme } from "./themes";
import { eauperationTheme, EAUPERATION_HEADER } from "./themes/eauperation";
import { drawEauperationBanner, renderFooter } from "./renderEauperation";
import type { RGB } from "./themes/types";

const A4 = { w: 210, h: 297, mx: 15, my: 10 } as const;
const CONTENT_W = A4.w - 2 * A4.mx;
const RIGHT_X = A4.w - A4.mx;
const PAGE_BOTTOM = A4.h - A4.my - 22; // au-dessus du pied de page

/** Rubriques rédigées, dans l'ordre d'impression. */
export const REPORT_TEXT_SECTIONS: Array<{ key: keyof InterventionReport; title: string }> = [
  { key: "reason",          title: "MOTIF DE L'INTERVENTION" },
  { key: "findings",        title: "CONSTAT À L'ARRIVÉE" },
  { key: "work_done",       title: "TRAVAUX RÉALISÉS" },
  { key: "materials",       title: "MATÉRIEL ET FOURNITURES" },
  { key: "result",          title: "RÉSULTAT EN FIN D'INTERVENTION" },
  { key: "recommendations", title: "PRÉCONISATIONS / TRAVAUX À PRÉVOIR" },
  { key: "observations",    title: "OBSERVATIONS" },
];

function fdate(d: string | Date | null | undefined): string {
  if (!d) return "";
  // Une date seule (AAAA-MM-JJ) est lue à midi pour ne pas reculer d'un jour selon le fuseau
  const dt = typeof d === "string" ? new Date(d.length === 10 ? `${d}T12:00:00` : d) : d;
  if (isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(dt);
}

interface LoadedImage { data: string; w: number; h: number; }

/** Charge une photo et la convertit en JPEG (taille raisonnable pour le PDF). */
async function loadPhoto(url: string): Promise<LoadedImage | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("image illisible"));
        el.src = objectUrl;
      });
      const maxSide = 1400;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return { data: canvas.toDataURL("image/jpeg", 0.82), w, h };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

export interface RenderInterventionReportParams {
  report: InterventionReport;
  companyInfo?: UserSettings;
  /** Injection pour les tests : remplace le chargement réseau des photos. */
  photoLoader?: (url: string) => Promise<LoadedImage | null>;
}

export async function renderInterventionReport(
  doc: jsPDF,
  { report, companyInfo: ci, photoLoader = loadPhoto }: RenderInterventionReportParams
): Promise<void> {
  const isEauperation = getTheme(ci?.company_id).id === "eauperation";
  const C = eauperationTheme.colors; // palette sobre (bleu nuit) reprise pour tous
  const fx = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const tx = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const dx = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);

  let y: number = A4.my;
  const newPage = () => { doc.addPage(); y = A4.my; };
  const need = (h: number) => { if (y + h > PAGE_BOTTOM) newPage(); };

  // ── En-tête ────────────────────────────────────────────────────────────────
  if (isEauperation) {
    y = await drawEauperationBanner(doc, false, ["RAPPORT", "D'INTERVENTION"], A4.my);
  } else {
    fx(C.primary);
    doc.rect(A4.mx, y, CONTENT_W, 30, "F");
    tx(C.onPrimary);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(ci?.company_name || "Votre entreprise", A4.mx + 6, y + 13);
    doc.setFontSize(13);
    doc.text("RAPPORT D'INTERVENTION", RIGHT_X - 6, y + 13, { align: "right" });
    y += 36;
  }

  // ── Émetteur (gauche) · N° et date (droite) ───────────────────────────────
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  tx(C.ink);
  const emitter: string[] = [];
  const emitterAddress = stripBuildingUnit(ci?.address);
  if (emitterAddress) emitter.push(emitterAddress);
  if (ci?.postal_code || ci?.city) emitter.push(`${ci?.postal_code ?? ""} ${ci?.city ?? ""}`.trim());
  if (ci?.phone) {
    emitter.push(
      isEauperation
        ? `Tél. ${EAUPERATION_HEADER.phone1}  ·  ${EAUPERATION_HEADER.phone2}`
        : `Tél. ${ci.phone}`
    );
  }
  if (ci?.email) emitter.push(ci.email);
  let ey = y;
  emitter.forEach((l) => { doc.text(l, A4.mx, ey); ey += 4.5; });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(`N° ${report.report_number}`, RIGHT_X, y, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  tx(C.muted);
  doc.text(`Intervention du ${fdate(report.intervention_date)}`, RIGHT_X, y + 5.5, { align: "right" });
  y = Math.max(ey, y + 14) + 4;

  // ── Client + fiche de l'intervention (deux colonnes) ──────────────────────
  const gap = 6;
  const colW = (CONTENT_W - gap) / 2;
  const leftX = A4.mx;
  const rightColX = A4.mx + colW + gap;

  const clientLines: Array<{ text: string; bold?: boolean }> = [];
  clientLines.push({ text: report.client_name?.trim() || "Client non renseigné", bold: true });
  if (report.site_address?.trim()) {
    (doc.splitTextToSize(report.site_address.trim(), colW - 10) as string[]).forEach((t) => clientLines.push({ text: t }));
  }
  if (report.client_phone?.trim()) clientLines.push({ text: `Tél. ${report.client_phone.trim()}` });
  if (report.client_email?.trim()) clientLines.push({ text: report.client_email.trim() });

  const hours =
    report.start_time && report.end_time
      ? `${report.start_time} – ${report.end_time}`
      : report.start_time
        ? `Arrivée ${report.start_time}`
        : report.end_time
          ? `Départ ${report.end_time}`
          : "";
  const facts: Array<[string, string]> = [["Date", fdate(report.intervention_date)]];
  if (hours) facts.push(["Horaires", hours]);
  if (report.intervention_type?.trim()) facts.push(["Type", report.intervention_type.trim()]);
  if (report.technician?.trim()) facts.push(["Intervenant", report.technician.trim()]);

  const blockH = Math.max(26, 10 + clientLines.length * 4.8 + 3, 10 + facts.length * 5.2 + 3);
  need(blockH + 4);

  const drawCard = (x: number, label: string, accent: RGB) => {
    fx(C.soft);
    doc.roundedRect(x, y, colW, blockH, 2, 2, "F");
    fx(accent);
    doc.rect(x, y, 2.5, blockH, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    tx(C.muted);
    doc.text(label, x + 6, y + 6);
  };

  drawCard(leftX, "CLIENT / LIEU D'INTERVENTION", C.accent2);
  let cy = y + 12;
  clientLines.forEach((l) => {
    doc.setFont("helvetica", l.bold ? "bold" : "normal");
    doc.setFontSize(l.bold ? 10 : 8.5);
    tx(l.bold ? C.ink : C.muted);
    doc.text(l.text, leftX + 6, cy);
    cy += 4.8;
  });

  drawCard(rightColX, "INTERVENTION", C.accent);
  let fy = y + 12;
  facts.forEach(([label, value]) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    tx(C.muted);
    doc.text(`${label} :`, rightColX + 6, fy);
    doc.setFont("helvetica", "bold");
    tx(C.ink);
    doc.text(doc.splitTextToSize(value, colW - 34)[0] as string, rightColX + 28, fy);
    fy += 5.2;
  });

  y += blockH + 7;

  // ── Rubriques rédigées ────────────────────────────────────────────────────
  const sectionTitle = (title: string) => {
    need(7 + 12);
    fx(C.primary);
    doc.rect(A4.mx, y, CONTENT_W, 7, "F");
    fx(C.accent);
    doc.rect(A4.mx, y, 2.5, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    tx(C.onPrimary);
    doc.text(title, A4.mx + 6, y + 4.8);
    y += 7 + 5;
  };

  REPORT_TEXT_SECTIONS.forEach(({ key, title }) => {
    const text = String(report[key] ?? "").trim();
    if (!text) return;
    sectionTitle(title);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    tx(C.ink);
    (doc.splitTextToSize(text, CONTENT_W - 4) as string[]).forEach((line) => {
      if (y + 4.6 > PAGE_BOTTOM) {
        newPage();
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        tx(C.ink);
      }
      doc.text(line, A4.mx + 2, y);
      y += 4.6;
    });
    y += 5;
  });

  // ── Photos (2 par ligne) ──────────────────────────────────────────────────
  const photos = (report.photos || []).filter((p) => p?.url);
  if (photos.length > 0) {
    const loaded = await Promise.all(photos.map((p) => photoLoader(p.url)));
    const usable = photos
      .map((p, i) => ({ meta: p, img: loaded[i] }))
      .filter((p): p is { meta: (typeof photos)[number]; img: LoadedImage } => !!p.img);

    if (usable.length > 0) {
      sectionTitle(`PHOTOS (${usable.length})`);
      const cellW = (CONTENT_W - gap) / 2;
      const cellH = 62;
      for (let i = 0; i < usable.length; i += 2) {
        const row = usable.slice(i, i + 2);
        const captions = row.map((p) =>
          p.meta.caption?.trim() ? (doc.splitTextToSize(p.meta.caption.trim(), cellW - 2) as string[]).slice(0, 2) : []
        );
        const captionH = Math.max(...captions.map((c) => c.length), 0) * 4;
        need(cellH + captionH + 6);
        row.forEach((p, col) => {
          const x = A4.mx + col * (cellW + gap);
          fx(C.soft);
          doc.rect(x, y, cellW, cellH, "F");
          // Photo entière, centrée dans sa case, sans déformation
          const ratio = Math.min(cellW / p.img.w, cellH / p.img.h);
          const w = p.img.w * ratio;
          const h = p.img.h * ratio;
          doc.addImage(p.img.data, "JPEG", x + (cellW - w) / 2, y + (cellH - h) / 2, w, h);
          dx(C.line);
          doc.setLineWidth(0.2);
          doc.rect(x, y, cellW, cellH);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          tx(C.muted);
          (captions[col] || []).forEach((c, ci2) => doc.text(c, x + 1, y + cellH + 4 + ci2 * 4));
        });
        y += cellH + captionH + 6;
      }
      y += 2;
    }
  }

  // ── Pièces jointes (liens) ────────────────────────────────────────────────
  const attachments = (report.attachments || []).filter((a) => a?.url);
  if (attachments.length > 0) {
    sectionTitle("PIÈCES JOINTES");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    attachments.forEach((a) => {
      need(6);
      fx(C.accent);
      doc.circle(A4.mx + 3, y - 1.2, 0.8, "F");
      tx(C.accent2);
      doc.textWithLink(a.name || "Document", A4.mx + 6, y, { url: a.url });
      y += 5.5;
    });
    y += 4;
  }

  // ── Signatures ────────────────────────────────────────────────────────────
  const frameH = 26;
  need(frameH + 16);
  y += 2;
  const frameW = (CONTENT_W - 10) / 2;
  const rightFrameX = A4.mx + frameW + 10;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  tx(C.primary);
  doc.text("L'INTERVENANT", A4.mx, y);
  doc.text("LE CLIENT", rightFrameX, y);
  y += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  tx(C.muted);
  doc.text(report.technician?.trim() || "Nom et signature", A4.mx, y);
  doc.text("Date, nom et signature — intervention constatée", rightFrameX, y);
  y += 3;
  dx(C.line);
  doc.setLineWidth(0.3);
  doc.rect(A4.mx, y, frameW, frameH);
  doc.rect(rightFrameX, y, frameW, frameH);
  y += frameH + 4;

  // ── Pied de page + numéro de page, sur chaque page ────────────────────────
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    if (isEauperation) {
      renderFooter(doc, ci, false);
    } else {
      const parts: string[] = [];
      if (ci?.company_name) parts.push(ci.company_name);
      if (ci?.siret) parts.push(`SIRET ${ci.siret}`);
      if (ci?.email) parts.push(ci.email);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      tx(C.muted);
      doc.text(parts.join("  ·  "), A4.w / 2, A4.h - 8, { align: "center" });
    }
    if (pageCount > 1) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      tx(C.muted);
      doc.text(`${report.report_number} — page ${p}/${pageCount}`, RIGHT_X, A4.h - 19.5, { align: "right" });
    }
  }
}

/** Génère et télécharge le PDF d'un rapport. */
export async function downloadInterventionReportPDF(
  report: InterventionReport,
  companyInfo?: UserSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  await renderInterventionReport(doc, { report, companyInfo });
  doc.save(`Rapport-intervention-${report.report_number}.pdf`);
}
