/**
 * Rapports d'intervention
 *
 * Liste des rapports + formulaire (création / modification) sur la même page.
 * Le formulaire est une page pleine, pas une fenêtre : plus simple à remplir
 * au téléphone, sur le chantier.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { PageLayout } from "@/components/layout/PageLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/use-toast";
import {
  ArrowLeft,
  Camera,
  ClipboardList,
  Download,
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useClients, getClientFullName } from "@/hooks/useClients";
import { useUserSettings } from "@/hooks/useUserSettings";
import {
  useDeleteInterventionReport,
  useInterventionReports,
  useSaveInterventionReport,
  uploadReportAttachment,
  uploadReportPhoto,
  removeReportFile,
  type InterventionReport,
  type InterventionReportInput,
} from "@/hooks/useInterventionReports";
import { downloadInterventionReportPDF } from "@/services/pdf/renderInterventionReport";
import { autoResizeTextarea } from "@/utils/autoResizeTextarea";

const INTERVENTION_TYPES = [
  "Dépannage",
  "Recherche de fuite",
  "Entretien",
  "Installation",
  "Remplacement",
  "Débouchage",
  "Mise en service",
  "SAV / Garantie",
  "Visite technique",
];

const FIELD_CLASS = "bg-transparent backdrop-blur-xl border-white/20 dark:border-white/10 text-base";

/** Rubriques rédigées : libellé, aide à la saisie. */
const TEXT_FIELDS: Array<{ key: TextKey; label: string; placeholder: string }> = [
  { key: "reason", label: "Motif de l'intervention", placeholder: "Pourquoi le client a appelé (ex : fuite sous l'évier signalée la veille)" },
  { key: "findings", label: "Constat à l'arrivée", placeholder: "Ce que vous avez trouvé sur place" },
  { key: "work_done", label: "Travaux réalisés", placeholder: "Ce que vous avez fait, étape par étape" },
  { key: "materials", label: "Matériel et fournitures", placeholder: "Pièces posées ou remplacées, références si utile" },
  { key: "result", label: "Résultat en fin d'intervention", placeholder: "État de l'installation à votre départ (ex : remise en eau, aucun suintement)" },
  { key: "recommendations", label: "Préconisations / travaux à prévoir", placeholder: "Ce que vous conseillez au client pour la suite" },
  { key: "observations", label: "Observations", placeholder: "Toute autre remarque utile" },
];

type TextKey =
  | "reason"
  | "findings"
  | "work_done"
  | "materials"
  | "result"
  | "recommendations"
  | "observations";

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function emptyInput(technician: string): InterventionReportInput {
  return {
    client_id: null,
    client_name: "",
    client_phone: "",
    client_email: "",
    site_address: "",
    intervention_date: todayISO(),
    start_time: "",
    end_time: "",
    technician,
    intervention_type: "",
    reason: "",
    findings: "",
    work_done: "",
    materials: "",
    result: "",
    recommendations: "",
    observations: "",
    photos: [],
    attachments: [],
  };
}

function toInput(r: InterventionReport): InterventionReportInput {
  return {
    client_id: r.client_id ?? null,
    client_name: r.client_name ?? "",
    client_phone: r.client_phone ?? "",
    client_email: r.client_email ?? "",
    site_address: r.site_address ?? "",
    intervention_date: r.intervention_date,
    start_time: r.start_time ?? "",
    end_time: r.end_time ?? "",
    technician: r.technician ?? "",
    intervention_type: r.intervention_type ?? "",
    reason: r.reason ?? "",
    findings: r.findings ?? "",
    work_done: r.work_done ?? "",
    materials: r.materials ?? "",
    result: r.result ?? "",
    recommendations: r.recommendations ?? "",
    observations: r.observations ?? "",
    photos: r.photos ?? [],
    attachments: r.attachments ?? [],
  };
}

function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

