import type { Request, Response, Router } from "express";
import { z } from "zod";
import {
  ProposalError,
  createCatalogProposal,
  decideCatalogProposal,
  listCatalogProposals,
} from "../../domain/catalog-proposals.service.js";
import { ProviderSessionError } from "../../domain/provider-auth.service.js";
import { isAdminRequest } from "../../http/admin-auth.js";
import { requireProvider } from "../../http/session-auth.js";

const proposalSchema = z.object({
  kind: z.enum(["vertical", "jobType"]),
  label: z.string().trim().min(2).max(100),
  hint: z.string().trim().max(240).optional(),
  verticalCode: z.string().trim().min(2).max(40).optional(),
  service: z.object({
    description: z.string().trim().max(1000).optional(),
    priceRsd: z.number().positive().max(1_000_000),
    priceToRsd: z.number().positive().max(1_000_000).optional(),
    pricingModel: z.enum(["FIXED", "FROM", "RANGE"]).optional(),
    includesNote: z.string().trim().max(500).optional(),
    excludesNote: z.string().trim().max(500).optional(),
  }).optional(),
});

const decisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  rejectionReason: z.string().trim().max(500).optional(),
});

function adminAllowed(req: Request) {
  return Boolean(process.env.CATALOG_ADMIN_KEY?.trim()) && isAdminRequest(req);
}

function sendError(error: unknown, res: Response) {
  if (error instanceof ProposalError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error instanceof ProviderSessionError) {
    return res.status(401).json({ error: error.message });
  }
  throw error;
}

export function registerCatalogProposalRoutes(router: Router): void {
  router.post("/api/v1/catalog/proposals", async (req: Request, res: Response) => {
    const parsed = proposalSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Neispravan predlog.", details: parsed.error.flatten() });
    }
    try {
      const provider = await requireProvider(req);
      const proposal = await createCatalogProposal({
        ...parsed.data,
        provider: { id: provider.id, name: provider.name, userId: provider.userId },
      });
      return res.status(201).json(proposal);
    } catch (error) {
      return sendError(error, res);
    }
  });

  router.get("/api/v1/catalog/proposals/mine", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      return res.json({ proposals: await listCatalogProposals(provider.id) });
    } catch (error) {
      return sendError(error, res);
    }
  });

  router.get("/api/v1/admin/catalog/proposals", async (req: Request, res: Response) => {
    if (!adminAllowed(req)) return res.status(403).json({ error: "Admin authorization required" });
    return res.json({ proposals: await listCatalogProposals() });
  });

  router.post("/api/v1/admin/catalog/proposals/:id/decision", async (req: Request, res: Response) => {
    if (!adminAllowed(req)) return res.status(403).json({ error: "Admin authorization required" });
    const parsed = decisionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Odluka mora biti APPROVED ili REJECTED." });
    try {
      const proposal = await decideCatalogProposal(
        String(req.params.id),
        parsed.data.decision,
        parsed.data.rejectionReason
      );
      return res.json(proposal);
    } catch (error) {
      return sendError(error, res);
    }
  });
}
