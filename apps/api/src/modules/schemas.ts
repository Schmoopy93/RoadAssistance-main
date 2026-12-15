import { z } from "zod";

export const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).optional()
});

export const quoteSchema = z.object({
  category: z.string().min(2),
  location: locationSchema
});

export const otpSendSchema = z.object({
  phone: z.string().min(8).max(32)
});

export const otpVerifySchema = z.object({
  phone: z.string().min(8).max(32),
  code: z.string().regex(/^\d{6}$/)
});

export const fuelTypeSchema = z.enum([
  "PETROL",
  "DIESEL",
  "LPG",
  "CNG",
  "HYBRID",
  "ELECTRIC",
  "OTHER"
]);

export const vehicleProfileSchema = z.object({
  make: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(80),
  fuelType: fuelTypeSchema,
  licensePlateOptional: z.string().trim().min(1).max(32).optional()
});

export const accountStatusSchema = z.object({
  status: z.enum(["ACTIVE", "FLAGGED", "BANNED_CASH"])
});

export const providerWorkStatusSchema = z.object({
  status: z.enum(["OFFLINE", "ONLINE_AVAILABLE"])
});

export const providerCategoriesSchema = z.object({
  categories: z.array(z.string().min(2)).max(20)
});

export const providerVerifySchema = z.object({
  decision: z.enum(["VERIFIED", "REJECTED"])
});

export const providerRegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().min(8).max(32),
  type: z.enum(["ROADSIDE_HELPER", "PROFESSIONAL"]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  serviceRadiusKm: z.number().min(1).max(100).optional().default(15),
  categories: z.array(z.string().min(2)).max(20).optional()
});

export const requestSchema = z.object({
  category: z.string().min(2),
  description: z.string().optional(),
  location: locationSchema,
  paymentMethodId: z.string().optional(),
  customerId: z.string().uuid().optional()
});

export const acceptSchema = z.object({
  providerId: z.string().min(1),
  offerId: z.string().optional()
});

export const reserveSchema = z.object({
  requestId: z.string().min(1),
  amount: z.number().positive(),
  currency: z.literal("RSD"),
  paymentMethodId: z.string().optional()
});

export const completionSchema = z.object({
  pin: z.string().min(4).max(6),
  rating: z.number().int().min(1).max(5).optional(),
  comment: z.string().optional()
});
