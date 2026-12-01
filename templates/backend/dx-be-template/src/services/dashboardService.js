import { getPool } from "../config/db.js";

// Stok aktual = aset Available di Gudang (OK, bukan scrap)
const STOCK_SQL = `(
  SELECT COUNT(*) FROM dbo.dx_ams_t_asset a
  WHERE a.device_id = i.device_id
    AND LTRIM(RTRIM(a.current_status)) = 'Available'
    AND ISNULL(a.scrap_flag, 0) = 0
)`;

export const getDashboardService = async ({ limit = 10 } = {}) => {
  const pool = await getPool();
  const top = Math.min(Math.max(Number(limit) || 10, 1), 50);

  // 1. OPOQ
  const opoq = await pool.request().query(`
    SELECT i.opoq_item_id, LTRIM(RTRIM(i.item_name)) AS item_name, i.device_id,
           ${STOCK_SQL} AS current_stock,
           i.order_point, i.order_qty
    FROM dbo.dx_ams_m_opoq_item i
    ORDER BY i.item_name
  `);

  // 2. Status aset per lokasi (line kosong = Gudang)
  const lines = await pool.request().query(`
    SELECT
      CASE WHEN NULLIF(LTRIM(RTRIM(a.line_id)), '') IS NULL THEN 'GUDANG'
           ELSE LTRIM(RTRIM(a.line_id)) END AS line_code,
      CASE WHEN NULLIF(LTRIM(RTRIM(a.line_id)), '') IS NULL THEN 'Gudang'
           ELSE ISNULL(LTRIM(RTRIM(l.line_name)), LTRIM(RTRIM(a.line_id))) END AS line_name,
      SUM(CASE WHEN LTRIM(RTRIM(a.current_status)) = 'In Use' AND ISNULL(a.scrap_flag, 0) = 0 THEN 1 ELSE 0 END) AS in_use,
      SUM(CASE WHEN LTRIM(RTRIM(a.current_status)) = 'Available' AND ISNULL(a.scrap_flag, 0) = 0 THEN 1 ELSE 0 END) AS available,
      SUM(CASE WHEN LTRIM(RTRIM(a.current_status)) = 'Rusak' AND ISNULL(a.scrap_flag, 0) = 0 THEN 1 ELSE 0 END) AS rusak,
      SUM(CASE WHEN ISNULL(a.scrap_flag, 0) = 1 OR LTRIM(RTRIM(a.current_status)) = 'Scrap' THEN 1 ELSE 0 END) AS scrap,
      COUNT(*) AS total
    FROM dbo.dx_ams_t_asset a
    LEFT JOIN dbo.master_line l ON LTRIM(RTRIM(l.line_code)) = LTRIM(RTRIM(a.line_id))
    GROUP BY
      CASE WHEN NULLIF(LTRIM(RTRIM(a.line_id)), '') IS NULL THEN 'GUDANG'
           ELSE LTRIM(RTRIM(a.line_id)) END,
      CASE WHEN NULLIF(LTRIM(RTRIM(a.line_id)), '') IS NULL THEN 'Gudang'
           ELSE ISNULL(LTRIM(RTRIM(l.line_name)), LTRIM(RTRIM(a.line_id))) END
  `);

  // 3. OUT / IN terbaru (Asset ID diambil dari keterangan riwayat)
  const recent = await pool.request().query(`
    SELECT TOP (${top}) x.*,
           a.current_status,
           LTRIM(RTRIM(s.brand)) AS brand,
           LTRIM(RTRIM(s.spec_name)) AS spec_name
    FROM (
      SELECT h.history_id, h.action_type, h.description, h.condition_sts, h.action_by,
             CONVERT(VARCHAR(16), h.action_date, 120) AS action_date,
             h.action_date AS sort_date,
             LTRIM(RTRIM(d.device_name)) AS device_name,
             CASE WHEN PATINDEX('%DV[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9]%', h.description) > 0
                  THEN SUBSTRING(h.description,
                         PATINDEX('%DV[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9]%', h.description), 12)
             END AS asset_id
      FROM dbo.dx_ams_t_asset_history h
      LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = h.device_id
      WHERE h.action_type IN ('ASSET_OUT', 'ASSET_IN')
    ) x
    LEFT JOIN dbo.dx_ams_t_asset a ON a.asset_id = x.asset_id
    LEFT JOIN dbo.dx_ams_m_spec s ON s.spec_id = a.spec_id
    ORDER BY x.sort_date DESC, x.history_id DESC
  `);

  // Gudang selalu paling depan, sisanya urut nama line
  const lineRows = (lines.recordset || []).sort((a, b) => {
    if (a.line_code === "GUDANG") return -1;
    if (b.line_code === "GUDANG") return 1;
    return String(a.line_name).localeCompare(String(b.line_name));
  });

  // Lokasi transaksi: OUT = line tujuan (dari keterangan), IN = Gudang
  const recentRows = (recent.recordset || []).map((r) => {
    let location = "Gudang";
    if (r.action_type === "ASSET_OUT") {
      const m = String(r.description || "").match(/ke Line (.+) \(([^()]+)\)\s*$/);
      location = m ? m[1] : "-";
    }
    const { sort_date, ...rest } = r;
    return { ...rest, location };
  });

  return {
    opoq: opoq.recordset || [],
    lines: lineRows,
    recent: recentRows,
  };
};