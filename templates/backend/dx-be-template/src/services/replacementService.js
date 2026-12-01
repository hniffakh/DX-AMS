import sql, { getPool } from "../config/db.js";
import { NotFoundError } from "../errors/NotFoundError.js";
import { ValidationError } from "../errors/ValidationError.js";

export const DOC_STATUS = {
  OPEN: "OPEN",
  ON_PROGRESS: "ON_PROGRESS",
  CLOSE: "CLOSE",
  CANCEL: "CANCEL",
};

// Tanggal diformat di SQL agar tidak bergeser zona waktu
const fmtDate = (col, alias) => `CONVERT(VARCHAR(16), ${col}, 120) AS ${alias}`;

const reqCode = (id) => `REQ-${String(id).padStart(3, "0")}`;

const SELECT_REQUESTS = `
  SELECT
    r.request_id,
    r.asset_id,
    r.device_id,
    d.device_name,
    s.brand,
    s.spec_name,
    LTRIM(RTRIM(r.line_code)) AS line_code,
    LTRIM(RTRIM(l.line_name)) AS line_name,
    r.reason,
    r.status,
    r.requested_by,
    ${fmtDate("r.request_date", "request_date")},
    r.reviewed_by AS pic_by,
    ${fmtDate("r.review_date", "pic_date")},
    r.review_note AS pic_action
  FROM dbo.dx_ams_t_replacement_request r
  INNER JOIN dbo.dx_ams_m_device d ON d.device_id = r.device_id
  LEFT JOIN dbo.dx_ams_t_asset a ON a.asset_id = r.asset_id
  LEFT JOIN dbo.dx_ams_m_spec s ON s.spec_id = a.spec_id
  LEFT JOIN dbo.master_line l ON LTRIM(RTRIM(l.line_code)) = LTRIM(RTRIM(r.line_code))
`;

const rollback = async (tx) => {
  try {
    await tx.rollback();
  } catch {
    /* transaksi sudah dibatalkan */
  }
};

const insertHistory = (tx, h) =>
  new sql.Request(tx)
    .input("request_id", sql.Int, h.requestId ?? null)
    .input("device_id", sql.Int, h.deviceId)
    .input("action_type", sql.VarChar(20), h.actionType)
    .input("description", sql.VarChar(500), (h.description || "").slice(0, 500))
    .input("quantity", sql.Int, h.quantity ?? null)
    .input("action_by", sql.VarChar(50), h.actionBy)
    .query(`
      INSERT INTO dbo.dx_ams_t_asset_history
        (request_id, device_id, action_type, description, quantity, action_by)
      VALUES
        (@request_id, @device_id, @action_type, @description, @quantity, @action_by)
    `);

// GET
export const getReplacementOptionsService = async () => {
  const pool = await getPool();

  // Aset yang bisa diajukan (bukan scrap)
  const assets = await pool.request().query(`
    SELECT
      a.asset_id,
      a.device_id,
      d.device_name,
      s.brand,
      s.spec_name,
      LTRIM(RTRIM(a.current_status)) AS current_status,
      LTRIM(RTRIM(a.line_id)) AS line_code,
      LTRIM(RTRIM(l.line_name)) AS line_name
    FROM dbo.dx_ams_t_asset a
    LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = a.device_id
    LEFT JOIN dbo.dx_ams_m_spec s ON s.spec_id = a.spec_id
    LEFT JOIN dbo.master_line l ON LTRIM(RTRIM(l.line_code)) = LTRIM(RTRIM(a.line_id))
    WHERE ISNULL(a.scrap_flag, 0) = 0
    ORDER BY a.asset_id
  `);

  const lines = await pool.request().query(`
    SELECT LTRIM(RTRIM(line_code)) AS line_code, LTRIM(RTRIM(line_name)) AS line_name
    FROM dbo.master_line
    WHERE LTRIM(RTRIM(flag)) = 'A'
    ORDER BY line_name
  `);

  return { assets: assets.recordset || [], lines: lines.recordset || [] };
};

