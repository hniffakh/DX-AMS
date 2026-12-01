import { z } from "zod";

// CREATE (OPEN)
export const createReplacementSchema = z
  .object({
    asset_id: z
      .string({ required_error: "ID asset wajib dipilih", invalid_type_error: "ID asset wajib dipilih" })
      .trim()
      .min(1, "ID asset wajib dipilih")
      .max(50, "ID asset maksimal 50 karakter"),
    line_code: z.string().trim().max(10, "Line code maksimal 10 karakter").optional().nullable(),
    reason: z
      .string({ required_error: "Reason wajib diisi", invalid_type_error: "Reason wajib diisi" })
      .trim()
      .min(3, "Reason minimal 3 karakter")
      .max(500, "Reason maksimal 500 karakter"),
  })
  .strict();

// ON PROGRESS / CANCEL (catatan opsional)
export const statusNoteSchema = z
  .object({
    note: z.string().trim().max(500, "Catatan maksimal 500 karakter").optional().nullable(),
  })
  .strict();

// CLOSE (PIC action wajib)
export const closeReplacementSchema = z
  .object({
    note: z
      .string({ required_error: "PIC action wajib diisi", invalid_type_error: "PIC action wajib diisi" })
      .trim()
      .min(3, "PIC action wajib diisi (minimal 3 karakter)")
      .max(500, "PIC action maksimal 500 karakter"),
  })
  .strict();