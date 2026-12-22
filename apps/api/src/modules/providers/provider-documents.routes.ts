import type { Request, Response, Router } from "express";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ProviderSessionError } from "../../domain/provider-auth.service.js";
import { catalogUsesDatabase } from "../../domain/catalog.service.js";
import { isAdminRequest } from "../../http/admin-auth.js";
import { requireProvider } from "../../http/session-auth.js";

type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

type DocumentRecord = {
  id: string;
  providerId: string;
  documentType: string;
  storageKey: string;
  reviewStatus: ReviewStatus;
  expiresAt: Date | null;
  reviewedAt: Date | null;
  createdAt: Date;
  fileName: string;
  mimeType: string;
  rejectionReason?: string;
};

const memoryDocuments = new Map<string, DocumentRecord>();
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const documentsDir = path.resolve(moduleDir, "../../../data/documents");

const uploadSchema = z.object({
  documentType: z.string().trim().min(2).max(100),
  fileName: z.string().trim().min(1).max(180),
  dataUrl: z.string().min(32).max(1_900_000),
  expiresAt: z.string().datetime().optional(),
});

const reviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  rejectionReason: z.string().trim().max(500).optional(),
});

function adminAllowed(req: Request) {
  return Boolean(process.env.CATALOG_ADMIN_KEY?.trim()) && isAdminRequest(req);
}

function detectMime(buffer: Buffer): string | null {
  if (buffer.subarray(0, 4).toString() === "%PDF") return "application/pdf";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}

function extensionFor(mime: string) {
  if (mime === "application/pdf") return "pdf";
  if (mime === "image/png") return "png";
  return "jpg";
}

function effectiveStatus(doc: DocumentRecord): ReviewStatus {
  if (doc.expiresAt && doc.expiresAt.getTime() < Date.now() && doc.reviewStatus !== "REJECTED") return "EXPIRED";
  return doc.reviewStatus;
}

function toJson(doc: DocumentRecord) {
  return {
    id: doc.id,
    providerId: doc.providerId,
    documentType: doc.documentType,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    reviewStatus: effectiveStatus(doc),
    expiresAt: doc.expiresAt?.toISOString() ?? null,
    reviewedAt: doc.reviewedAt?.toISOString() ?? null,
    createdAt: doc.createdAt.toISOString(),
    rejectionReason: doc.rejectionReason ?? null,
  };
}

async function listReviewMeta(): Promise<Map<string, { rejectionReason?: string; fileName?: string; mimeType?: string }>> {
  const result = new Map<string, { rejectionReason?: string; fileName?: string; mimeType?: string }>();
  if (!catalogUsesDatabase()) return result;
  const { prisma } = await import("../../infrastructure/database/client.js");
  const events = await prisma.auditEvent.findMany({
    where: { subjectType: "provider_document" },
    orderBy: { createdAt: "asc" },
  });
  for (const event of events) {
    const meta = (event.metadata ?? {}) as { rejectionReason?: string; fileName?: string; mimeType?: string };
    result.set(event.subjectId, { ...result.get(event.subjectId), ...meta });
  }
  return result;
}

async function listDocuments(providerId?: string): Promise<DocumentRecord[]> {
  if (!catalogUsesDatabase()) {
    return [...memoryDocuments.values()].filter((doc) => !providerId || doc.providerId === providerId);
  }
  const { prisma } = await import("../../infrastructure/database/client.js");
  const rows = await prisma.providerDocument.findMany({
    where: providerId ? { providerId } : undefined,
    orderBy: { createdAt: "desc" },
  });
  const meta = await listReviewMeta();
  return rows.map((row) => ({
    id: row.id,
    providerId: row.providerId,
    documentType: row.documentType,
    storageKey: row.storageKey,
    reviewStatus: row.reviewStatus as ReviewStatus,
    expiresAt: row.expiresAt,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    fileName: meta.get(row.id)?.fileName ?? row.documentType,
    mimeType: meta.get(row.id)?.mimeType ?? "application/octet-stream",
    rejectionReason: meta.get(row.id)?.rejectionReason,
  }));
}

async function auditDocument(subjectId: string, action: string, metadata: object, actorId?: string) {
  if (!catalogUsesDatabase()) return;
  const { prisma } = await import("../../infrastructure/database/client.js");
  await prisma.auditEvent.create({
    data: {
      actorId: actorId && /^[0-9a-f-]{36}$/i.test(actorId) ? actorId : null,
      action,
      subjectType: "provider_document",
      subjectId,
      metadata,
    },
  });
}

function filePath(storageKey: string) {
  const name = path.basename(storageKey);
  return path.join(documentsDir, name);
}

