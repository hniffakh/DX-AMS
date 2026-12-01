import sql, { getPool } from "../config/db.js";
import { NotFoundError } from "../errors/NotFoundError.js";
import { ValidationError } from "../errors/ValidationError.js";

export const ASSET_STATUS = {
  AVAILABLE: "Available",
  IN_USE: "In Use",
  BROKEN: "Rusak",
  SCRAP: "Scrap",
  REPAIR: "Repair",
};

const norm = (v) => String(v || "").trim().toLowerCase();

const rollback = async (tx) => {
  try {
    await tx.rollback();
  } catch {
    
  }
};

// GET
export const getAssetsService = async () => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT
      a.asset_id,
      a.device_id,
      d.device_name,
      LTRIM(RTRIM(a.current_status)) AS current_status,
      LTRIM(RTRIM(a.line_id)) AS line_code,
      LTRIM(RTRIM(l.line_name)) AS line_name,
      CONVERT(VARCHAR(16), a.registration_date, 120) AS registration_date,
      a.spec_id,
      s.brand,
      s.spec_name,
      a.serial_number,
      a.fu_code,
      a.helpdesk_no,
      a.surat_jalan_no,
      a.po_no,
      a.pr_no,
      a.rfi_no,
      a.remarks,
      CAST(ISNULL(a.scrap_flag, 0) AS INT) AS scrap_flag,
      CONVERT(VARCHAR(10), a.scrap_date, 23) AS scrap_date,
      a.scrap_reason,
      CAST(ISNULL(a.repair_flag, 0) AS INT) AS repair_flag,
      CONVERT(VARCHAR(10), a.repair_date, 23) AS repair_date,
      a.repair_note,
      a.update_by,
      CONVERT(VARCHAR(16), a.update_date, 120) AS update_date
    FROM dbo.dx_ams_t_asset a
    LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = a.device_id
    LEFT JOIN dbo.dx_ams_m_spec s ON s.spec_id = a.spec_id
    LEFT JOIN dbo.master_line l ON LTRIM(RTRIM(l.line_code)) = LTRIM(RTRIM(a.line_id))
    ORDER BY a.asset_id
  `);
  return result.recordset || [];
};

export const getAssetTransactionOptionsService = async () => {
  const pool = await getPool();
  const lines = await pool.request().query(`
    SELECT LTRIM(RTRIM(line_code)) AS line_code, LTRIM(RTRIM(line_name)) AS line_name
    FROM dbo.master_line
    WHERE LTRIM(RTRIM(flag)) = 'A'
    ORDER BY line_name
  `);
  const specs = await pool.request().query(`
    SELECT spec_id, device_id, brand, spec_name, active_flag
    FROM dbo.dx_ams_m_spec
    ORDER BY brand, spec_name
  `);
  const devices = await pool.request().query(`
    SELECT device_id, LTRIM(RTRIM(device_name)) AS device_name
    FROM dbo.dx_ams_m_device
    ORDER BY device_name
  `);
  return {
    lines: lines.recordset || [],
    specs: specs.recordset || [],
    devices: devices.recordset || [],
  };
};

const MAX_ADD = 100;

export const createAssetsManualService = async ({ data = {}, username }) => {
  const user = String(username || "system").slice(0, 50);

  const deviceId = Number(data.device_id);
  if (!Number.isInteger(deviceId) || deviceId <= 0) {
    throw new ValidationError("Device wajib dipilih");
  }

  let specId = null;
  if (data.spec_id !== null && data.spec_id !== undefined && data.spec_id !== "") {
    specId = Number(data.spec_id);
    if (!Number.isInteger(specId) || specId <= 0) throw new ValidationError("Merk / tipe tidak valid");
  }

  const serials = (Array.isArray(data.serial_numbers) ? data.serial_numbers : [])
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);
  if (serials.some((v) => v.length > 100)) throw new ValidationError("Serial Number maksimal 100 karakter");
  const dupInput = serials.find((v, i) => serials.findIndex((x) => norm(x) === norm(v)) !== i);
  if (dupInput) throw new ValidationError(`SN "${dupInput}" ter-input lebih dari sekali`);

  const qty = serials.length || Number(data.quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_ADD) {
    throw new ValidationError(`Jumlah unit harus 1 sampai ${MAX_ADD}`);
  }

  const values = {};
  for (const f of DETAIL_FIELDS) {
    if (f.key === "serial_number") continue;
    const text = String(data[f.key] ?? "").trim();
    if (text.length > f.max) throw new ValidationError(`${f.label} maksimal ${f.max} karakter`);
    values[f.key] = text || null;
  }

  const regDate = String(data.registration_date || "").trim() || null;
  if (regDate && !/^\d{4}-\d{2}-\d{2}$/.test(regDate)) {
    throw new ValidationError("Format tanggal harus YYYY-MM-DD");
  }

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    const deviceResult = await new sql.Request(tx)
      .input("device_id", sql.Int, deviceId)
      .query("SELECT device_id, LTRIM(RTRIM(device_name)) AS device_name FROM dbo.dx_ams_m_device WHERE device_id = @device_id");
    const device = deviceResult.recordset?.[0];
    if (!device) throw new ValidationError("Device tidak ditemukan");

    if (specId !== null) {
      const specResult = await new sql.Request(tx)
        .input("spec_id", sql.Int, specId)
        .query("SELECT spec_id, device_id FROM dbo.dx_ams_m_spec WHERE spec_id = @spec_id");
      const spec = specResult.recordset?.[0];
      if (!spec) throw new ValidationError("Merk / tipe tidak ditemukan");
      if (spec.device_id !== null && spec.device_id !== undefined && Number(spec.device_id) !== deviceId) {
        throw new ValidationError("Merk / tipe tidak sesuai dengan device yang dipilih");
      }
    }

    for (const sn of serials) {
      const exist = await new sql.Request(tx)
        .input("sn", sql.VarChar(100), sn)
        .query(`
          SELECT TOP 1 asset_id FROM dbo.dx_ams_t_asset
          WHERE LOWER(LTRIM(RTRIM(serial_number))) = LOWER(@sn)
        `);
      if (exist.recordset?.length) {
        throw new ValidationError(`SN "${sn}" sudah terdaftar di aset ${exist.recordset[0].asset_id}`);
      }
    }

    const prefix = `DV${String(deviceId).padStart(4, "0")}-`;
    const lastResult = await new sql.Request(tx)
      .input("prefix", sql.VarChar(20), prefix)
      .query(`
        SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(asset_id, LEN(@prefix) + 1, 10) AS INT)), 0) AS last_no
        FROM dbo.dx_ams_t_asset WITH (UPDLOCK, HOLDLOCK)
        WHERE asset_id LIKE @prefix + '%'
      `);
    let lastNo = Number(lastResult.recordset?.[0]?.last_no) || 0;

    const created = [];
    for (let i = 0; i < qty; i += 1) {
      lastNo += 1;
      const assetId = `${prefix}${String(lastNo).padStart(5, "0")}`;
      const sn = serials[i] || null;

      const request = new sql.Request(tx)
        .input("asset_id", sql.VarChar(50), assetId)
        .input("device_id", sql.Int, deviceId)
        .input("spec_id", sql.Int, specId)
        .input("status", sql.VarChar(50), ASSET_STATUS.AVAILABLE)
        .input("reg_date", sql.VarChar(10), regDate)
        .input("serial_number", sql.VarChar(100), sn)
        .input("user", sql.VarChar(50), user);
      for (const f of DETAIL_FIELDS) {
        if (f.key !== "serial_number") request.input(f.key, sql.VarChar(f.max), values[f.key]);
      }

      await request.query(`
        INSERT INTO dbo.dx_ams_t_asset
          (asset_id, device_id, spec_id, category_id, line_id, current_status, qr_code,
           registration_date, serial_number, fu_code, helpdesk_no, surat_jalan_no,
           po_no, pr_no, rfi_no, remarks, scrap_flag, repair_flag, create_by, create_date)
        VALUES
          (@asset_id, @device_id, @spec_id,
           (SELECT TOP 1 category_id FROM dbo.dx_ams_t_asset
            WHERE device_id = @device_id AND category_id IS NOT NULL),
           NULL, @status, @asset_id,
           CASE WHEN @reg_date IS NULL THEN GETDATE() ELSE CONVERT(DATE, @reg_date, 23) END,
           @serial_number, @fu_code, @helpdesk_no, @surat_jalan_no,
           @po_no, @pr_no, @rfi_no, @remarks, 0, 0, @user, GETDATE())
      `);

      const description =
        `Aset baru ${assetId} (${device.device_name}) masuk Gudang dari supplier` +
        `${sn ? `, SN ${sn}` : ""}${values.po_no ? `, PO ${values.po_no}` : ""}` +
        `${values.surat_jalan_no ? `, SJ ${values.surat_jalan_no}` : ""}`;

      await new sql.Request(tx)
        .input("device_id", sql.Int, deviceId)
        .input("action_type", sql.VarChar(20), "ASSET_ADD")
        .input("description", sql.VarChar(500), description.slice(0, 500))
        .input("action_by", sql.VarChar(50), user)
        .query(`
          INSERT INTO dbo.dx_ams_t_asset_history
            (request_id, device_id, action_type, description, quantity, condition_sts, action_by)
          VALUES (NULL, @device_id, @action_type, @description, 1, 'OK', @action_by)
        `);

      created.push(assetId);
    }

    await tx.commit();
    return { count: created.length, asset_ids: created };
  } catch (error) {
    await rollback(tx);
    throw error;
  }
};

// CREATE TRANSACTION (IN / OUT)
export const createAssetTransactionService = async ({
  assetId,
  transType,
  lineCode,
  condition,
  remarks,
  username,
}) => {
  const id = String(assetId || "").trim();
  const type = String(transType || "").trim().toUpperCase();
  const note = remarks ? String(remarks).trim().slice(0, 300) : "";
  const user = String(username || "system").slice(0, 50);

  if (!id) throw new ValidationError("Aset wajib dipilih");
  if (!["IN", "OUT"].includes(type)) {
    throw new ValidationError("Jenis transaksi harus IN atau OUT");
  }

  const line = type === "OUT" ? String(lineCode || "").trim() : null;
  if (type === "OUT" && !line) throw new ValidationError("Line tujuan wajib dipilih");

  let cond = type === "IN" ? String(condition || "").trim().toUpperCase() : null;

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    const assetResult = await new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), id)
      .query(`
        SELECT a.asset_id, a.device_id, LTRIM(RTRIM(a.current_status)) AS current_status,
               LTRIM(RTRIM(a.line_id)) AS line_code,
               CAST(ISNULL(a.scrap_flag, 0) AS INT) AS scrap_flag, d.device_name
        FROM dbo.dx_ams_t_asset a WITH (UPDLOCK, ROWLOCK)
        LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = a.device_id
        WHERE a.asset_id = @asset_id
      `);

    const asset = assetResult.recordset?.[0];
    if (!asset) throw new NotFoundError("Aset tidak ditemukan");

    const current = norm(asset.current_status);
    const isScrap = Number(asset.scrap_flag) === 1 || current === norm(ASSET_STATUS.SCRAP);
    const isBroken = !isScrap && current === norm(ASSET_STATUS.BROKEN);
    let newStatus;
    let lineName = null;

    if (isScrap) cond = "NG";
    if (type === "IN" && !["OK", "NG"].includes(cond)) {
      throw new ValidationError("Kondisi aset harus OK atau NG");
    }

    if (type === "OUT" && isScrap) {
      if (asset.line_code) {
        throw new ValidationError(
          `Aset scrap ${id} sedang berada di ${asset.line_code}. Lakukan IN dulu sebelum OUT lagi.`
        );
      }
      newStatus = ASSET_STATUS.SCRAP;
    } else if (type === "IN" && isScrap) {
      if (!asset.line_code) {
        throw new ValidationError(`Aset scrap ${id} sudah berada di Gudang.`);
      }
      newStatus = ASSET_STATUS.SCRAP;
    } else if (type === "OUT" && isBroken) {
      if (asset.line_code) {
        throw new ValidationError(
          `Aset rusak ${id} sedang berada di ${asset.line_code}. Lakukan IN dulu sebelum OUT lagi.`
        );
      }
      newStatus = ASSET_STATUS.BROKEN;
    } else if (type === "IN" && isBroken) {
      if (!asset.line_code) {
        throw new ValidationError(`Aset rusak ${id} sudah berada di Gudang.`);
      }
      newStatus = cond === "OK" ? ASSET_STATUS.AVAILABLE : ASSET_STATUS.BROKEN;
    } else if (type === "OUT") {
      if (current !== norm(ASSET_STATUS.AVAILABLE)) {
        throw new ValidationError(
          `Aset ${id} tidak bisa di-OUT karena statusnya "${asset.current_status}". Hanya aset Available yang bisa di-OUT.`
        );
      }

      const lineResult = await new sql.Request(tx)
        .input("line_code", sql.VarChar(10), line)
        .query(`
          SELECT LTRIM(RTRIM(line_name)) AS line_name
          FROM dbo.master_line
          WHERE LTRIM(RTRIM(line_code)) = @line_code
        `);
      if (!lineResult.recordset?.length) throw new ValidationError("Line tidak ditemukan");

      lineName = lineResult.recordset[0].line_name;
      newStatus = ASSET_STATUS.IN_USE;
    } else if (type === "IN") {
      if (current !== norm(ASSET_STATUS.IN_USE)) {
        throw new ValidationError(
          `Aset ${id} tidak bisa di-IN karena statusnya "${asset.current_status}". Hanya aset In Use yang bisa di-IN.`
        );
      }
      newStatus = cond === "OK" ? ASSET_STATUS.AVAILABLE : ASSET_STATUS.BROKEN;
    }

    if (type === "OUT" && (isScrap || isBroken)) {
      const lineResult = await new sql.Request(tx)
        .input("line_code", sql.VarChar(10), line)
        .query(`
          SELECT LTRIM(RTRIM(line_name)) AS line_name
          FROM dbo.master_line
          WHERE LTRIM(RTRIM(line_code)) = @line_code
        `);
      if (!lineResult.recordset?.length) throw new ValidationError("Line tidak ditemukan");
      lineName = lineResult.recordset[0].line_name;
    }

    const updated = await new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), id)
      .input("status", sql.VarChar(50), newStatus)
      .input("line_code", sql.VarChar(10), type === "OUT" ? line : null)
      .input("user", sql.VarChar(50), user)
      .query(`
        UPDATE dbo.dx_ams_t_asset
        SET current_status = @status,
            line_id = @line_code,
            update_by = @user,
            update_date = GETDATE()
        OUTPUT INSERTED.asset_id
        WHERE asset_id = @asset_id
      `);

    if (!updated.recordset?.length) throw new NotFoundError("Aset gagal diperbarui");

    if (asset.device_id !== null && asset.device_id !== undefined) {
      const deviceName = asset.device_name || "device";
      const scrapTag = isScrap ? " [Scrap]" : isBroken ? " [Rusak]" : "";
      const description =
        type === "OUT"
          ? `OUT${scrapTag} ${id} (${deviceName}) ke Line ${lineName} (${line})`
          : `IN${scrapTag} ${id} (${deviceName}) kembali ke Gudang, kondisi ${cond}${cond === "NG" && !isScrap ? " (Rusak)" : ""}`;

      await new sql.Request(tx)
        .input("device_id", sql.Int, asset.device_id)
        .input("action_type", sql.VarChar(20), type === "OUT" ? "ASSET_OUT" : "ASSET_IN")
        .input("description", sql.VarChar(500), `${description}${note ? `. Catatan: ${note}` : ""}`.slice(0, 500))
        .input("condition_sts", sql.VarChar(2), isScrap ? "NG" : type === "OUT" ? (isBroken ? "NG" : "OK") : cond)
        .input("action_by", sql.VarChar(50), user)
        .query(`
          INSERT INTO dbo.dx_ams_t_asset_history
            (request_id, device_id, action_type, description, quantity, condition_sts, action_by)
          VALUES (NULL, @device_id, @action_type, @description, 1, @condition_sts, @action_by)
        `);
    }

    await tx.commit();

    return {
      asset_id: id,
      previous_status: asset.current_status,
      new_status: newStatus,
    };
  } catch (error) {
    await rollback(tx);
    throw error;
  }
};

// UPDATE DETAIL ASET (merk/tipe, SN, FU, PO, PR, dll)
const DETAIL_FIELDS = [
  { key: "serial_number", label: "Serial Number", max: 100 },
  { key: "fu_code", label: "FU Code", max: 50 },
  { key: "helpdesk_no", label: "Helpdesk No", max: 50 },
  { key: "surat_jalan_no", label: "Surat Jalan", max: 50 },
  { key: "po_no", label: "PO", max: 50 },
  { key: "pr_no", label: "PR", max: 50 },
  { key: "rfi_no", label: "RFI", max: 50 },
  { key: "remarks", label: "Remark", max: 500 },
];

export const updateAssetDetailService = async ({ assetId, data = {}, username }) => {
  const id = String(assetId || "").trim();
  if (!id) throw new ValidationError("Asset ID tidak valid");
  const user = String(username || "system").slice(0, 50);

  const values = {};
  for (const f of DETAIL_FIELDS) {
    const raw = data[f.key];
    const text = raw === null || raw === undefined ? "" : String(raw).trim();
    if (text.length > f.max) {
      throw new ValidationError(`${f.label} maksimal ${f.max} karakter`);
    }
    values[f.key] = text || null;
  }

  let specId = null;
  if (data.spec_id !== null && data.spec_id !== undefined && data.spec_id !== "") {
    specId = Number(data.spec_id);
    if (!Number.isInteger(specId) || specId <= 0) {
      throw new ValidationError("Merk / tipe tidak valid");
    }
  }

  const scrap = data.scrap_flag === true || data.scrap_flag === 1 || data.scrap_flag === "1";
  let scrapDate = null;
  let scrapReason = null;
  if (scrap) {
    scrapDate = String(data.scrap_date || "").trim() || null;
    if (scrapDate && !/^\d{4}-\d{2}-\d{2}$/.test(scrapDate)) {
      throw new ValidationError("Format tanggal scrap harus YYYY-MM-DD");
    }
    scrapReason = String(data.scrap_reason || "").trim() || null;
    if (scrapReason && scrapReason.length > 300) {
      throw new ValidationError("Alasan scrap maksimal 300 karakter");
    }
  }

  const hasRepair = Object.prototype.hasOwnProperty.call(data, "repair_flag");
  const repair = data.repair_flag === true || data.repair_flag === 1 || data.repair_flag === "1";
  let repairDate = null;
  let repairNote = null;
  if (hasRepair && repair) {
    repairDate = String(data.repair_date || "").trim() || null;
    if (repairDate && !/^\d{4}-\d{2}-\d{2}$/.test(repairDate)) {
      throw new ValidationError("Format tanggal repair harus YYYY-MM-DD");
    }
    repairNote = String(data.repair_note || "").trim() || null;
    if (repairNote && repairNote.length > 300) {
      throw new ValidationError("Catatan repair maksimal 300 karakter");
    }
  }

  const hasCond =
    Object.prototype.hasOwnProperty.call(data, "condition_sts") &&
    data.condition_sts !== null && data.condition_sts !== "";
  const cond = hasCond ? String(data.condition_sts).trim().toUpperCase() : null;
  if (hasCond && !["OK", "NG"].includes(cond)) {
    throw new ValidationError("STS harus OK atau NG");
  }

  const hasLineInput = Object.prototype.hasOwnProperty.call(data, "line_code");
  const inputLine = hasLineInput ? String(data.line_code || "").trim() || null : null;

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    const assetResult = await new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), id)
      .query(`
        SELECT a.asset_id, a.device_id, LTRIM(RTRIM(a.current_status)) AS current_status,
               LTRIM(RTRIM(a.line_id)) AS line_code,
               CAST(ISNULL(a.scrap_flag, 0) AS INT) AS scrap_flag,
               CAST(ISNULL(a.repair_flag, 0) AS INT) AS repair_flag, d.device_name
        FROM dbo.dx_ams_t_asset a WITH (UPDLOCK, ROWLOCK)
        LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = a.device_id
        WHERE a.asset_id = @asset_id
      `);

    const asset = assetResult.recordset?.[0];
    if (!asset) throw new NotFoundError("Aset tidak ditemukan");

    if (specId !== null) {
      const specResult = await new sql.Request(tx)
        .input("spec_id", sql.Int, specId)
        .query("SELECT spec_id, device_id FROM dbo.dx_ams_m_spec WHERE spec_id = @spec_id");

      const spec = specResult.recordset?.[0];
      if (!spec) throw new ValidationError("Merk / tipe tidak ditemukan");

      if (
        spec.device_id !== null && spec.device_id !== undefined &&
        asset.device_id !== null && asset.device_id !== undefined &&
        Number(spec.device_id) !== Number(asset.device_id)
      ) {
        throw new ValidationError("Merk / tipe tidak sesuai dengan device aset ini");
      }
    }

    const wasScrap = Number(asset.scrap_flag) === 1;
    let newStatus = asset.current_status;
    let historyAction = null;

    if (scrap && !wasScrap) {
      if (norm(asset.current_status) === norm(ASSET_STATUS.IN_USE)) {
        throw new ValidationError(
          `Aset ${id} masih dipakai di line. Lakukan transaksi IN dulu sebelum di-scrap.`
        );
      }
      newStatus = ASSET_STATUS.SCRAP;
      historyAction = "ASSET_SCRAP";
    } else if (!scrap && wasScrap) {
      newStatus = cond === "NG" ? ASSET_STATUS.BROKEN : ASSET_STATUS.AVAILABLE;
      historyAction = "ASSET_UNSCRAP";
    }

    const oldLine = asset.line_code || null;
    let finalLine = oldLine;
    const st = norm(newStatus);

    if (
      st === norm(ASSET_STATUS.IN_USE) ||
      st === norm(ASSET_STATUS.SCRAP) ||
      st === norm(ASSET_STATUS.REPAIR) ||
      st === norm(ASSET_STATUS.BROKEN)
    ) {
      if (hasLineInput) finalLine = inputLine;
      if (st === norm(ASSET_STATUS.IN_USE) && !finalLine) {
        throw new ValidationError("Aset In Use harus berada di sebuah line. Gunakan transaksi IN untuk mengembalikan ke Gudang.");
      }
    } else {
      finalLine = null;
    }

    let condAction = null;
    if (hasCond && !scrap && !wasScrap) {
      const cur = norm(newStatus);
      if (cond === "OK" && cur === norm(ASSET_STATUS.BROKEN)) {
        newStatus = finalLine ? ASSET_STATUS.IN_USE : ASSET_STATUS.AVAILABLE;
        condAction = "ASSET_STS_OK";
      } else if (
        cond === "NG" &&
        (cur === norm(ASSET_STATUS.AVAILABLE) || cur === norm(ASSET_STATUS.IN_USE))
      ) {
        newStatus = ASSET_STATUS.BROKEN;
        condAction = "ASSET_STS_NG";
      }
    }

    let lineName = null;
    if (finalLine) {
      const lineResult = await new sql.Request(tx)
        .input("line_code", sql.VarChar(10), finalLine)
        .query(`
          SELECT LTRIM(RTRIM(line_name)) AS line_name
          FROM dbo.master_line
          WHERE LTRIM(RTRIM(line_code)) = @line_code
        `);
      if (!lineResult.recordset?.length) throw new ValidationError("Line tidak ditemukan");
      lineName = lineResult.recordset[0].line_name;
    }

    const request = new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), id)
      .input("spec_id", sql.Int, specId)
      .input("line_code", sql.VarChar(50), finalLine)
      .input("has_repair", sql.Bit, hasRepair ? 1 : 0)
      .input("repair_flag", sql.Bit, repair ? 1 : 0)
      .input("repair_date", sql.VarChar(10), repairDate)
      .input("repair_note", sql.VarChar(300), repairNote)
      .input("status", sql.VarChar(50), newStatus)
      .input("scrap_flag", sql.Bit, scrap ? 1 : 0)
      .input("scrap_date", sql.VarChar(10), scrapDate)
      .input("scrap_reason", sql.VarChar(300), scrapReason)
      .input("user", sql.VarChar(50), user);

    for (const f of DETAIL_FIELDS) {
      request.input(f.key, sql.VarChar(f.max), values[f.key]);
    }

    const updated = await request.query(`
      UPDATE dbo.dx_ams_t_asset
      SET spec_id = @spec_id,
          serial_number = @serial_number,
          fu_code = @fu_code,
          helpdesk_no = @helpdesk_no,
          surat_jalan_no = @surat_jalan_no,
          po_no = @po_no,
          pr_no = @pr_no,
          rfi_no = @rfi_no,
          remarks = @remarks,
          current_status = @status,
          scrap_flag = @scrap_flag,
          scrap_date = CASE
                         WHEN @scrap_flag = 0 THEN NULL
                         WHEN @scrap_date IS NULL THEN CAST(GETDATE() AS DATE)
                         ELSE CONVERT(DATE, @scrap_date, 23)
                       END,
          scrap_reason = CASE WHEN @scrap_flag = 0 THEN NULL ELSE @scrap_reason END,
          line_id = @line_code,
          repair_flag = CASE WHEN @has_repair = 1 THEN @repair_flag ELSE repair_flag END,
          repair_date = CASE
                          WHEN @has_repair = 0 THEN repair_date
                          WHEN @repair_flag = 0 THEN NULL
                          WHEN @repair_date IS NULL THEN ISNULL(repair_date, CAST(GETDATE() AS DATE))
                          ELSE CONVERT(DATE, @repair_date, 23)
                        END,
          repair_note = CASE
                          WHEN @has_repair = 0 THEN repair_note
                          WHEN @repair_flag = 0 THEN NULL
                          ELSE @repair_note
                        END,
          update_by = @user,
          update_date = GETDATE()
      OUTPUT INSERTED.asset_id
      WHERE asset_id = @asset_id
    `);

    if (!updated.recordset?.length) throw new NotFoundError("Aset gagal diperbarui");

    if (historyAction && asset.device_id !== null && asset.device_id !== undefined) {
      const deviceName = asset.device_name || "device";
      const description =
        historyAction === "ASSET_SCRAP"
          ? `SCRAP ${id} (${deviceName})${scrapReason ? `. Alasan: ${scrapReason}` : ""}`
          : `Batal scrap ${id} (${deviceName}), kondisi ${cond === "NG" ? "NG (Rusak)" : "kembali OK"}`;

      await new sql.Request(tx)
        .input("device_id", sql.Int, asset.device_id)
        .input("action_type", sql.VarChar(20), historyAction)
        .input("description", sql.VarChar(500), description.slice(0, 500))
        .input("condition_sts", sql.VarChar(2), historyAction === "ASSET_SCRAP" || cond === "NG" ? "NG" : "OK")
        .input("action_by", sql.VarChar(50), user)
        .query(`
          INSERT INTO dbo.dx_ams_t_asset_history
            (request_id, device_id, action_type, description, quantity, condition_sts, action_by)
          VALUES (NULL, @device_id, @action_type, @description, 1, @condition_sts, @action_by)
        `);
    }

    if (condAction && asset.device_id !== null && asset.device_id !== undefined) {
      const deviceName = asset.device_name || "device";
      const description =
        condAction === "ASSET_STS_OK"
          ? `STS ${id} (${deviceName}) diubah ke OK, status ${newStatus}`
          : `STS ${id} (${deviceName}) diubah ke NG (Rusak)`;
      await new sql.Request(tx)
        .input("device_id", sql.Int, asset.device_id)
        .input("action_type", sql.VarChar(20), condAction)
        .input("description", sql.VarChar(500), description.slice(0, 500))
        .input("condition_sts", sql.VarChar(2), condAction === "ASSET_STS_OK" ? "OK" : "NG")
        .input("action_by", sql.VarChar(50), user)
        .query(`
          INSERT INTO dbo.dx_ams_t_asset_history
            (request_id, device_id, action_type, description, quantity, condition_sts, action_by)
          VALUES (NULL, @device_id, @action_type, @description, 1, @condition_sts, @action_by)
        `);
    }

    const wasRepair = Number(asset.repair_flag) === 1;
    if (
      hasRepair && repair !== wasRepair &&
      asset.device_id !== null && asset.device_id !== undefined
    ) {
      const deviceName = asset.device_name || "device";
      const description = repair
        ? `REPAIR ${id} (${deviceName})${repairNote ? `. Catatan: ${repairNote}` : ""}`
        : `Selesai repair ${id} (${deviceName})`;

      await new sql.Request(tx)
        .input("device_id", sql.Int, asset.device_id)
        .input("action_type", sql.VarChar(20), repair ? "ASSET_REPAIR" : "ASSET_REPAIRED")
        .input("description", sql.VarChar(500), description.slice(0, 500))
        .input("action_by", sql.VarChar(50), user)
        .query(`
          INSERT INTO dbo.dx_ams_t_asset_history
            (request_id, device_id, action_type, description, quantity, condition_sts, action_by)
          VALUES (NULL, @device_id, @action_type, @description, 1, NULL, @action_by)
        `);
    }

    // Catat perpindahan lokasi (tanpa perubahan scrap) ke riwayat
    if (
      !historyAction &&
      (oldLine || null) !== (finalLine || null) &&
      asset.device_id !== null && asset.device_id !== undefined
    ) {
      const where = finalLine ? `Line ${lineName || finalLine} (${finalLine})` : "Gudang";
      await new sql.Request(tx)
        .input("device_id", sql.Int, asset.device_id)
        .input("action_type", sql.VarChar(20), "ASSET_MOVE")
        .input("description", sql.VarChar(500), `Pindah lokasi ${id} (${asset.device_name || "device"}) ke ${where}`.slice(0, 500))
        .input(
          "condition_sts",
          sql.VarChar(2),
          [ASSET_STATUS.SCRAP, ASSET_STATUS.REPAIR, ASSET_STATUS.BROKEN].map(norm).includes(norm(newStatus)) ? "NG" : "OK"
        )
        .input("action_by", sql.VarChar(50), user)
        .query(`
          INSERT INTO dbo.dx_ams_t_asset_history
            (request_id, device_id, action_type, description, quantity, condition_sts, action_by)
          VALUES (NULL, @device_id, @action_type, @description, 1, @condition_sts, @action_by)
        `);
    }

    await tx.commit();
    return { asset_id: id, new_status: newStatus, line_code: finalLine };
  } catch (error) {
    await rollback(tx);
    throw error;
  }
};

// REPAIR
//   START  : Rusak  -> Repair (opsional lokasi repair)
//   FINISH : Repair -> Available (hasil OK, kembali ke Gudang) / Rusak (hasil NG)
export const repairAssetService = async ({ assetId, action, result, lineCode, remarks, username }) => {
  const id = String(assetId || "").trim();
  const act = String(action || "").trim().toUpperCase();
  const res = String(result || "").trim().toUpperCase();
  const note = remarks ? String(remarks).trim().slice(0, 300) : "";
  const line = String(lineCode || "").trim() || null;
  const user = String(username || "system").slice(0, 50);

  if (!id) throw new ValidationError("Asset ID tidak valid");
  if (!["START", "FINISH"].includes(act)) throw new ValidationError("Aksi repair tidak dikenal");
  if (act === "FINISH" && !["OK", "NG"].includes(res)) {
    throw new ValidationError("Hasil repair harus OK atau NG");
  }

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    const assetResult = await new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), id)
      .query(`
        SELECT a.asset_id, a.device_id, LTRIM(RTRIM(a.current_status)) AS current_status,
               CAST(ISNULL(a.scrap_flag, 0) AS INT) AS scrap_flag, d.device_name
        FROM dbo.dx_ams_t_asset a WITH (UPDLOCK, ROWLOCK)
        LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = a.device_id
        WHERE a.asset_id = @asset_id
      `);

    const asset = assetResult.recordset?.[0];
    if (!asset) throw new NotFoundError("Aset tidak ditemukan");

    const current = norm(asset.current_status);
    let newStatus;
    let newLine = null;
    let lineName = null;

    if (act === "START") {
      if (current !== norm(ASSET_STATUS.BROKEN)) {
        throw new ValidationError(
          `Aset ${id} berstatus "${asset.current_status}". Hanya aset Rusak yang bisa di-repair.`
        );
      }
      newStatus = ASSET_STATUS.REPAIR;
      newLine = line;

      if (newLine) {
        const lineResult = await new sql.Request(tx)
          .input("line_code", sql.VarChar(10), newLine)
          .query(`
            SELECT LTRIM(RTRIM(line_name)) AS line_name
            FROM dbo.master_line
            WHERE LTRIM(RTRIM(line_code)) = @line_code
          `);
        if (!lineResult.recordset?.length) throw new ValidationError("Line / lokasi repair tidak ditemukan");
        lineName = lineResult.recordset[0].line_name;
      }
    } else {
      if (current !== norm(ASSET_STATUS.REPAIR)) {
        throw new ValidationError(`Aset ${id} tidak sedang dalam status Repair.`);
      }
      newStatus = res === "OK" ? ASSET_STATUS.AVAILABLE : ASSET_STATUS.BROKEN;
      newLine = null;
    }

    const updated = await new sql.Request(tx)
      .input("asset_id", sql.VarChar(50), id)
      .input("status", sql.VarChar(50), newStatus)
      .input("line_code", sql.VarChar(50), newLine)
      .input("user", sql.VarChar(50), user)
      .query(`
        UPDATE dbo.dx_ams_t_asset
        SET current_status = @status,
            line_id = @line_code,
            update_by = @user,
            update_date = GETDATE()
        OUTPUT INSERTED.asset_id
        WHERE asset_id = @asset_id
      `);

    if (!updated.recordset?.length) throw new NotFoundError("Aset gagal diperbarui");

    if (asset.device_id !== null && asset.device_id !== undefined) {
      const deviceName = asset.device_name || "device";
      const description =
        act === "START"
          ? `REPAIR ${id} (${deviceName})${newLine ? ` di ${lineName || newLine} (${newLine})` : " di Gudang"}`
          : `Selesai repair ${id} (${deviceName}), hasil ${res}${res === "OK" ? ", kembali Available di Gudang" : ", tetap Rusak"}`;

      await new sql.Request(tx)
        .input("device_id", sql.Int, asset.device_id)
        .input("action_type", sql.VarChar(20), act === "START" ? "ASSET_REPAIR" : "ASSET_REPAIRED")
        .input("description", sql.VarChar(500), `${description}${note ? `. Catatan: ${note}` : ""}`.slice(0, 500))
        .input("condition_sts", sql.VarChar(2), act === "START" ? "NG" : res)
        .input("action_by", sql.VarChar(50), user)
        .query(`
          INSERT INTO dbo.dx_ams_t_asset_history
            (request_id, device_id, action_type, description, quantity, condition_sts, action_by)
          VALUES (NULL, @device_id, @action_type, @description, 1, @condition_sts, @action_by)
        `);
    }

    await tx.commit();
    return { asset_id: id, previous_status: asset.current_status, new_status: newStatus };
  } catch (error) {
    await rollback(tx);
    throw error;
  }
};