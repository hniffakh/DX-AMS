import sql, { getPool } from "../config/db.js";
import { ValidationError } from "../errors/ValidationError.js";
import { NotFoundError } from "../errors/NotFoundError.js";
import { AppError } from "../errors/AppError.js";

/*
 * OPOQ: data ada di dbo.dx_ams_m_opoq_item (nama item, device, order point, order qty).
 * Stok Saat Ini TIDAK diisi manual: dihitung otomatis dari dbo.dx_ams_t_asset
 * = jumlah aset device tersebut yang Available (di Gudang, OK, bukan scrap).
 * Jadi stok otomatis berkurang saat transaksi OUT dan bertambah saat IN (OK) / Tambah Aset.
 */

// Rumus stok aktual dari transaksi aset
const STOCK_SQL = `(
  SELECT COUNT(*) FROM dbo.dx_ams_t_asset a
  WHERE a.device_id = i.device_id
    AND LTRIM(RTRIM(a.current_status)) = 'Available'
    AND ISNULL(a.scrap_flag, 0) = 0
)`;

const toInt = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new ValidationError("ID OPOQ tidak valid");
  return id;
};

const readBody = (body = {}) => {
  const itemName = typeof body.item_name === "string" ? body.item_name.trim() : "";
  if (!itemName) throw new ValidationError("Nama item wajib diisi");
  if (itemName.length > 100) throw new ValidationError("Nama item maksimal 100 karakter");

  const deviceId = Number(body.device_id);
  if (!Number.isInteger(deviceId) || deviceId <= 0) {
    throw new ValidationError("Device wajib dipilih (stok dihitung dari aset device tersebut)");
  }

  const orderPoint = toInt(body.order_point);
  const orderQty = toInt(body.order_qty);

  if (orderPoint === null || orderQty === null) {
    throw new ValidationError("Order Point dan Order Quantity harus angka bulat 0 atau lebih");
  }

  return { itemName, deviceId, orderPoint, orderQty };
};

const ensureUniqueName = async (pool, itemName, excludeId = null) => {
  const result = await pool
    .request()
    .input("item_name", sql.VarChar(100), itemName)
    .input("exclude_id", sql.Int, excludeId)
    .query(`
      SELECT TOP 1 opoq_item_id
      FROM dbo.dx_ams_m_opoq_item
      WHERE LOWER(LTRIM(RTRIM(item_name))) = LOWER(@item_name)
        AND (@exclude_id IS NULL OR opoq_item_id <> @exclude_id)
    `);

  if (result.recordset?.length) {
    throw new AppError("Nama item sudah ada di OPOQ", 409);
  }
};

const ensureDevice = async (pool, deviceId, excludeId = null) => {
  const device = await pool
    .request()
    .input("device_id", sql.Int, deviceId)
    .query("SELECT device_id FROM dbo.dx_ams_m_device WHERE device_id = @device_id");
  if (!device.recordset?.length) throw new ValidationError("Device tidak ditemukan");

  const used = await pool
    .request()
    .input("device_id", sql.Int, deviceId)
    .input("exclude_id", sql.Int, excludeId)
    .query(`
      SELECT TOP 1 item_name FROM dbo.dx_ams_m_opoq_item
      WHERE device_id = @device_id
        AND (@exclude_id IS NULL OR opoq_item_id <> @exclude_id)
    `);
  if (used.recordset?.length) {
    throw new AppError(`Device ini sudah dipakai item OPOQ "${used.recordset[0].item_name}"`, 409);
  }
};

const username = (req) => String(req.user?.username || "system").slice(0, 50);

