import { findAllSpecs, findSpecById, findDeviceById, findDuplicateSpec, insertSpec, updateSpec, deactivateSpec} from "../models/specModel.js";
import { ValidationError } from "../errors/ValidationError.js";
import { NotFoundError } from "../errors/NotFoundError.js";
import { AppError } from "../errors/AppError.js";

// VALIDATE SPEC ID
const validateSpecId = (specId) => {
  const id = Number(specId);

  if (!Number.isInteger(id) || id <= 0) {
    throw new ValidationError(
      "Spec ID tidak valid"
    );
  }

  return id;
};

// VALIDATE SPEC NAME
const validateSpecName = (specName) => {
  if (
    typeof specName !== "string" ||
    !specName.trim()
  ) {
    throw new ValidationError(
      "Nama spesifikasi wajib diisi"
    );
  }

  return specName.trim();
};

// VALIDATE DEVICE (harus ada di tabel device)
const validateDevice = async (deviceId) => {
  const id = Number(deviceId);

  if (!Number.isInteger(id) || id <= 0) {
    throw new ValidationError("Device wajib dipilih");
  }

  const device = await findDeviceById(id);

  if (!device) {
    throw new ValidationError("Device tidak ditemukan");
  }

  return id;
};

// VALIDATE BRAND (MERK)
const validateBrand = (brand) => {
  if (typeof brand !== "string" || !brand.trim()) {
    throw new ValidationError("Merk wajib diisi");
  }

  if (brand.trim().length > 50) {
    throw new ValidationError("Merk maksimal 50 karakter");
  }

  return brand.trim();
};

// VALIDATE LIFETIME (TAHUN)
const validateLifetimeYear = (value) => {
  const year = Number(value);

  if (!Number.isInteger(year) || year < 1 || year > 50) {
    throw new ValidationError("Lifetime harus angka 1 sampai 50 tahun");
  }

  return year;
};

// VALIDATE OP / OQ
const validateQty = (value, label) => {
  const qty = Number(value);

  if (!Number.isInteger(qty) || qty < 0) {
    throw new ValidationError(`${label} harus angka bulat 0 atau lebih`);
  }

  return qty;
};

// VALIDATE ACTIVE FLAG
const validateActiveFlag = (activeFlag) => {
  if (
    activeFlag !== 0 &&
    activeFlag !== 1
  ) {
    throw new ValidationError(
      "Status spesifikasi hanya boleh 0 (Inactive) atau 1 (Active)"
    );
  }

  return activeFlag;
};

// GET ALL SPECS
export const getAllSpecsService = async () => {
  return await findAllSpecs();
};

// GET SPEC BY ID
export const getSpecByIdService = async (specId) => {
  const id = validateSpecId(specId);

  const spec = await findSpecById(id);

  if (!spec) {
    throw new NotFoundError(
      "Spesifikasi tidak ditemukan"
    );
  }

  return spec;
};

// CREATE SPEC
export const createSpecService = async ({
  deviceId,
  brand,
  specName,
  lifetimeYear,
  orderPoint,
  orderQty,
  activeFlag = 1,
  username,
}) => {
  const name = validateSpecName(specName);
  const merk = validateBrand(brand);

  const years = validateLifetimeYear(lifetimeYear);
  const op = validateQty(orderPoint, "OP (Order Point)");
  const oq = validateQty(orderQty, "OQ (Order Qty)");

  const status = validateActiveFlag(activeFlag);

  if (!username) {
    throw new AppError(
      "Informasi user tidak ditemukan",
      401
    );
  }

  const devId = await validateDevice(deviceId);

  // Check duplicate: device + merk + tipe yang sama
  const existingSpec = await findDuplicateSpec({
    deviceId: devId,
    brand: merk,
    specName: name,
  });

  if (existingSpec) {
    throw new AppError(
      "Spesifikasi dengan device, merk, dan tipe yang sama sudah terdaftar",
      409
    );
  }

  // Insert specification
  const spec = await insertSpec({
    deviceId: devId,
    brand: merk,
    specName: name,
    lifetimeYear: years,
    orderPoint: op,
    orderQty: oq,
    activeFlag: status,
    username,
  });

  return spec;
};

// UPDATE SPEC
export const updateSpecService = async ({
  specId,
  deviceId,
  brand,
  specName,
  lifetimeYear,
  orderPoint,
  orderQty,
  activeFlag,
  username,
}) => {
  const id = validateSpecId(specId);

  const name = validateSpecName(specName);
  const merk = validateBrand(brand);

  const years = validateLifetimeYear(lifetimeYear);
  const op = validateQty(orderPoint, "OP (Order Point)");
  const oq = validateQty(orderQty, "OQ (Order Qty)");

  const status = validateActiveFlag(activeFlag);

  if (!username) {
    throw new AppError(
      "Informasi user tidak ditemukan",
      401
    );
  }

  // Check specification existence
  const existingSpec = await findSpecById(id);

  if (!existingSpec) {
    throw new NotFoundError(
      "Spesifikasi tidak ditemukan"
    );
  }

  const devId = await validateDevice(deviceId);

  // Check duplicate: device + merk + tipe yang sama
  const duplicateSpec = await findDuplicateSpec({
    deviceId: devId,
    brand: merk,
    specName: name,
    excludeId: id,
  });

  if (duplicateSpec) {
    throw new AppError(
      "Spesifikasi dengan device, merk, dan tipe yang sama sudah terdaftar",
      409
    );
  }

  // Update specification
  const updated = await updateSpec({
    specId: id,
    deviceId: devId,
    brand: merk,
    specName: name,
    lifetimeYear: years,
    orderPoint: op,
    orderQty: oq,
    activeFlag: status,
    username,
  });

  if (!updated) {
    throw new NotFoundError(
      "Spesifikasi gagal diperbarui"
    );
  }

  return await findSpecById(id);
};

// DELETE SPEC
export const deleteSpecService = async ({
  specId,
  username,
}) => {
  const id = validateSpecId(specId);

  if (!username) {
    throw new AppError(
      "Informasi user tidak ditemukan",
      401
    );
  }

  // Check specification existence
  const existingSpec = await findSpecById(id);

  if (!existingSpec) {
    throw new NotFoundError(
      "Spesifikasi tidak ditemukan"
    );
  }

  // Check current status
  if (Number(existingSpec.active_flag) === 0) {
    throw new AppError(
      "Spesifikasi sudah berstatus Inactive",
      409
    );
  }

  // Deactivate specification
  const deleted = await deactivateSpec({
    specId: id,
    username,
  });

  if (!deleted) {
    throw new AppError(
      "Spesifikasi gagal dinonaktifkan",
      409
    );
  }

  return {
    spec_id: id,
    spec_name: existingSpec.spec_name,
    lifetime_year: existingSpec.lifetime_year,
    active_flag: 0,
  };
};