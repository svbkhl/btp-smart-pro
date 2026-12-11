/**
 * Date affichée sur un devis (écran + PDF).
 *
 * À la création, c'est la date de création. Dès que le devis est modifié puis
 * réenregistré, c'est la date de cette modification (stockée dans
 * `details.document_date`) : un devis corrigé pour le client porte la date du jour.
 */
export function quoteDocumentDate(
  quote: { created_at?: string | null; details?: unknown } | null | undefined
): Date {
  const raw = (quote?.details as { document_date?: unknown } | null | undefined)?.document_date;
  if (typeof raw === "string" && raw) {
    const d = new Date(raw);
    if (!isNaN(d.getTime())) return d;
  }
  if (quote?.created_at) {
    const d = new Date(quote.created_at);
    if (!isNaN(d.getTime())) return d;
  }
  return new Date();
}