// GET /api/opoq
export const getOpoq = async (_req, res, next) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT i.opoq_item_id, i.item_name, i.device_id, d.device_name,
             ${STOCK_SQL} AS current_stock,
             i.order_point, i.order_qty,
             i.create_by, i.create_date, i.update_by, i.update_date
      FROM dbo.dx_ams_m_opoq_item i
      LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = i.device_id
      ORDER BY i.item_name
    `);
    res.json({ success: true, data: result.recordset || [] });
  } catch (err) {
    next(err);
  }
};

// POST /api/opoq
export const createOpoq = async (req, res, next) => {
  try {
    const data = readBody(req.body);
    const pool = await getPool();
    await ensureUniqueName(pool, data.itemName);
    await ensureDevice(pool, data.deviceId);

    const tx = new sql.Transaction(pool);
    await tx.begin();

    try {
      const result = await new sql.Request(tx)
        .input("item_name", sql.VarChar(100), data.itemName)
        .input("device_id", sql.Int, data.deviceId)
        .input("order_point", sql.Int, data.orderPoint)
        .input("order_qty", sql.Int, data.orderQty)
        .input("user", sql.VarChar(50), username(req))
        .query(`
          SET NOCOUNT ON;
          DECLARE @current_stock INT = (
            SELECT COUNT(*) FROM dbo.dx_ams_t_asset
            WHERE device_id = @device_id
              AND LTRIM(RTRIM(current_status)) = 'Available'
              AND ISNULL(scrap_flag, 0) = 0
          );
          DECLARE @new_id INT;

          IF COLUMNPROPERTY(OBJECT_ID('dbo.dx_ams_m_opoq_item'), 'opoq_item_id', 'IsIdentity') = 1
          BEGIN
            INSERT INTO dbo.dx_ams_m_opoq_item
              (item_name, device_id, current_stock, order_point, order_qty, create_by, create_date)
            VALUES (@item_name, @device_id, @current_stock, @order_point, @order_qty, @user, GETDATE());
            SET @new_id = CAST(SCOPE_IDENTITY() AS INT);
          END
          ELSE
          BEGIN
            SELECT @new_id = ISNULL(MAX(opoq_item_id), 0) + 1
            FROM dbo.dx_ams_m_opoq_item WITH (TABLOCKX, HOLDLOCK);

            INSERT INTO dbo.dx_ams_m_opoq_item
              (opoq_item_id, item_name, device_id, current_stock, order_point, order_qty, create_by, create_date)
            VALUES (@new_id, @item_name, @device_id, @current_stock, @order_point, @order_qty, @user, GETDATE());
          END

          SELECT @new_id AS opoq_item_id;
        `);

      await tx.commit();
      res.json({
        success: true,
        message: "Data OPOQ berhasil ditambahkan",
        data: { opoq_item_id: result.recordset?.[0]?.opoq_item_id },
      });
    } catch (err) {
      try { await tx.rollback(); } catch { /* sudah dibatalkan */ }
      throw err;
    }
  } catch (err) {
    next(err);
  }
};

// PUT /api/opoq/:id
export const updateOpoq = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const data = readBody(req.body);
    const pool = await getPool();
    await ensureUniqueName(pool, data.itemName, id);
    await ensureDevice(pool, data.deviceId, id);

    const result = await pool
      .request()
      .input("id", sql.Int, id)
      .input("item_name", sql.VarChar(100), data.itemName)
      .input("device_id", sql.Int, data.deviceId)
      .input("order_point", sql.Int, data.orderPoint)
      .input("order_qty", sql.Int, data.orderQty)
      .input("user", sql.VarChar(50), username(req))
      .query(`
        SET NOCOUNT ON;
        UPDATE dbo.dx_ams_m_opoq_item
        SET item_name = @item_name,
            device_id = @device_id,
            current_stock = (
              SELECT COUNT(*) FROM dbo.dx_ams_t_asset
              WHERE device_id = @device_id
                AND LTRIM(RTRIM(current_status)) = 'Available'
                AND ISNULL(scrap_flag, 0) = 0
            ),
            order_point = @order_point,
            order_qty = @order_qty,
            update_by = @user,
            update_date = GETDATE()
        WHERE opoq_item_id = @id;

        SELECT @@ROWCOUNT AS affected_rows;
      `);

    if (!(result.recordset?.[0]?.affected_rows > 0)) {
      throw new NotFoundError("Data OPOQ tidak ditemukan");
    }

    res.json({ success: true, message: "Data OPOQ berhasil diperbarui" });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/opoq/:id
export const deleteOpoq = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const pool = await getPool();

    const result = await pool
      .request()
      .input("id", sql.Int, id)
      .query(`
        SET NOCOUNT ON;
        DELETE FROM dbo.dx_ams_m_opoq_item WHERE opoq_item_id = @id;
        SELECT @@ROWCOUNT AS affected_rows;
      `);

    if (!(result.recordset?.[0]?.affected_rows > 0)) {
      throw new NotFoundError("Data OPOQ tidak ditemukan");
    }

    res.json({ success: true, message: "Data OPOQ berhasil dihapus" });
  } catch (err) {
    next(err);
  }
};