import { ProductStatus } from "@prisma/client";
import { z } from "zod";

const optionalUrl = z
  .string()
  .trim()
  .url()
  .optional()
  .or(z.literal("").transform(() => undefined));

const optionalString = z
  .string()
  .trim()
  .optional()
  .or(z.literal("").transform(() => undefined));

const optionalPrice = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => {
    if (value === undefined || value === "") return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error("Price must be a positive number.");
    }
    return parsed.toFixed(2);
  });

export const productCreateSchema = z.object({
  name: z.string().trim().min(1),
  url: z.string().trim().url(),
  source: z.string().trim().min(1),
  retailer: optionalString,
  sku: optionalString,
  price: optionalPrice,
  imageUrl: optionalUrl,
  status: z.nativeEnum(ProductStatus).optional(),
  watchCount: z.coerce.number().int().min(0).optional(),
  alertsEnabled: z.coerce.boolean().optional(),
  isHot: z.coerce.boolean().optional(),
  isNewRelease: z.coerce.boolean().optional(),
  monitorIntervalMinutes: z.coerce.number().int().min(15).optional()
});

export const productPatchSchema = productCreateSchema.partial();
