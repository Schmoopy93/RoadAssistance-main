import type { Request, Response, Router } from "express";
import { getStore } from "../../infrastructure/store.js";
import { reserveSchema } from "../schemas.js";

export function registerPaymentRoutes(router: Router): void {
  router.post("/api/v1/payments/reservations", async (req: Request, res: Response) => {
    const parsed = reserveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid reservation input", details: parsed.error.flatten() });
    }

    const store = await getStore();
    const existing = await store.findReservationByRequestId(parsed.data.requestId);
    if (existing) return res.status(409).json({ error: "Reservation already exists" });

    const request = await store.findRequestById(parsed.data.requestId);
    if (!request) return res.status(404).json({ error: "Request not found" });
    if (parsed.data.amount !== request.quoteAmount) {
      return res.status(400).json({ error: "Reservation amount does not match the fixed quote" });
    }

    const reservation = await store.createReservation(parsed.data.requestId, parsed.data.amount);
    return res.status(201).json(reservation);
  });
}
