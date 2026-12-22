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
  categories: z.array(z.string().min(2)).max(40),
  verticalCodes: z.array(z.string().min(2).max(40)).max(20).optional()
});

export const providerVerifySchema = z.object({
  decision: z.enum(["VERIFIED", "REJECTED"])
});

export const providerRegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().min(8).max(32),
  password: z.string().min(8).max(72),
  type: z.enum(["ROADSIDE_HELPER", "PROFESSIONAL"]).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  serviceRadiusKm: z.number().min(1).max(100).optional().default(15),
  verticalCodes: z.array(z.string().min(2).max(40)).max(20).optional(),
  categories: z.array(z.string().min(2)).max(40).optional(),
  bio: z.string().trim().max(1000).optional(),
  serviceArea: z.string().trim().max(120).optional()
});

export const providerLoginSchema = z.object({
  phone: z.string().min(8).max(32),
  password: z.string().min(8).max(72)
});

export const providerProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(1000).optional(),
  avatarUrl: z
    .union([
      z.null(),
      z.string().regex(/^data:image\/(jpeg|jpg|png|webp);base64,/i, "Avatar must be an image data URL").max(500_000),
    ])
    .optional(),
  serviceArea: z.string().trim().max(120).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  serviceRadiusKm: z.number().min(1).max(100).optional(),
  categories: z.array(z.string().min(2)).max(40).optional(),
  verticalCodes: z.array(z.string().min(2).max(40)).max(20).optional()
});

const providerServiceBaseSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).optional(),
  priceRsd: z.number().positive().max(1_000_000),
  priceToRsd: z.number().positive().max(1_000_000).optional(),
  pricingModel: z.enum(["FIXED", "FROM", "RANGE"]).optional().default("FIXED"),
  includesNote: z.string().trim().max(500).optional(),
  excludesNote: z.string().trim().max(500).optional(),
  active: z.boolean().optional().default(true),
  jobTypeCode: z.string().trim().min(2).max(40).optional()
});

export const providerServiceSchema = providerServiceBaseSchema.superRefine((value, ctx) => {
  if (value.pricingModel === "RANGE") {
    if (value.priceToRsd == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Za RANGE potrebna je gornja cena", path: ["priceToRsd"] });
    } else if (value.priceToRsd < value.priceRsd) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Gornja cena mora biti ≥ donje", path: ["priceToRsd"] });
    }
  }
});

export const providerServiceUpdateSchema = providerServiceBaseSchema.partial().superRefine((value, ctx) => {
  if (value.pricingModel === "RANGE") {
    if (value.priceToRsd == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Za RANGE potrebna je gornja cena", path: ["priceToRsd"] });
    } else if (value.priceRsd != null && value.priceToRsd < value.priceRsd) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Gornja cena mora biti ≥ donje", path: ["priceToRsd"] });
    }
  }
});

export const requestSchema = z.object({
  category: z.string().min(2),
  description: z.string().optional(),
  location: locationSchema,
  paymentMethodId: z.string().optional(),
  customerId: z.string().uuid().optional(),
  providerId: z.string().uuid().optional(),
  serviceId: z.string().uuid().optional(),
  scheduledAt: z.string().datetime({ offset: true }).optional(),
  intakePhotos: z.array(z.string().min(32).max(900_000)).min(1).max(3).optional(),
  intakeAnswers: z.record(z.string(), z.string().trim().max(500)).optional()
});

export const quoteRevisionSchema = z.object({
  proposedAmount: z.coerce.number().positive().max(1_000_000),
  reason: z.string().trim().min(1).max(500),
});

export const quoteRevisionDecisionSchema = z.object({
  decision: z.enum(["accept", "decline"])
});

export const providerSubscriptionSchema = z.object({
  plan: z.enum(["FREE_CREDITS", "PRO_MONTHLY", "ZONE_PARTNER"]),
  activeTo: z.string().datetime({ offset: true }).optional(),
  paymentMethod: z.enum(["CARD", "IPS", "BANK_TRANSFER"]).optional(),
  zoneCode: z.string().trim().max(100).optional()
});

export const availabilityWindowSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startMinutes: z.number().int().min(0).max(24 * 60 - 1),
  endMinutes: z.number().int().min(1).max(24 * 60)
}).refine((value) => value.startMinutes < value.endMinutes, {
  message: "startMinutes must be before endMinutes"
});

export const providerAvailabilitySchema = z.object({
  windows: z.array(availabilityWindowSchema).max(21)
});

export const rescheduleSchema = z.object({
  scheduledAt: z.string().datetime()
});

export const acceptSchema = z.object({
  providerId: z.string().min(1).optional(),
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

export const ratingSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional()
});