export const getReplacementsService = async ({ username, isAdmin }) => {
  const pool = await getPool();
  const request = pool.request();
  let where = "";

  if (!isAdmin) {
    request.input("username", sql.VarChar(50), username);
    where = "WHERE r.requested_by = @username";
  }

  const result = await request.query(`
    ${SELECT_REQUESTS}
    ${where}
    ORDER BY
      CASE r.status WHEN 'OPEN' THEN 0 WHEN 'ON_PROGRESS' THEN 1 ELSE 2 END,
      r.request_date DESC
  `);

  return result.recordset || [];
};

export const getAssetHistoryService = async ({ username, isAdmin }) => {
  const pool = await getPool();
  const request = pool.request();
  let where = "";

  if (!isAdmin) {
    request.input("username", sql.VarChar(50), username);
    where = "WHERE r.requested_by = @username";
  }

  const result = await request.query(`
    SELECT
      h.history_id, h.request_id, h.device_id, d.device_name,
      h.action_type, h.description, h.quantity, h.stock_before, h.stock_after,
      h.condition_sts,
      h.action_by, ${fmtDate("h.action_date", "action_date")},
      r.requested_by
    FROM dbo.dx_ams_t_asset_history h
    INNER JOIN dbo.dx_ams_m_device d ON d.device_id = h.device_id
    LEFT JOIN dbo.dx_ams_t_replacement_request r ON r.request_id = h.request_id
    ${where}
    ORDER BY h.action_date DESC, h.history_id DESC
  `);

  return result.recordset || [];
};

// CREATE -> OPEN (Request)
export const createReplacementService = async ({ data, username }) => {
  const assetId = String(data.asset_id || "").trim();
  const reason = String(data.reason || "").trim();
  const inputLine = String(data.line_code || "").trim() || null;

  if (!assetId) throw new ValidationError("ID asset wajib dipilih");
  if (reason.length < 3) throw new ValidationError("Reason minimal 3 karakter");

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    const assetResult = await new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), assetId)
      .query(`
        SELECT a.asset_id, a.device_id, LTRIM(RTRIM(a.line_id)) AS line_code,
               CAST(ISNULL(a.scrap_flag, 0) AS INT) AS scrap_flag, d.device_name
        FROM dbo.dx_ams_t_asset a
        LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = a.device_id
        WHERE a.asset_id = @asset_id
      `);

    const asset = assetResult.recordset?.[0];
    if (!asset) throw new NotFoundError(`Asset ${assetId} tidak ditemukan`);
    if (Number(asset.scrap_flag) === 1) {
      throw new ValidationError(`Asset ${assetId} sudah di-scrap`);
    }
    if (asset.device_id === null || asset.device_id === undefined) {
      throw new ValidationError(`Asset ${assetId} belum memiliki device`);
    }

    // Satu aset hanya boleh punya satu pengajuan aktif
    const active = await new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), assetId)
      .query(`
        SELECT TOP 1 request_id
        FROM dbo.dx_ams_t_replacement_request WITH (UPDLOCK, HOLDLOCK)
        WHERE asset_id = @asset_id AND status IN ('OPEN', 'ON_PROGRESS')
      `);

    if (active.recordset?.length) {
      throw new ValidationError(
        `Asset ${assetId} sudah memiliki pengajuan aktif (${reqCode(active.recordset[0].request_id)})`
      );
    }

    // Line: pilihan user, atau line tempat aset sedang dipakai
    const lineCode = inputLine || asset.line_code || null;
    if (lineCode) {
      const line = await new sql.Request(tx)
        .input("line_code", sql.VarChar(10), lineCode)
        .query("SELECT 1 FROM dbo.master_line WHERE LTRIM(RTRIM(line_code)) = @line_code");
      if (!line.recordset?.length) throw new ValidationError("Line tidak ditemukan");
    }

    const inserted = await new sql.Request(tx)
      .input("device_id", sql.Int, asset.device_id)
      .input("asset_id", sql.VarChar(50), assetId)
      .input("line_code", sql.VarChar(10), lineCode)
      .input("reason", sql.VarChar(500), reason.slice(0, 500))
      .input("username", sql.VarChar(50), username)
      .query(`
        INSERT INTO dbo.dx_ams_t_replacement_request
          (device_id, asset_id, line_code, quantity, reason, status, requested_by)
        OUTPUT INSERTED.request_id
        VALUES (@device_id, @asset_id, @line_code, 1, @reason, 'OPEN', @username)
      `);

    const requestId = inserted.recordset[0].request_id;

    await insertHistory(tx, {
      requestId,
      deviceId: asset.device_id,
      actionType: "REQ_OPEN",
      description: `${reqCode(requestId)} Open: ${assetId} (${asset.device_name || "device"})${lineCode ? ` di Line ${lineCode}` : ""}. Reason: ${reason}`,
      quantity: 1,
      actionBy: username,
    });

    await tx.commit();
    return { request_id: requestId, req_code: reqCode(requestId) };
  } catch (error) {
    await rollback(tx);
    throw error;
  }
};

