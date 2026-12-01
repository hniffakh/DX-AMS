const TRIM_FIELDS = ["brand", "spec_name"];
const NUMBER_FIELDS = ["device_id", "lifetime_year", "order_point", "order_qty"];

export const sanitizeSpecInput = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return input;
  }

  const result = { ...input };

  // Rapikan spasi, hanya untuk field yang memang dikirim
  for (const key of TRIM_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(result, key) && typeof result[key] === "string") {
      result[key] = result[key].trim();
    }
  }

  // Angka dari form bisa berupa teks, ubah jadi number
  for (const key of NUMBER_FIELDS) {
    if (typeof result[key] === "string" && /^\d+$/.test(result[key].trim())) {
      result[key] = Number(result[key].trim());
    }
  }

  return result;
};