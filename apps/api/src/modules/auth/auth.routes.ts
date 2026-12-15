import type { Request, Response, Router } from "express";
import {
  AccountBlockedError,
  InvalidPhoneError,
  OtpExpiredError,
  OtpInvalidError,
  OtpRateLimitError,
  UnauthorizedSessionError,
  UserNotFoundError,
  getUser,
  getVehicleProfile,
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

function mapAuthError(error: unknown, res: Response): Response | null {
  if (error instanceof InvalidPhoneError) {
    return res.status(400).json({ error: error.message });
  }
  if (error instanceof OtpRateLimitError) {
    return res.status(429).json({ error: error.message });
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

export function registerAuthRoutes(router: Router): void {
  router.post("/api/v1/auth/otp/send", async (req: Request, res: Response) => {
    const parsed = otpSendSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid OTP send input",
        details: parsed.error.flatten(),
      });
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
      return res.status(200).json(result);
    } catch (error) {
      const mapped = mapAuthError(error, res);
      if (mapped) return mapped;
      throw error;
    }
  });

  router.get("/api/v1/users/:userId", async (req: Request, res: Response) => {
    try {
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