// UBAH STATUS: ON_PROGRESS / CLOSE / CANCEL
const NEXT = {
  ON_PROGRESS: { from: ["OPEN"], history: "REQ_PROGRESS", label: "On Progress" },
  CLOSE: { from: ["OPEN", "ON_PROGRESS"], history: "REQ_CLOSE", label: "Close" },
  CANCEL: { from: ["OPEN", "ON_PROGRESS"], history: "REQ_CANCEL", label: "Cancel" },
};

export const changeReplacementStatusService = async ({ id, to, note, username, isAdmin }) => {
  const rule = NEXT[to];
  if (!rule) throw new ValidationError("Status tidak dikenal");

  const text = String(note || "").trim() || null;
  if (to === "CLOSE" && (!text || text.length < 3)) {
    throw new ValidationError("PIC action wajib diisi (minimal 3 karakter)");
  }

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    const result = await new sql.Request(tx)
      .input("id", sql.Int, id)
      .query(`
        SELECT r.request_id, r.device_id, r.asset_id, r.status, r.requested_by
        FROM dbo.dx_ams_t_replacement_request r WITH (UPDLOCK, ROWLOCK)
        WHERE r.request_id = @id
      `);

    const row = result.recordset?.[0];
    if (!row) throw new NotFoundError("Pengajuan tidak ditemukan");

    const isOwner = String(row.requested_by || "").trim() === username;

    // User biasa hanya boleh cancel pengajuannya sendiri yang masih OPEN
    if (!isAdmin) {
      if (to !== "CANCEL" || !isOwner) {
        throw new NotFoundError("Pengajuan tidak ditemukan");
      }
      if (row.status !== "OPEN") {
        throw new ValidationError("Pengajuan yang sudah dicek tidak bisa dibatalkan oleh user");
      }
    }

    if (!rule.from.includes(row.status)) {
      throw new ValidationError(
        `${reqCode(id)} berstatus ${row.status} sehingga tidak bisa diubah ke ${rule.label}`
      );
    }

    await new sql.Request(tx)
      .input("id", sql.Int, id)
      .input("status", sql.VarChar(20), to)
      .input("username", sql.VarChar(50), username)
      .input("note", sql.VarChar(500), text)
      .query(`
        UPDATE dbo.dx_ams_t_replacement_request
        SET status = @status,
            reviewed_by = @username,
            review_date = GETDATE(),
            review_note = ISNULL(@note, review_note)
        WHERE request_id = @id
      `);

    await insertHistory(tx, {
      requestId: id,
      deviceId: row.device_id,
      actionType: rule.history,
      description: `${reqCode(id)} ${rule.label}${row.asset_id ? ` (${row.asset_id})` : ""}${text ? `. PIC action: ${text}` : ""}`,
      quantity: 1,
      actionBy: username,
    });

    await tx.commit();
    return { request_id: id, status: to };
  } catch (error) {
    await rollback(tx);
    throw error;
  }
};