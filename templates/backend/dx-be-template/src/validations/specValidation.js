import { z } from "zod";

// DEVICE VALIDATION
const deviceIdSchema = z
  .number({
    required_error: "Device wajib dipilih",
    invalid_type_error: "Device wajib dipilih",
  })
  .int("Device tidak valid")
  .positive("Device wajib dipilih");

// BRAND (MERK) VALIDATION
const brandSchema = z
  .string({
    required_error: "Merk wajib diisi",
    invalid_type_error: "Merk harus berupa teks",
  })
  .trim()
  .min(1, "Merk wajib diisi")
  .max(50, "Merk maksimal 50 karakter");

// SPEC NAME VALIDATION
const specNameSchema = z
  .string({
    required_error: "Nama spesifikasi wajib diisi",
    invalid_type_error: "Nama spesifikasi harus berupa teks",
  })
  .trim()
  .min(1, "Nama spesifikasi wajib diisi");

// LIFETIME (TAHUN) VALIDATION
const lifetimeYearSchema = z
  .number({
    required_error: "Lifetime wajib diisi",
    invalid_type_error: "Lifetime harus berupa angka (tahun)",
  })
  .int("Lifetime harus angka bulat (tahun)")
  .min(1, "Lifetime minimal 1 tahun")
  .max(50, "Lifetime maksimal 50 tahun");

// OP (ORDER POINT) & OQ (ORDER QTY) VALIDATION
const qtySchema = (label) =>
  z
    .number({
      required_error: `${label} wajib diisi`,
      invalid_type_error: `${label} harus berupa angka`,
    })
    .int(`${label} harus angka bulat`)
    .min(0, `${label} tidak boleh minus`);

// ACTIVE FLAG VALIDATION
const activeFlagSchema = z.union([
  z.literal(0),
  z.literal(1),
], {
  errorMap: () => ({
    message: "Status spesifikasi hanya boleh 0 (Inactive) atau 1 (Active)",
  }),
});

// CREATE SPEC
export const createSpecSchema = z
  .object({
    device_id: deviceIdSchema,
    brand: brandSchema,
    spec_name: specNameSchema,
    lifetime_year: lifetimeYearSchema,
    order_point: qtySchema("OP (Order Point)"),
    order_qty: qtySchema("OQ (Order Qty)"),
    active_flag: activeFlagSchema.optional().default(1),
  })
  .strict();

// UPDATE SPEC
export const updateSpecSchema = z
  .object({
    device_id: deviceIdSchema,
    brand: brandSchema,
    spec_name: specNameSchema,
    lifetime_year: lifetimeYearSchema,
    order_point: qtySchema("OP (Order Point)"),
    order_qty: qtySchema("OQ (Order Qty)"),
    active_flag: activeFlagSchema,
  })
  .strict();