export function registerProviderDocumentRoutes(router: Router): void {
  router.post("/api/v1/providers/me/documents", async (req: Request, res: Response) => {
    const parsed = uploadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Neispravan dokument. Dozvoljeni su PDF, JPG i PNG do oko 1,4 MB." });
    }
    try {
      const provider = await requireProvider(req);
      const match = /^data:(application\/pdf|image\/jpeg|image\/png);base64,(.+)$/i.exec(parsed.data.dataUrl);
      if (!match) return res.status(400).json({ error: "Dozvoljeni su samo PDF, JPG i PNG fajlovi." });
      const buffer = Buffer.from(match[2], "base64");
      const mime = detectMime(buffer);
      if (!mime || buffer.length > 1_400_000) {
        return res.status(400).json({ error: "Fajl nije ispravan PDF, JPG ili PNG, ili je prevelik." });
      }

      const id = randomUUID();
      const storageKey = `${id}.${extensionFor(mime)}`;
      await mkdir(documentsDir, { recursive: true });
      await writeFile(filePath(storageKey), buffer);

      const expiresAt = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;
      const record: DocumentRecord = {
        id,
        providerId: provider.id,
        documentType: parsed.data.documentType,
        storageKey,
        reviewStatus: "PENDING",
        expiresAt,
        reviewedAt: null,
        createdAt: new Date(),
        fileName: parsed.data.fileName,
        mimeType: mime,
      };

      if (catalogUsesDatabase()) {
        const { prisma } = await import("../../infrastructure/database/client.js");
        await prisma.providerDocument.create({
          data: {
            id,
            providerId: provider.id,
            documentType: parsed.data.documentType,
            storageKey,
            reviewStatus: "PENDING",
            expiresAt,
          },
        });
        await auditDocument(id, "provider.document.uploaded", {
          fileName: parsed.data.fileName,
          mimeType: mime,
          providerId: provider.id,
        }, provider.userId);
      } else {
        memoryDocuments.set(id, record);
      }
      return res.status(201).json(toJson(record));
    } catch (error) {
      if (error instanceof ProviderSessionError) return res.status(401).json({ error: error.message });
      throw error;
    }
  });

  router.get("/api/v1/providers/me/documents", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const documents = await listDocuments(provider.id);
      return res.json({ documents: documents.map(toJson) });
    } catch (error) {
      if (error instanceof ProviderSessionError) return res.status(401).json({ error: error.message });
      throw error;
    }
  });

  router.get("/api/v1/admin/provider-documents", async (req: Request, res: Response) => {
    if (!adminAllowed(req)) return res.status(403).json({ error: "Admin authorization required" });
    const documents = await listDocuments();
    const { getStore } = await import("../../infrastructure/store.js");
    const store = await getStore();
    const result = await Promise.all(documents.map(async (doc) => {
      const provider = await store.findProviderById(doc.providerId);
      return { ...toJson(doc), providerName: provider?.name ?? null };
    }));
    return res.json({ documents: result });
  });

  router.post("/api/v1/admin/provider-documents/:id/review", async (req: Request, res: Response) => {
    if (!adminAllowed(req)) return res.status(403).json({ error: "Admin authorization required" });
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Odluka mora biti APPROVED ili REJECTED." });
    if (parsed.data.decision === "REJECTED" && !parsed.data.rejectionReason?.trim()) {
      return res.status(400).json({ error: "Unesite razlog odbijanja." });
    }
    const id = String(req.params.id);
    const existing = (await listDocuments()).find((doc) => doc.id === id);
    if (!existing) return res.status(404).json({ error: "Dokument nije pronađen." });

    const reviewedAt = new Date();
    if (catalogUsesDatabase()) {
      const { prisma } = await import("../../infrastructure/database/client.js");
      await prisma.providerDocument.update({
        where: { id },
        data: { reviewStatus: parsed.data.decision, reviewedAt },
      });
    } else {
      memoryDocuments.set(id, { ...existing, reviewStatus: parsed.data.decision, reviewedAt, rejectionReason: parsed.data.rejectionReason });
    }
    await auditDocument(id, parsed.data.decision === "APPROVED" ? "provider.document.approved" : "provider.document.rejected", {
      rejectionReason: parsed.data.decision === "REJECTED" ? parsed.data.rejectionReason : undefined,
      fileName: existing.fileName,
      mimeType: existing.mimeType,
    });
    const updated = (await listDocuments()).find((doc) => doc.id === id)!;
    return res.json(toJson(updated));
  });

  router.get("/api/v1/provider-documents/:id/file", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const doc = (await listDocuments()).find((item) => item.id === id);
    if (!doc) return res.status(404).json({ error: "Dokument nije pronađen." });

    let allowed = adminAllowed(req);
    if (!allowed) {
      try {
        const provider = await requireProvider(req);
        allowed = provider.id === doc.providerId;
      } catch {
        allowed = false;
      }
    }
    if (!allowed) return res.status(req.header("cookie") ? 403 : 401).json({ error: "Nemate pristup ovom dokumentu." });

    try {
      const buffer = await readFile(filePath(doc.storageKey));
      res.setHeader("Content-Type", doc.mimeType);
      res.setHeader("Content-Disposition", `inline; filename="${doc.fileName.replace(/["\r\n]/g, "")}"`);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.send(buffer);
    } catch {
      return res.status(404).json({ error: "Fajl dokumenta nije pronađen." });
    }
  });
}
