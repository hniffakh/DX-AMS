import bcrypt from "bcryptjs";
import crypto from "crypto";
import { findUserByUsername, findUserByNpk, insertUser } from "../models/userModel.js";
import { UnauthorizedError } from "../errors/UnauthorizedError.js";
import { signToken } from "../utils/jwt.js";
import { AUTH_MESSAGES } from "../constants/authConstants.js";

/*
 * Login & register memakai tabel dbo.master_login.
 */

// Password di master_login bisa berupa hash bcrypt ($2a$ / $2b$ / $2y$) atau teks biasa
const isBcryptHash = (value) => /^\$2[aby]\$\d{2}\$/.test(value);

const safeEqual = (a, b) => {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const checkPassword = async (plain, stored) => {
  const value = String(stored || "");
  if (!value) return false;
  if (isBcryptHash(value)) return bcrypt.compare(plain, value);
  return safeEqual(plain, value.trimEnd());
};

/**
 * Login
 * @returns {Promise<{ token: string, user: object }>}
 */
export const loginService = async ({ username, password }) => {
  const user = await findUserByUsername(username);

  if (!user) {
    throw new UnauthorizedError(AUTH_MESSAGES.INVALID_CREDENTIALS);
  }

  const isPasswordValid = await checkPassword(password, user.password);

  if (!isPasswordValid) {
    throw new UnauthorizedError(AUTH_MESSAGES.INVALID_CREDENTIALS);
  }

  const role = String(user.role || "user").trim().toLowerCase();

  // Buat JWT token (id = username, karena master_login tidak punya kolom id)
  const token = signToken({
    id: user.username,
    username: user.username,
    role,
  });

  return {
    token,
    user: {
      id: user.username,
      username: user.username,
      name: user.name,
      role,
      npk: user.npk,
      department: user.department || user.bu_code,
    },
  };
};

const fail = (status, message) => Object.assign(new Error(message), { status });

/* Register: form NPK, Username, Department, Password -> tabel master_login (role "user").*/
export const registerService = async (body) => {
  const npkText = String(body.npk ?? "").trim();
  const username = String(body.username ?? "").trim();
  const department = String(body.department ?? "").trim();
  const password = String(body.password ?? "");

  if (!/^\d{1,9}$/.test(npkText)) {
    throw fail(400, "NPK harus berupa angka (maksimal 9 digit)");
  }
  if (username.length < 3 || username.length > 10) {
    throw fail(400, "Username harus 3 sampai 10 karakter");
  }
  if (!/^[A-Za-z0-9._-]+$/.test(username)) {
    throw fail(400, "Username hanya boleh huruf, angka, titik, garis bawah, dan strip");
  }
  if (!department || department.length > 100) {
    throw fail(400, "Department wajib diisi (maksimal 100 karakter)");
  }
  if (password.length < 8 || password.length > 72) {
    throw fail(400, "Password harus 8 sampai 72 karakter");
  }

  const npk = Number(npkText);

  if (await findUserByNpk(npk)) throw fail(409, "NPK sudah terdaftar");
  if (await findUserByUsername(username)) throw fail(409, "Username sudah dipakai");

  const passwordHash = await bcrypt.hash(password, 10);
  return insertUser({ npk, username, passwordHash, department });
};