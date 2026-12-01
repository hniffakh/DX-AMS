import sql, { getPool } from "../config/db.js";

const SELECT_USER = `
  SELECT TOP 1
    RTRIM(username) AS username,
    password,
    name,
    short_name,
    email,
    npk,
    department,
    RTRIM(company_code) AS company_code,
    RTRIM(plant_code) AS plant_code,
    RTRIM(bu_code) AS bu_code,
    LTRIM(RTRIM(role)) AS role
  FROM dbo.master_login
`;

export const findUserByUsername = async (username) => {
  const name = String(username || "").trim();
  if (!name || name.length > 10) return null;

  const pool = await getPool();

  const result = await pool
    .request()
    .input("username", sql.VarChar(10), name)
    .query(`
      ${SELECT_USER}
      WHERE RTRIM(username) = @username
    `);

  return result.recordset[0] || null;
};

export const findUserById = async (id) => findUserByUsername(id);

export const findUserByNpk = async (npk) => {
  const pool = await getPool();

  const result = await pool
    .request()
    .input("npk", sql.Int, npk)
    .query(`
      ${SELECT_USER}
      WHERE npk = @npk
    `);

  return result.recordset[0] || null;
};

export const insertUser = async ({ npk, username, passwordHash, department }) => {
  const pool = await getPool();

  const result = await pool
    .request()
    .input("npk", sql.Int, npk)
    .input("username", sql.VarChar(10), username)
    .input("password", sql.VarChar(2000), passwordHash)
    .input("department", sql.VarChar(100), department)
    .input("name", sql.VarChar(500), username)
    .input("short_name", sql.VarChar(50), username.slice(0, 50))
    .input("role", sql.VarChar(20), "user")
    .query(`
      INSERT INTO dbo.master_login
        (username, password, name, short_name, email,
         company_code, plant_code, bu_code,
         npk, department, role, create_by, create_update)
      OUTPUT
        INSERTED.npk,
        RTRIM(INSERTED.username) AS username,
        INSERTED.department,
        INSERTED.role
      VALUES
        (@username, @password, @name, @short_name, '',
         '', '', '',
         @npk, @department, @role, @username, GETDATE())
    `);

  return result.recordset[0];
};