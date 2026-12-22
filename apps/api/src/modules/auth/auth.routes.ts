import type { Request, Response, Router } from "express";
import {
  AccountBlockedError,
  InvalidPhoneError,
  OtpExpiredError,
  OtpInvalidError,
  OtpRateLimitError,
  SmsNotConfiguredError,
  UnauthorizedSessionError,
  UserNotFoundError,
  getUser,
  getVehicleProfile,
  revokeSession,
  sendOtp,
  setAccountStatus,
  upsertVehicleProfile,
  verifyOtp,
} from "../../domain/auth.service.js";
import {
  accountStatusSchema,
  otpSendSchema,
  otpVerifySchema,
  vehicleProfileSchema,
} from "../schemas.js";
import { isAdminRequest } from "../../http/admin-auth.js";
import {
  clearCustomerSessionCookie,
  readBearerToken,
  readCookie,
  requireCustomer,
  setCustomerSessionCookie,
} from "../../http/session-auth.js";

const otpSendByIp = new Map<string, number>();
const OTP_IP_COOLDOWN_MS = 5_000;

function mapAuthError(error: unknown, res: Response): Response | null {
  if (error instanceof InvalidPhoneError) {
    return res.status(400).json({ error: error.message });
  }
  if (error instanceof OtpRateLimitError) {
    return res.status(429).json({ error: error.message });
  }
  if (error instanceof SmsNotConfiguredError) {
    return res.status(503).json({ error: error.message });
  }
  if (error instanceof OtpExpiredError || error instanceof OtpInvalidError) {
    return res.status(401).json({ error: error.message });
  }
  if (error instanceof UserNotFoundError) {
    return res.status(404).json({ error: error.message });
  }
  if (error instanceof AccountBlockedError) {
    return res.status(403).json({ error: error.message });
  }
  if (error instanceof UnauthorizedSessionError) {
    return res.status(401).json({ error: error.message });
  }
  return null;
}

function clientIp(req: Request): string {
  if (typeof req.ip === "string" && req.ip.trim()) return req.ip.trim();
  return req.socket.remoteAddress || "unknown";
}

export function registerAuthRoutes(router: Router): void {
  router.post("/api/v1/auth/otp/send", async (req: Request, res: Response) => {
    const parsed = otpSendSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid OTP send input",
        details: parsed.error.flatten(),
      });
    }

    if (process.env.NODE_ENV !== "test") {
      const ip = clientIp(req);
      const last = otpSendByIp.get(ip) ?? 0;
      if (Date.now() - last < OTP_IP_COOLDOWN_MS) {
        return res.status(429).json({ error: "OTP send rate limit exceeded" });
      }
      otpSendByIp.set(ip, Date.now());
    }

    try {
      const result = await sendOtp(parsed.data.phone);
      return res.status(200).json(result);
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });

  router.post("/api/v1/auth/otp/verify", async (req: Request, res: Response) => {
    const parsed = otpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid OTP verify input",
        details: parsed.error.flatten(),
      });
    }

    try {
      const result = await verifyOtp(parsed.data.phone, parsed.data.code);
      setCustomerSessionCookie(res, result.sessionToken, result.expiresAt);
      return res.status(200).json({
        user: result.user,
        vehicle: result.vehicle,
        expiresAt: result.expiresAt.toISOString(),
        ...(req.header("x-client") === "mobile" ? { sessionToken: result.sessionToken } : {}),
      });
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });

  router.delete("/api/v1/auth/session", async (req: Request, res: Response) => {
    const token =
      readCookie(req.header("cookie"), "customer_session") ??
      readBearerToken(req);
    if (token) {
      await revokeSession(token);
    }
    clearCustomerSessionCookie(res);
    return res.status(204).send();
  });

  router.get("/api/v1/auth/me", async (req: Request, res: Response) => {
    try {
      const user = await requireCustomer(req);
      const vehicle = await getVehicleProfile(user.id);
      return res.json({ user, vehicle });
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });

  router.get("/api/v1/users/:userId", async (req: Request, res: Response) => {
    try {
      const sessionUser = await requireCustomer(req);
      if (sessionUser.id !== String(req.params.userId) && !isAdminRequest(req)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const user = await getUser(String(req.params.userId));
      const vehicle = await getVehicleProfile(user.id);
      return res.json({ user, vehicle });
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });

  router.get("/api/v1/users/:userId/vehicle", async (req: Request, res: Response) => {
    try {
      const sessionUser = await requireCustomer(req);
      if (sessionUser.id !== String(req.params.userId) && !isAdminRequest(req)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const vehicle = await getVehicleProfile(String(req.params.userId));
      if (!vehicle) {
        return res.status(404).json({ error: "Vehicle profile not found" });
      }
      return res.json(vehicle);
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });

  router.put("/api/v1/users/:userId/vehicle", async (req: Request, res: Response) => {
    const parsed = vehicleProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid vehicle profile input",
        details: parsed.error.flatten(),
      });
    }

    try {
      const sessionUser = await requireCustomer(req);
      if (sessionUser.id !== String(req.params.userId) && !isAdminRequest(req)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const vehicle = await upsertVehicleProfile(String(req.params.userId), {
        make: parsed.data.make,
        model: parsed.data.model,
        fuelType: parsed.data.fuelType,
        licensePlateOptional: parsed.data.licensePlateOptional,
      });
      return res.status(200).json(vehicle);
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });

  router.patch("/api/v1/users/:userId/status", async (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({ error: "Admin authorization required" });
    }

    const parsed = accountStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid account status input",
        details: parsed.error.flatten(),
      });
    }

    try {
      const user = await setAccountStatus(String(req.params.userId), parsed.data.status);
      return res.json({ user });
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });
}
