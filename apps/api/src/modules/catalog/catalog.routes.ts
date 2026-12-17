import type { Request, Response, Router } from "express";
import { z } from "zod";
import {
  listCatalogJobTypes,
  listCatalogVerticals,
  upsertCatalogJobType,
  upsertCatalogVertical,
  type CatalogItemStatus,
} from "../../domain/catalog.service.js";
import { isAdminRequest } from "../../http/admin-auth.js";
import { prisma } from "../../infrastructure/database/client.js";

const verticalInputSchema = z.object({
  code: z.string().trim().min(2).max(40),
  label: z.string().trim().min(2).max(100),
  hint: z.string().trim().max(240).optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "PENDING"]).optional(),
});

const jobTypeInputSchema = z.object({
  verticalCode: z.string().trim().min(2).max(40),
  code: z.string().trim().min(2).max(40),
  label: z.string().trim().min(2).max(100),
  hint: z.string().trim().max(240).optional(),
  legacyValue: z.string().trim().max(40).optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "PENDING"]).optional(),
});

function toVerticalJson(item: ReturnType<typeof listCatalogVerticals>[number]) {
  return {
    id: item.id,
    code: item.code,
    label: item.label,
    hint: item.hint ?? null,
    sortOrder: item.sortOrder,
    status: item.status as CatalogItemStatus,
  };
}

function toJobTypeJson(item: ReturnType<typeof listCatalogJobTypes>[number]) {
  return {
    id: item.id,
    verticalId: item.verticalId,
    verticalCode: item.verticalCode,
    code: item.code,
    label: item.label,
    hint: item.hint ?? null,
    legacyValue: item.legacyValue ?? null,
    sortOrder: item.sortOrder,
    status: item.status as CatalogItemStatus,
    value: item.legacyValue ?? item.code.toLowerCase(),
  };
}

export function registerCatalogRoutes(router: Router): void {
  router.get("/api/v1/catalog/verticals", (req: Request, res: Response) => {
    const includeInactive = String(req.query.includeInactive) === "true";
    return res.json({
      verticals: listCatalogVerticals(includeInactive).map(toVerticalJson),
    });
  });

  router.get("/api/v1/catalog/job-types", (req: Request, res: Response) => {
    const includeInactive = String(req.query.includeInactive) === "true";
    const verticalId =
      typeof req.query.verticalId === "string" ? req.query.verticalId.trim() : undefined;
    const verticalCode =
      typeof req.query.verticalCode === "string" ? req.query.verticalCode.trim() : undefined;
    const filter = verticalId || verticalCode;
    return res.json({
      jobTypes: listCatalogJobTypes(filter, includeInactive).map(toJobTypeJson),
    });
  });

  router.get("/api/v1/catalog", (_req: Request, res: Response) => {
    const verticals = listCatalogVerticals(false).map((vertical) => ({
      ...toVerticalJson(vertical),
      jobTypes: listCatalogJobTypes(vertical.id, false).map(toJobTypeJson),
    }));
    return res.json({ verticals });
  });

  router.post("/api/v1/catalog/verticals", async (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({ error: "Catalog admin key required" });
    }
    const parsed = verticalInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid vertical input", details: parsed.error.flatten() });
    }
    const created = upsertCatalogVertical(parsed.data);
    try {
      await prisma.serviceVertical.upsert({
        where: { code: created.code },
        create: {
          code: created.code,
          label: created.label,
          hint: created.hint,
          sortOrder: created.sortOrder,
          status: created.status,
        },
        update: {
          label: created.label,
          hint: created.hint,
          sortOrder: created.sortOrder,
          status: created.status,
        },
      });
    } catch (error) {
      console.warn("[catalog] Failed to persist vertical:", (error as Error).message);
    }
    return res.status(201).json(toVerticalJson(created));
  });

  router.post("/api/v1/catalog/job-types", async (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({ error: "Catalog admin key required" });
    }
    const parsed = jobTypeInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid job type input", details: parsed.error.flatten() });
    }
    try {
      const created = upsertCatalogJobType(parsed.data);
      try {
        const vertical = await prisma.serviceVertical.findUnique({
          where: { code: created.verticalCode },
        });
        if (vertical) {
          await prisma.serviceJobType.upsert({
            where: { code: created.code },
            create: {
              verticalId: vertical.id,
              code: created.code,
              label: created.label,
              hint: created.hint,
              legacyValue: created.legacyValue,
              sortOrder: created.sortOrder,
              status: created.status,
            },
            update: {
              verticalId: vertical.id,
              label: created.label,
              hint: created.hint,
              legacyValue: created.legacyValue,
              sortOrder: created.sortOrder,
              status: created.status,
            },
          });
        }
      } catch (error) {
        console.warn("[catalog] Failed to persist job type:", (error as Error).message);
      }
      return res.status(201).json(toJobTypeJson(created));
    } catch (error) {
      return res.status(400).json({
        error: error instanceof Error ? error.message : "Unable to create job type",
      });
    }
  });
}