/** Zone de texte qui grandit avec le contenu. */
function GrowingTextarea({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    autoResizeTextarea(ref.current);
  }, [value]);
  return (
    <Textarea
      id={id}
      ref={ref}
      value={value}
      rows={3}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`${FIELD_CLASS} min-h-[88px] resize-none overflow-hidden`}
    />
  );
}

// ─── Formulaire ───────────────────────────────────────────────────────────────

function ReportForm({
  report,
  onDone,
}: {
  report: InterventionReport | null;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: clients = [] } = useClients();
  const { data: companyInfo } = useUserSettings();
  const save = useSaveInterventionReport();

  const defaultTechnician =
    (companyInfo as { signature_name?: string } | undefined)?.signature_name ||
    companyInfo?.company_name ||
    "";
  const [form, setForm] = useState<InterventionReportInput>(() =>
    report ? toInput(report) : emptyInput(defaultTechnician)
  );
  const [uploading, setUploading] = useState<"photos" | "files" | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Nouveau rapport : proposer l'intervenant dès que les réglages de l'entreprise sont chargés
  useEffect(() => {
    if (!report && defaultTechnician) {
      setForm((f) => (f.technician ? f : { ...f, technician: defaultTechnician }));
    }
  }, [report, defaultTechnician]);

  const set = <K extends keyof InterventionReportInput>(key: K, value: InterventionReportInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleClientChange = (clientId: string) => {
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;
    setForm((f) => ({
      ...f,
      client_id: client.id,
      client_name: getClientFullName(client),
      client_phone: client.phone || "",
      client_email: client.email || "",
      // L'adresse d'intervention déjà saisie n'est pas écrasée
      site_address: f.site_address?.trim() ? f.site_address : client.location || "",
    }));
  };

  const handlePhotos = async (files: FileList | null) => {
    if (!files || files.length === 0 || !user) return;
    setUploading("photos");
    let failed = 0;
    for (const file of Array.from(files)) {
      try {
        const photo = await uploadReportPhoto(user.id, file);
        setForm((f) => ({ ...f, photos: [...f.photos, photo] }));
      } catch (e) {
        failed += 1;
        console.error("[Rapport] photo non envoyée:", e);
      }
    }
    setUploading(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (failed > 0) {
      toast({
        title: failed === 1 ? "Une photo n'a pas pu être ajoutée" : `${failed} photos n'ont pas pu être ajoutées`,
        description: "Vérifiez la connexion puis réessayez.",
        variant: "destructive",
      });
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !user) return;
    setUploading("files");
    for (const file of Array.from(files)) {
      try {
        const attachment = await uploadReportAttachment(user.id, file);
        setForm((f) => ({ ...f, attachments: [...f.attachments, attachment] }));
      } catch (e) {
        toast({
          title: "Fichier non ajouté",
          description: e instanceof Error ? e.message : "Envoi impossible",
          variant: "destructive",
        });
      }
    }
    setUploading(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removePhoto = (path: string) => {
    setForm((f) => ({ ...f, photos: f.photos.filter((p) => p.path !== path) }));
    // Photo d'un rapport déjà enregistré : elle reste en stockage tant que le rapport
    // n'est pas réenregistré (on peut encore annuler). Sinon, on la retire tout de suite.
    if (!report?.photos?.some((p) => p.path === path)) void removeReportFile(path);
  };

  const removeAttachment = (path: string) => {
    setForm((f) => ({ ...f, attachments: f.attachments.filter((a) => a.path !== path) }));
    if (!report?.attachments?.some((a) => a.path === path)) void removeReportFile(path);
  };

  const handleSave = async (thenDownload: boolean) => {
    if (!form.client_name?.trim()) {
      toast({
        title: "Il manque le client",
        description: "Choisissez un client dans la liste ou tapez son nom.",
        variant: "destructive",
      });
      return;
    }
    if (!form.intervention_date) {
      toast({ title: "Il manque la date de l'intervention", variant: "destructive" });
      return;
    }
    try {
      const saved = await save.mutateAsync({ id: report?.id, input: form });
      // Fichiers retirés d'un rapport existant : supprimés du stockage une fois l'enregistrement fait
      if (report) {
        const kept = new Set([...form.photos, ...form.attachments].map((f) => f.path));
        [...(report.photos || []), ...(report.attachments || [])]
          .filter((f) => !kept.has(f.path))
          .forEach((f) => void removeReportFile(f.path));
      }
      toast({
        title: report ? "Rapport mis à jour" : "Rapport enregistré",
        description: `Rapport ${saved.report_number}`,
      });
      if (thenDownload) {
        try {
          await downloadInterventionReportPDF(saved, companyInfo || undefined);
        } catch (e) {
          toast({
            title: "Le rapport est enregistré, mais le PDF n'a pas pu être créé",
            description: e instanceof Error ? e.message : "Réessayez depuis la liste.",
            variant: "destructive",
          });
        }
      }
      onDone();
    } catch (e) {
      toast({
        title: "Le rapport n'a pas été enregistré",
        description: e instanceof Error ? e.message : "Réessayez dans un instant.",
        variant: "destructive",
      });
    }
  };

  const busy = save.isPending || uploading !== null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onDone} className="gap-2">
          <ArrowLeft className="h-4 w-4" />
          Retour
        </Button>
        <h2 className="text-lg sm:text-xl font-semibold">
          {report ? `Rapport ${report.report_number}` : "Nouveau rapport d'intervention"}
        </h2>
      </div>

      {/* Client et lieu */}
      <GlassCard className="p-4 sm:p-6 space-y-4">
        <h3 className="text-base sm:text-lg font-semibold">Client et lieu</h3>
        {clients.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="ri_client">Choisir un client existant</Label>
            <Select value={form.client_id || ""} onValueChange={handleClientChange}>
              <SelectTrigger id="ri_client" className={FIELD_CLASS}>
                <SelectValue placeholder="Sélectionner un client" />
              </SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {getClientFullName(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="ri_client_name">Nom du client *</Label>
            <Input
              id="ri_client_name"
              value={form.client_name || ""}
              onChange={(e) => setForm((f) => ({ ...f, client_name: e.target.value, client_id: null }))}
              placeholder="M. Jean Dupont"
              className={FIELD_CLASS}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ri_client_phone">Téléphone</Label>
            <Input
              id="ri_client_phone"
              type="tel"
              value={form.client_phone || ""}
              onChange={(e) => set("client_phone", e.target.value)}
              className={FIELD_CLASS}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ri_site">Adresse de l'intervention</Label>
          <Input
            id="ri_site"
            value={form.site_address || ""}
            onChange={(e) => set("site_address", e.target.value)}
            placeholder="Adresse où vous êtes intervenu"
            className={FIELD_CLASS}
          />
        </div>
      </GlassCard>

      {/* Intervention */}
      <GlassCard className="p-4 sm:p-6 space-y-4">
        <h3 className="text-base sm:text-lg font-semibold">Intervention</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="ri_date">Date *</Label>
            <Input
              id="ri_date"
              type="date"
              value={form.intervention_date}
              onChange={(e) => set("intervention_date", e.target.value)}
              className={FIELD_CLASS}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ri_start">Heure d'arrivée</Label>
            <Input
              id="ri_start"
              type="time"
              value={form.start_time || ""}
              onChange={(e) => set("start_time", e.target.value)}
              className={FIELD_CLASS}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ri_end">Heure de départ</Label>
            <Input
              id="ri_end"
              type="time"
              value={form.end_time || ""}
              onChange={(e) => set("end_time", e.target.value)}
              className={FIELD_CLASS}
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="ri_type">Type d'intervention</Label>
            <Input
              id="ri_type"
              list="ri_types"
              value={form.intervention_type || ""}
              onChange={(e) => set("intervention_type", e.target.value)}
              placeholder="Dépannage, entretien, installation…"
              className={FIELD_CLASS}
            />
            <datalist id="ri_types">
              {INTERVENTION_TYPES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ri_tech">Intervenant</Label>
            <Input
              id="ri_tech"
              value={form.technician || ""}
              onChange={(e) => set("technician", e.target.value)}
              className={FIELD_CLASS}
            />
          </div>
        </div>
      </GlassCard>

      {/* Rubriques rédigées */}
      <GlassCard className="p-4 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base sm:text-lg font-semibold">Compte rendu</h3>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Remplissez ce qui vous sert : une rubrique laissée vide n'apparaît pas sur le rapport.
          </p>
        </div>
        {TEXT_FIELDS.map((field) => (
          <div key={field.key} className="space-y-2">
            <Label htmlFor={`ri_${field.key}`}>{field.label}</Label>
            <GrowingTextarea
              id={`ri_${field.key}`}
              value={form[field.key] || ""}
              onChange={(v) => set(field.key, v)}
              placeholder={field.placeholder}
            />
          </div>
        ))}
      </GlassCard>

      {/* Photos */}
      <GlassCard className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-semibold">Photos</h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Elles sont imprimées dans le rapport, avec leur légende.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => photoInputRef.current?.click()}
            disabled={uploading !== null}
            className="gap-2"
          >
            {uploading === "photos" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {uploading === "photos" ? "Envoi en cours…" : "Ajouter des photos"}
          </Button>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handlePhotos(e.target.files)}
          />
        </div>
        {form.photos.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {form.photos.map((photo) => (
              <div key={photo.path} className="space-y-2">
                <div className="relative rounded-lg overflow-hidden border border-white/20 dark:border-white/10 bg-muted/30">
                  <img src={photo.url} alt={photo.caption || "Photo de l'intervention"} className="w-full h-44 object-cover" />
                  <Button
                    type="button"
                    size="icon"
                    variant="destructive"
                    onClick={() => removePhoto(photo.path)}
                    className="absolute top-2 right-2 h-9 w-9 rounded-full"
                    aria-label="Retirer la photo"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <Input
                  value={photo.caption || ""}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      photos: f.photos.map((p) => (p.path === photo.path ? { ...p, caption: e.target.value } : p)),
                    }))
                  }
                  placeholder="Légende (ex : avant intervention)"
                  className={FIELD_CLASS}
                />
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Pièces jointes */}
      <GlassCard className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-semibold">Fichiers joints</h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Notice, bon de commande, plan… (15 Mo max par fichier). Le rapport en donne la liste, avec un lien.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading !== null}
            className="gap-2"
          >
            {uploading === "files" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
            {uploading === "files" ? "Envoi en cours…" : "Joindre un fichier"}
          </Button>
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
        </div>
        {form.attachments.length > 0 && (
          <ul className="space-y-2">
            {form.attachments.map((a) => (
              <li
                key={a.path}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/20 dark:border-white/10 px-3 py-2"
              >
                <a href={a.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 min-w-0 text-sm underline-offset-2 hover:underline">
                  <FileText className="h-4 w-4 shrink-0" />
                  <span className="truncate">{a.name}</span>
                </a>
                <Button type="button" variant="ghost" size="sm" onClick={() => removeAttachment(a.path)} aria-label={`Retirer ${a.name}`}>
                  <X className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      <div className="flex flex-col sm:flex-row gap-3 sm:justify-end pb-6">
        <Button variant="outline" onClick={onDone} disabled={save.isPending}>
          Annuler
        </Button>
        <Button variant="outline" onClick={() => handleSave(false)} disabled={busy} className="gap-2">
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Enregistrer
        </Button>
        <Button onClick={() => handleSave(true)} disabled={busy} className="gap-2">
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Enregistrer et télécharger le PDF
        </Button>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function InterventionReports() {
  const { toast } = useToast();
  const { data: reports = [], isLoading, isError, refetch } = useInterventionReports();
  const { data: companyInfo } = useUserSettings();
  const deleteReport = useDeleteInterventionReport();

  // null = liste · "new" = création · rapport = modification
  const [editing, setEditing] = useState<InterventionReport | "new" | null>(null);
  const [toDelete, setToDelete] = useState<InterventionReport | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const sorted = useMemo(() => reports, [reports]);

  const handleDownload = async (report: InterventionReport) => {
    setDownloadingId(report.id);
    try {
      await downloadInterventionReportPDF(report, companyInfo || undefined);
    } catch (e) {
      toast({
        title: "Le PDF n'a pas pu être créé",
        description: e instanceof Error ? e.message : "Réessayez dans un instant.",
        variant: "destructive",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteReport.mutateAsync(toDelete);
      toast({ title: "Rapport supprimé", description: toDelete.report_number });
    } catch (e) {
      toast({
        title: "Le rapport n'a pas été supprimé",
        description: e instanceof Error ? e.message : "Réessayez dans un instant.",
        variant: "destructive",
      });
    } finally {
      setToDelete(null);
    }
  };

  return (
    <PageLayout>
      <div className="p-3 sm:p-4 md:p-6 lg:p-8 space-y-4 sm:space-y-6">
        {editing ? (
          <ReportForm
            key={editing === "new" ? "new" : editing.id}
            report={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-2">
                  Rapports d'intervention
                </h1>
                <p className="text-muted-foreground">
                  Rédigez le compte rendu d'une intervention, ajoutez vos photos, remettez le PDF au client.
                </p>
              </div>
              <Button onClick={() => setEditing("new")} className="gap-2 shrink-0">
                <Plus className="h-4 w-4" />
                Nouveau rapport
              </Button>
            </div>

            {isLoading ? (
              <GlassCard className="p-8 flex items-center justify-center text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Chargement des rapports…
              </GlassCard>
            ) : isError ? (
              <GlassCard className="p-8 text-center space-y-3">
                <p>Les rapports n'ont pas pu être chargés.</p>
                <Button variant="outline" onClick={() => refetch()}>
                  Réessayer
                </Button>
              </GlassCard>
            ) : sorted.length === 0 ? (
              <GlassCard className="p-8 sm:p-12 text-center space-y-4">
                <ClipboardList className="h-10 w-10 mx-auto text-muted-foreground" />
                <div>
                  <p className="font-semibold">Aucun rapport pour l'instant</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Créez votre premier rapport : client, constat, travaux réalisés, photos.
                  </p>
                </div>
                <Button onClick={() => setEditing("new")} className="gap-2">
                  <Plus className="h-4 w-4" />
                  Nouveau rapport
                </Button>
              </GlassCard>
            ) : (
              <div className="space-y-3">
                {sorted.map((report) => (
                  <GlassCard key={report.id} className="p-4 sm:p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold truncate">
                          {report.client_name || "Client non renseigné"}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {report.report_number} · {formatDate(report.intervention_date)}
                          {report.intervention_type ? ` · ${report.intervention_type}` : ""}
                        </p>
                        {report.site_address && (
                          <p className="text-sm text-muted-foreground truncate">{report.site_address}</p>
                        )}
                        {(report.photos?.length > 0 || report.attachments?.length > 0) && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {report.photos?.length > 0 &&
                              `${report.photos.length} photo${report.photos.length > 1 ? "s" : ""}`}
                            {report.photos?.length > 0 && report.attachments?.length > 0 && " · "}
                            {report.attachments?.length > 0 &&
                              `${report.attachments.length} fichier${report.attachments.length > 1 ? "s" : ""}`}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownload(report)}
                          disabled={downloadingId === report.id}
                          className="gap-2"
                        >
                          {downloadingId === report.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                          PDF
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setEditing(report)} className="gap-2">
                          <Pencil className="h-4 w-4" />
                          Modifier
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setToDelete(report)}
                          className="gap-2 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                          Supprimer
                        </Button>
                      </div>
                    </div>
                  </GlassCard>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce rapport ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le rapport {toDelete?.report_number}
              {toDelete?.client_name ? ` (${toDelete.client_name})` : ""} sera supprimé avec ses photos et ses
              fichiers. Cette action est définitive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Garder le rapport</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={deleteReport.isPending}>
              {deleteReport.isPending ? "Suppression…" : "Supprimer le rapport"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  );
}
