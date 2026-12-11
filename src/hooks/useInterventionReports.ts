/**
 * Rapports d'intervention : lecture, création, modification, suppression,
 * et envoi des photos / pièces jointes.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { useCompanyId } from "./useCompanyId";

export interface ReportPhoto {
  url: string;
  path: string;
  caption?: string;
}

export interface ReportAttachment {
  url: string;
  path: string;
  name: string;
}

export interface InterventionReport {
  id: string;
  company_id: string;
  user_id: string;
  report_number: string;
  client_id?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  client_email?: string | null;
  site_address?: string | null;
  intervention_date: string; // AAAA-MM-JJ
  start_time?: string | null;
  end_time?: string | null;
  technician?: string | null;
  intervention_type?: string | null;
  reason?: string | null;
  findings?: string | null;
  work_done?: string | null;
  materials?: string | null;
  result?: string | null;
  recommendations?: string | null;
  observations?: string | null;
  photos: ReportPhoto[];
  attachments: ReportAttachment[];
  created_at: string;
  updated_at: string;
}

export type InterventionReportInput = Omit<
  InterventionReport,
  "id" | "company_id" | "user_id" | "report_number" | "created_at" | "updated_at"
>;

// Table absente des types Supabase générés : builder non typé.
const reportsTable = () => (supabase as any).from("intervention_reports");

const STORAGE_BUCKET = "images";

export const useInterventionReports = () => {
  const { user } = useAuth();
  const { companyId, isLoading } = useCompanyId();

  return useQuery({
    queryKey: ["intervention_reports", companyId],
    queryFn: async (): Promise<InterventionReport[]> => {
      const { data, error } = await reportsTable()
        .select("*")
        .eq("company_id", companyId)
        .order("intervention_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as InterventionReport[];
    },
    enabled: !!user && !isLoading && !!companyId,
  });
};

/** Prochain numéro de l'année : RI-2026-001, RI-2026-002… */
async function nextReportNumber(companyId: string): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `RI-${year}-`;
  const { data } = await reportsTable()
    .select("report_number")
    .eq("company_id", companyId)
    .like("report_number", `${prefix}%`);
  const max = ((data || []) as Array<{ report_number: string }>).reduce((m, r) => {
    const n = parseInt(r.report_number.slice(prefix.length), 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

/** Les champs vides partent en `null` plutôt qu'en chaîne vide. */
function clean(input: InterventionReportInput) {
  const out: Record<string, unknown> = {};
  Object.entries(input).forEach(([k, v]) => {
    out[k] = typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : v;
  });
  return out;
}

export const useSaveInterventionReport = () => {
  const { user } = useAuth();
  const { companyId } = useCompanyId();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: InterventionReportInput }) => {
      if (!user) throw new Error("Vous n'êtes plus connecté. Reconnectez-vous puis réessayez.");
      if (!companyId) throw new Error("Entreprise introuvable pour ce compte.");

      if (id) {
        const { data, error } = await reportsTable()
          .update({ ...clean(input), updated_at: new Date().toISOString() })
          .eq("id", id)
          .eq("company_id", companyId)
          .select("*")
          .single();
        if (error) throw error;
        return data as InterventionReport;
      }

      const report_number = await nextReportNumber(companyId);
      const { data, error } = await reportsTable()
        .insert({ ...clean(input), company_id: companyId, user_id: user.id, report_number })
        .select("*")
        .single();
      if (error) throw error;
      return data as InterventionReport;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["intervention_reports"] });
    },
  });
};

export const useDeleteInterventionReport = () => {
  const { companyId } = useCompanyId();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (report: InterventionReport) => {
      const { error } = await reportsTable().delete().eq("id", report.id).eq("company_id", companyId);
      if (error) throw error;
      // Les fichiers du rapport ne servent plus : on les retire du stockage (sans bloquer si échec)
      const paths = [...(report.photos || []), ...(report.attachments || [])]
        .map((f) => f.path)
        .filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage.from(STORAGE_BUCKET).remove(paths).catch(() => undefined);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["intervention_reports"] });
    },
  });
};

// ─── Fichiers ─────────────────────────────────────────────────────────────────

/** Réduit une photo (1600 px max, JPEG) avant l'envoi : rapide même en 4G. */
async function compressPhoto(file: File): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Photo illisible : ${file.name}`));
      el.src = objectUrl;
    });
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Impossible de préparer la photo");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Impossible de préparer la photo"))), "image/jpeg", 0.8)
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function uniqueName(suffix: string): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}${suffix}`;
}

async function uploadToStorage(userId: string, name: string, body: Blob, contentType: string) {
  // Dossier « interventions/<utilisateur>/… » : seul son propriétaire peut y écrire
  const path = `interventions/${userId}/${name}`;
  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(path, body, { contentType, cacheControl: "3600", upsert: false });
  if (error) throw new Error(error.message || "Envoi du fichier impossible");
  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
  return { path, url: data.publicUrl };
}

export async function uploadReportPhoto(userId: string, file: File): Promise<ReportPhoto> {
  const blob = await compressPhoto(file);
  const { path, url } = await uploadToStorage(userId, uniqueName(".jpg"), blob, "image/jpeg");
  return { path, url, caption: "" };
}

export const MAX_ATTACHMENT_SIZE = 15 * 1024 * 1024; // 15 Mo

export async function uploadReportAttachment(userId: string, file: File): Promise<ReportAttachment> {
  if (file.size > MAX_ATTACHMENT_SIZE) {
    throw new Error(`« ${file.name} » dépasse 15 Mo.`);
  }
  const safe = file.name.normalize("NFD").replace(/[^\w.-]+/g, "-").slice(-80);
  const { path, url } = await uploadToStorage(
    userId,
    uniqueName(`-${safe}`),
    file,
    file.type || "application/octet-stream"
  );
  return { path, url, name: file.name };
}

export async function removeReportFile(path: string): Promise<void> {
  await supabase.storage.from(STORAGE_BUCKET).remove([path]).catch(() => undefined);
}
