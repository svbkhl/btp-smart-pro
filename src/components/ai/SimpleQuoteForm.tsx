import { quoteDocumentDate } from "@/utils/quoteDocumentDate";
import { useState, useRef, useEffect } from "react";
import { GlassCard } from "@/components/ui/GlassCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { calculateFromTTC } from "@/utils/priceCalculations";
import { useCompanySettings, useUpdateCompanySettings } from "@/hooks/useCompanySettings";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import { useClients, getClientFullName } from "@/hooks/useClients";
import { useUserSettings } from "@/hooks/useUserSettings";
import { generateSimpleQuote, STANDARD_PHRASE } from "@/services/simpleQuoteService";
import { QuoteDisplay } from "./QuoteDisplay";
import { downloadQuotePDF } from "@/services/pdfService";
import { Loader2, Sparkles, Download, CheckCircle2, Euro, Ruler, User, FileText, Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { SendToClientModal } from "@/components/billing/SendToClientModal";

interface SimpleQuoteFormProps {
  onSuccess?: () => void;
  onPreviewStateChange?: (isOpen: boolean) => void;
  initialData?: any; // Devis existant pour pré-remplissage (édition)
}

export const SimpleQuoteForm = ({ onSuccess, onPreviewStateChange, initialData }: SimpleQuoteFormProps = {}) => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { data: clients = [], isLoading: clientsLoading } = useClients();
  const { data: companyInfo } = useUserSettings();
  const { data: companySettings } = useCompanySettings();
  const updateCompanySettings = useUpdateCompanySettings();

  const [prestation, setPrestation] = useState(initialData?.details?.prestation || initialData?.work_type || "");
  const [surface, setSurface] = useState(initialData?.surface ? String(initialData.surface) : "");
  const [prix, setPrix] = useState(initialData?.subtotal_ht ? String(initialData.subtotal_ht) : initialData?.estimated_cost ? String(initialData.estimated_cost) : "");
  const [clientId, setClientId] = useState<string>(initialData?.client_id || "");
  const [tvaRate, setTvaRate] = useState<number>(
    companySettings?.default_tva_rate || companySettings?.default_quote_tva_rate || 0.20
  );
  const [tva293b, setTva293b] = useState<boolean>(
    companySettings?.default_tva_293b || false
  );
  const [tvaRateInput, setTvaRateInput] = useState<string>(
    ((companySettings?.default_tva_rate || companySettings?.default_quote_tva_rate || 0.20) * 100).toFixed(2)
  );
  const [customPhrase, setCustomPhrase] = useState<string>(STANDARD_PHRASE);
  const [loading, setLoading] = useState(false);
  // État explicite pour contrôler l'affichage de l'aperçu
  // Ne se réinitialise QUE via action utilisateur (bouton "Fermer" ou "Créer un nouveau devis")
  // Utiliser useRef pour persister même après re-render causé par invalidations de queries
  const quoteRef = useRef<any>(null);
  const isPreviewOpenRef = useRef<boolean>(false);
  const [quote, setQuote] = useState<any>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isSendToClientOpen, setIsSendToClientOpen] = useState(false);
  
  // Synchroniser les refs avec les états pour persister lors des re-renders
  useEffect(() => {
    quoteRef.current = quote;
  }, [quote]);
  
  useEffect(() => {
    isPreviewOpenRef.current = isPreviewOpen;
    // Notifier le parent de l'état de l'aperçu
    if (onPreviewStateChange) {
      onPreviewStateChange(isPreviewOpen);
    }
  }, [isPreviewOpen, onPreviewStateChange]);
  
  // Charger les préférences au montage
  useEffect(() => {
    if (companySettings) {
      const defaultRate = companySettings.default_tva_rate || companySettings.default_quote_tva_rate || 0.20;
      setTvaRate(defaultRate);
      setTvaRateInput((defaultRate * 100).toFixed(2));
      setTva293b(companySettings.default_tva_293b || false);
    } else {
      setTvaRateInput("20.00");
    }
  }, [companySettings]);

  // Gérer changement TVA/293B
  const handleTvaRateChange = (rate: number) => {
    setTvaRate(rate);
    setTvaRateInput((rate * 100).toFixed(2));
    updateCompanySettings.mutateAsync({
      default_tva_rate: rate,
    }).catch(err => console.error("Error updating company settings:", err));
  };

  const handleTvaRateInputChange = (value: string) => {
    // Permettre la saisie libre sans reformater immédiatement
    setTvaRateInput(value);
    // Mettre à jour le taux seulement si c'est un nombre valide et complet
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue >= 0 && numValue <= 100 && value.trim() !== "") {
      setTvaRate(numValue / 100);
      // Ne pas reformater l'input ici pour permettre la saisie libre
    }
  };

  const handleTvaRateBlur = () => {
    const numValue = parseFloat(tvaRateInput);
    if (isNaN(numValue) || numValue < 0) {
      // Valeur invalide, restaurer la dernière valeur valide
      setTvaRateInput((tvaRate * 100).toFixed(2));
    } else if (numValue > 100) {
      // Limiter à 100%
      const finalRate = 1;
      setTvaRateInput("100.00");
      setTvaRate(finalRate);
      // Sauvegarder préférence
      updateCompanySettings.mutateAsync({
        default_tva_rate: finalRate,
      }).catch(err => console.error("Error updating company settings:", err));
    } else {
      // Valeur valide, formater et sauvegarder
      const finalRate = numValue / 100;
      setTvaRateInput(numValue.toFixed(2));
      setTvaRate(finalRate);
      // Sauvegarder préférence
      updateCompanySettings.mutateAsync({
        default_tva_rate: finalRate,
      }).catch(err => console.error("Error updating company settings:", err));
    }
  };

  const handleTva293bChange = (value: boolean) => {
    const newTva293b = value;
    const newTvaRate = newTva293b ? 0 : tvaRate;
    
    setTva293b(newTva293b);
    if (newTva293b) {
      setTvaRate(0);
    }
    
    updateCompanySettings.mutateAsync({
      default_tva_293b: newTva293b,
      default_tva_rate: newTvaRate,
    }).catch(err => console.error("Error updating company settings:", err));
  };

  // Debug: logger les changements d'état pour diagnostiquer (désactivé pour éviter les logs en boucle)
  // console.log('[SimpleQuoteForm] Render - quote:', !!quote, 'isPreviewOpen:', isPreviewOpen, 'quoteRef:', !!quoteRef.current, 'isPreviewOpenRef:', isPreviewOpenRef.current);

  const selectedClient = clients.find((c) => c.id === clientId);
  const effectiveTvaRate = tva293b ? 0 : tvaRate;

  const handleGenerate = async () => {
    // Validation
    if (!prestation.trim()) {
      toast({
        title: "Erreur",
        description: "Veuillez saisir le nom de la prestation",
        variant: "destructive",
      });
      return;
    }

    if (!surface || parseFloat(surface) <= 0) {
      toast({
        title: "Erreur",
        description: "Veuillez saisir une surface valide",
        variant: "destructive",
      });
      return;
    }

    if (!prix || parseFloat(prix) <= 0) {
      toast({
        title: "Erreur",
        description: "Veuillez saisir un prix valide",
        variant: "destructive",
      });
      return;
    }

    if (!clientId) {
      toast({
        title: "Erreur",
        description: "Veuillez sélectionner un client",
        variant: "destructive",
      });
      return;
    }

    if (!selectedClient) {
      toast({
        title: "Erreur",
        description: "Client introuvable",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    try {
      // Nettoyer et valider les nombres
      const surfaceNum = parseFloat(surface.replace(',', '.'));
      const prixTTC = parseFloat(prix.replace(',', '.'));

      if (isNaN(surfaceNum) || isNaN(prixTTC)) {
        throw new Error("Les valeurs numériques ne sont pas valides");
      }

      console.log('Surface saisie:', surfaceNum);
      console.log('Prix saisi (TTC):', prixTTC);
      
      // Générer le devis simple
      // Le prix est envoyé tel quel (TTC), le service le traitera comme TTC
      const result = await generateSimpleQuote(
        {
          prestation: prestation.trim(),
          surface: surfaceNum,
          prix: prixTTC, // Envoyer le TTC directement
          clientId: clientId,
          tvaRate: effectiveTvaRate,
          tva293b: tva293b,
          customPhrase: customPhrase.trim() || STANDARD_PHRASE,
        },
        companyInfo,
        {
          name: selectedClient.name,
          email: selectedClient.email,
          phone: selectedClient.phone,
          location: selectedClient.location,
        }
      );

      // Décorréler la génération de l'affichage : générer ≠ fermer l'aperçu
      console.log('[SimpleQuoteForm] Setting quote and opening preview');
      // Mettre à jour les refs ET les états pour persister lors des re-renders
      quoteRef.current = result;
      isPreviewOpenRef.current = true;
      setQuote(result);
      setIsPreviewOpen(true); // Ouvrir explicitement l'aperçu
      console.log('[SimpleQuoteForm] Quote set, isPreviewOpen set to true');

      toast({
        title: "✅ Devis généré !",
        description: "Le devis a été créé avec succès. L'aperçu reste affiché jusqu'à ce que vous le fermiez.",
      });

      // Ne pas appeler onSuccess automatiquement
      // L'aperçu reste affiché jusqu'à ce que l'utilisateur ferme manuellement
      // Le callback onSuccess peut être appelé manuellement si nécessaire (ex: bouton "Fermer")
    } catch (error: any) {
      console.error("Error generating quote:", error);
      toast({
        title: "Erreur",
        description: error.message || "Impossible de générer le devis",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPDF = async () => {
    const currentQuote = quote || quoteRef.current;
    if (!currentQuote || !companyInfo) return;

    try {
      const currentQuote = quote || quoteRef.current;
      await downloadQuotePDF({
        result: currentQuote.details,
        companyInfo: companyInfo,
        clientInfo: {
          name: currentQuote.client_name,
          email: currentQuote.client_email,
          phone: currentQuote.client_phone,
          location: currentQuote.client_address,
        },
        clientId: currentQuote.client_id,
        surface: currentQuote.surface.toString(),
        workType: currentQuote.prestation,
        quoteDate: quoteDocumentDate(currentQuote),
        quoteNumber: currentQuote.quote_number,
        // Ajouter automatiquement la signature depuis les paramètres
        signatureData: companyInfo.signature_data,
        signedBy: companyInfo.signature_name || companyInfo.company_name || companyInfo.contact_name,
        signedAt: new Date().toISOString(),
      });

      toast({
        title: "PDF généré",
        description: "Le devis a été téléchargé en PDF.",
      });
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.message || "Impossible de générer le PDF",
        variant: "destructive",
      });
    }
  };

  const handleReset = () => {
    // Réinitialiser le formulaire ET fermer l'aperçu explicitement
    setPrestation("");
    setSurface("");
    setPrix("");
    setClientId("");
    // Réinitialiser les refs ET les états
    quoteRef.current = null;
    isPreviewOpenRef.current = false;
    setQuote(null);
    setIsPreviewOpen(false); // Fermer l'aperçu via action utilisateur
    console.log('[SimpleQuoteForm] Reset - cleared quote and preview');
  };

  const handleClosePreview = () => {
    // Fermer l'aperçu explicitement via action utilisateur
    isPreviewOpenRef.current = false;
    setIsPreviewOpen(false);
    // Ne pas réinitialiser quote pour permettre de le rouvrir si nécessaire
    // L'utilisateur peut toujours créer un nouveau devis avec handleReset
    console.log('[SimpleQuoteForm] Close preview - kept quote, closed preview');
  };

  const handleGoToFacturation = () => {
    navigate("/facturation");
  };

  // Afficher l'aperçu SEULEMENT si quote existe ET isPreviewOpen est true
  // Utiliser les refs comme fallback si les états sont réinitialisés par un re-render
  // Cela garantit que l'aperçu ne disparaît pas après re-render ou invalidation de queries
  const shouldShowPreview = (quote || quoteRef.current) && (isPreviewOpen || isPreviewOpenRef.current);
  // console.log('[SimpleQuoteForm] Render check - quote:', !!quote, 'isPreviewOpen:', isPreviewOpen, 'quoteRef:', !!quoteRef.current, 'isPreviewOpenRef:', isPreviewOpenRef.current, 'should show preview:', shouldShowPreview);
  
  // Si les états ont été réinitialisés mais que les refs ont encore les valeurs, restaurer les états
  // IMPORTANT : Ce useEffect doit s'exécuter APRÈS chaque render pour restaurer immédiatement
  useEffect(() => {
    // Restaurer quote si perdu
    if (!quote && quoteRef.current) {
      console.log('[SimpleQuoteForm] ⚠️ Quote perdu, restauration depuis ref');
      setQuote(quoteRef.current);
    }
    // Restaurer isPreviewOpen si perdu
    if (!isPreviewOpen && isPreviewOpenRef.current) {
      console.log('[SimpleQuoteForm] ⚠️ isPreviewOpen perdu, restauration depuis ref');
      setIsPreviewOpen(true);
    }
  }); // Pas de dépendances = s'exécute après chaque render
  
  if (shouldShowPreview) {
    // Utiliser quote ou quoteRef.current pour l'affichage
    const displayQuote = quote || quoteRef.current;
    return (
      <div className="space-y-6">
        {/* Message de succès + barre d'actions en haut */}
        <GlassCard className="p-6 border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-950/20">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2 className="w-6 h-6 text-green-600 dark:text-green-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="font-semibold text-green-900 dark:text-green-100">
                  Devis créé avec succès !
                </h3>
                <p className="text-sm text-green-700 dark:text-green-300">
                  Le devis {displayQuote.quote_number} a été enregistré.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={handleDownloadPDF} className="gap-1.5">
                <Download className="w-4 h-4" />
                PDF
              </Button>
              <Button size="sm" onClick={handleGoToFacturation} className="gap-1.5 rounded-xl">
                Facturation
              </Button>
              {displayQuote && !displayQuote.signed && displayQuote.status !== "signed" && (
                <Button variant="outline" size="sm" onClick={() => setIsSendToClientOpen(true)} className="gap-1.5">
                  <Send className="w-4 h-4" />
                  Envoyer
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleReset} className="gap-1.5">
                Nouveau devis
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  handleClosePreview();
                  onSuccess?.();
                }}
                className="gap-1.5"
              >
                Fermer
              </Button>
            </div>
          </div>
        </GlassCard>

        {/* Affichage du devis - zone large et lisible (sans boutons en double) */}
        <GlassCard className="p-4 sm:p-6 w-full min-w-0 overflow-x-auto">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl sm:text-2xl font-semibold flex items-center gap-2">
              <FileText className="w-5 h-5" />
              Devis {displayQuote.quote_number}
            </h2>
          </div>
          <div className="w-full min-w-0 [&_.quote-display]:text-base [&_.quote-display_.text-sm]:text-base [&_.quote-display_.text-xs]:text-sm [&_.quote-display]:max-w-5xl [&_.quote-display]:mx-auto">
          <QuoteDisplay
            result={displayQuote.details}
            companyInfo={companyInfo}
            clientInfo={{
              name: displayQuote.client_name,
              email: displayQuote.client_email,
              phone: displayQuote.client_phone,
              location: displayQuote.client_address,
            }}
            surface={displayQuote.surface.toString()}
            workType={displayQuote.prestation}
            quoteDate={quoteDocumentDate(displayQuote)}
            quoteNumber={displayQuote.quote_number}
            tvaRate={displayQuote.tva_rate ?? tvaRate}
            tva293b={displayQuote.tva_non_applicable_293b ?? tva293b}
          />
          </div>
        </GlassCard>

        {/* Modal Envoyer au client */}
        {displayQuote && (
          <SendToClientModal
            open={isSendToClientOpen}
            onOpenChange={setIsSendToClientOpen}
            documentType="quote"
            document={displayQuote}
            onSent={() => {
              setIsSendToClientOpen(false);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <GlassCard className="p-4 sm:p-6">
      <div className="space-y-6">
        {/* En-tête */}
        <div className="space-y-2">
          <h2 className="text-xl sm:text-2xl font-semibold flex items-center gap-2">
            <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-primary" />
            Génération de devis simple
          </h2>
          <p className="text-sm text-muted-foreground">
            Remplissez les informations ci-dessous pour générer un devis automatiquement
          </p>
        </div>

        {/* Formulaire */}
        <div className="space-y-4 sm:space-y-6">
          {/* Client - EN HAUT */}
          <div className="space-y-2">
            <Label htmlFor="client" className="flex items-center gap-2">
              <User className="w-4 h-4" />
              Client
            </Label>
            <Select
              value={clientId}
              onValueChange={setClientId}
              disabled={loading || clientsLoading}
            >
              <SelectTrigger
                id="client"
                className="bg-transparent backdrop-blur-xl border-white/20 dark:border-white/10"
              >
                <SelectValue placeholder="Sélectionner un client" />
              </SelectTrigger>
              <SelectContent>
                {clientsLoading ? (
                  <SelectItem value="loading" disabled>
                    Chargement...
                  </SelectItem>
                ) : clients.length === 0 ? (
                  <SelectItem value="empty" disabled>
                    Aucun client disponible
                  </SelectItem>
                ) : (
                  clients.map((client) => (
                    <SelectItem key={client.id} value={client.id}>
                      {getClientFullName(client)}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            {clients.length === 0 && !clientsLoading && (
              <p className="text-sm text-muted-foreground">
                Créez d'abord un client dans la section Clients
              </p>
            )}
          </div>

          {/* Nom de la prestation */}
          <div className="space-y-2">
            <Label htmlFor="prestation" className="flex items-center gap-2">
              <FileText className="w-4 h-4" />
              Nom de la prestation
            </Label>
            <Input
              id="prestation"
              value={prestation}
              onChange={(e) => setPrestation(e.target.value)}
              placeholder="Ex: Rénovation salle de bains"
              className="bg-transparent backdrop-blur-xl border-white/20 dark:border-white/10"
              disabled={loading}
            />
          </div>

          {/* Surface */}
          <div className="space-y-2">
            <Label htmlFor="surface" className="flex items-center gap-2">
              <Ruler className="w-4 h-4" />
              Surface (m²)
            </Label>
            <Input
              id="surface"
              type="number"
              min="0"
              step="0.01"
              value={surface}
              onChange={(e) => setSurface(e.target.value)}
              placeholder="Ex: 15"
              className="bg-transparent backdrop-blur-xl border-white/20 dark:border-white/10 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              disabled={loading}
            />
          </div>

          {/* Prix TTC */}
          <div className="space-y-2">
            <Label htmlFor="prix" className="flex items-center gap-2">
              <Euro className="w-4 h-4" />
              Montant TTC
            </Label>
            <Input
              id="prix"
              type="number"
              min="0"
              step="0.01"
              value={prix}
              onChange={(e) => setPrix(e.target.value)}
              placeholder="Ex: 2000"
              className="bg-transparent backdrop-blur-xl border-white/20 dark:border-white/10 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              disabled={loading}
            />
            <p className="text-xs text-muted-foreground">
              💡 Le montant que vous saisissez est le prix final TTC (TVA incluse)
            </p>
          </div>

          {/* TVA 293B */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="tva_293b_simple"
                checked={tva293b}
                onCheckedChange={(checked) => handleTva293bChange(checked === true)}
              />
              <Label htmlFor="tva_293b_simple" className="cursor-pointer">
                TVA non applicable - Article 293 B du CGI
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">
              Cocher si votre entreprise est exonérée de TVA selon l'article 293 B du Code Général des Impôts
            </p>
          </div>

          {/* Taux TVA (si pas 293B) - UNE SEULE CASE */}
          {!tva293b && (
            <div className="space-y-2">
              <Label htmlFor="tva_rate_simple">Taux de TVA (%)</Label>
              <Input
                id="tva_rate_simple"
                type="text"
                inputMode="decimal"
                value={tvaRateInput}
                onChange={(e) => handleTvaRateInputChange(e.target.value)}
                onBlur={handleTvaRateBlur}
                placeholder="20"
                className="w-32 bg-transparent backdrop-blur-xl border-white/20 dark:border-white/10"
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Le taux saisi sera sauvegardé comme préférence pour les prochains devis
              </p>
            </div>
          )}

          {/* Aperçu du total - MODE TTC FIRST */}
          {prix && surface && (() => {
            const prixNum = parseFloat(prix);
            if (isNaN(prixNum) || prixNum <= 0) return null;
            
            const tvaPercent = effectiveTvaRate * 100;
            const prices = calculateFromTTC(prixNum, tvaPercent);
            
            return (
              <GlassCard className="p-4 bg-primary/5 dark:bg-primary/10 border-primary/20">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold">Total à payer (TTC) :</span>
                  <span className="text-2xl font-bold text-primary">
                    {prices.total_ttc.toLocaleString("fr-FR", {
                      style: "currency",
                      currency: "EUR",
                    })}
                  </span>
                </div>
                <div className="mt-3 pt-3 border-t border-border/50 space-y-1">
                  {!tva293b && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">dont TVA ({tvaPercent.toFixed(2)}%) :</span>
                      <span className="font-medium">
                        {prices.vat_amount.toLocaleString("fr-FR", {
                          style: "currency",
                          currency: "EUR",
                        })}
                      </span>
                    </div>
                  )}
                  {tva293b && (
                    <div className="text-xs text-muted-foreground italic">
                      TVA non applicable - Article 293 B du CGI
                    </div>
                  )}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Total HT :</span>
                    <span className="font-medium">
                      {prices.total_ht.toLocaleString("fr-FR", {
                        style: "currency",
                        currency: "EUR",
                      })}
                    </span>
                  </div>
                </div>
              </GlassCard>
            );
          })()}

          {/* Bouton de génération */}
          <Button
            onClick={handleGenerate}
            disabled={loading || !prestation.trim() || !surface || !prix || !clientId}
            className="w-full gap-2 rounded-xl"
            size="lg"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Génération en cours...
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5" />
                Générer le devis
              </>
            )}
          </Button>

          {/* Phrase personnalisée */}
          <div className="space-y-2">
            <Label htmlFor="customPhrase" className="flex items-center gap-2">
              <FileText className="w-4 h-4" />
              Phrase à inclure dans le devis (modifiable)
            </Label>
            <Textarea
              id="customPhrase"
              value={customPhrase}
              onChange={(e) => setCustomPhrase(e.target.value)}
              placeholder={STANDARD_PHRASE}
            />
            <p className="text-xs text-muted-foreground">
              Cette phrase sera ajoutée à la description du devis. Vous pouvez la modifier (ex: "matériel déjà payé" pour la sous-traitance).
            </p>
          </div>
        </div>
      </div>
    </GlassCard>
  );
};

