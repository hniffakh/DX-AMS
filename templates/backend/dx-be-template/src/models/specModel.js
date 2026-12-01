import sql, { getPool } from "../config/db.js";

const SELECT_SPEC = `
  SELECT
    s.spec_id,
    s.device_id,
    d.device_name,
    s.brand,
    s.spec_name,
    CONVERT(VARCHAR(10), s.lifetime_start, 23) AS lifetime_start,
    CONVERT(VARCHAR(10), s.lifetime_end, 23) AS lifetime_end,
    s.lifetime_year,
    s.order_point,
    s.order_qty,
    -- Stock dihitung otomatis: aset spec ini yang Available di Gudang (OK, bukan scrap)
    (
      SELECT COUNT(*) FROM dbo.dx_ams_t_asset a
      WHERE a.spec_id = s.spec_id
        AND LTRIM(RTRIM(a.current_status)) = 'Available'
        AND ISNULL(a.scrap_flag, 0) = 0
    ) AS stock,
    s.active_flag,
    s.create_by,
    s.create_date,
    s.update_by,
    s.update_date
  FROM dbo.dx_ams_m_spec s
  LEFT JOIN dbo.dx_ams_m_device d ON d.device_id = s.device_id
`;

export const findAllSpecs = async () => {
  const pool = await getPool();

  const result = await pool.request().query(`
    ${SELECT_SPEC}
    ORDER BY s.spec_id
  `);

  return result.recordset;
};

export const findSpecById = async (specId) => {
  const pool = await getPool();

  const result = await pool
    .request()
    .input("spec_id", sql.Int, specId)
    .query(`
      ${SELECT_SPEC}
      WHERE s.spec_id = @spec_id
    `);

  return result.recordset[0] || null;
};

export const findDeviceById = async (deviceId) => {
  const pool = await getPool();

  const result = await pool
    .request()
    .input("device_id", sql.Int, deviceId)
    .query(`
      SELECT TOP 1 device_id, device_name
      FROM dbo.dx_ams_m_device
      WHERE device_id = @device_id
    `);

  return result.recordset[0] || null;
};

export const findDuplicateSpec = async ({
  deviceId,
  brand,
  specName,
  excludeId = null,
}) => {
  const pool = await getPool();

  const request = pool
    .request()
    .input("device_id", sql.Int, deviceId)
    .input("brand", sql.VarChar(50), brand)
    .input("spec_name", sql.VarChar(sql.MAX), specName);

  let query = `
    SELECT TOP 1 spec_id
    FROM dbo.dx_ams_m_spec
    WHERE device_id = @device_id
      AND LOWER(LTRIM(RTRIM(ISNULL(brand, '')))) = LOWER(LTRIM(RTRIM(@brand)))
      AND LOWER(LTRIM(RTRIM(spec_name))) = LOWER(LTRIM(RTRIM(@spec_name)))
  `;

  if (excludeId !== null) {
    request.input("exclude_id", sql.Int, excludeId);
    query += ` AND spec_id <> @exclude_id`;
  }

  const result = await request.query(query);

  return result.recordset[0] || null;
};

export const insertSpec = async ({
  deviceId,
  brand,
  specName,
  lifetimeYear,
  orderPoint,
  orderQty,
  activeFlag,
  username,
}) => {
  const pool = await getPool();

  const result = await pool
    .request()
    .input("device_id", sql.Int, deviceId)
    .input("brand", sql.VarChar(50), brand)
    .input("spec_name", sql.VarChar(sql.MAX), specName)
    .input("lifetime_year", sql.Int, lifetimeYear)
    .input("order_point", sql.Int, orderPoint)
    .input("order_qty", sql.Int, orderQty)
    .input("active_flag", sql.Int, activeFlag)
    .input("create_by", sql.VarChar(sql.MAX), username)
    .query(`
      INSERT INTO dbo.dx_ams_m_spec (
        device_id,
        brand,
        spec_name,
        lifetime_start,
        lifetime_end,
        lifetime_year,
        order_point,
        order_qty,
        active_flag,
        create_by,
        create_date
      )
      OUTPUT INSERTED.spec_id
      VALUES (
        @device_id,
        @brand,
        @spec_name,
        CAST(GETDATE() AS DATE),
        DATEADD(YEAR, @lifetime_year, CAST(GETDATE() AS DATE)),
        @lifetime_year,
        @order_point,
        @order_qty,
        @active_flag,
        @create_by,
        GETDATE()
      )
    `);

  const specId = result.recordset[0].spec_id;

  return await findSpecById(specId);
};

export const updateSpec = async ({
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
  const pool = await getPool();

  const result = await pool
    .request()
    .input("spec_id", sql.Int, specId)
    .input("device_id", sql.Int, deviceId)
    .input("brand", sql.VarChar(50), brand)
    .input("spec_name", sql.VarChar(sql.MAX), specName)
    .input("lifetime_year", sql.Int, lifetimeYear)
    .input("order_point", sql.Int, orderPoint)
    .input("order_qty", sql.Int, orderQty)
    .input("active_flag", sql.Int, activeFlag)
    .input("update_by", sql.VarChar(sql.MAX), username)
    .query(`
      UPDATE dbo.dx_ams_m_spec
      SET
        device_id = @device_id,
        brand = @brand,
        spec_name = @spec_name,
        lifetime_start = ISNULL(lifetime_start, CAST(GETDATE() AS DATE)),
        lifetime_end = DATEADD(YEAR, @lifetime_year, ISNULL(lifetime_start, CAST(GETDATE() AS DATE))),
        lifetime_year = @lifetime_year,
        order_point = @order_point,
        order_qty = @order_qty,
        active_flag = @active_flag,
        update_by = @update_by,
        update_date = GETDATE()
      WHERE spec_id = @spec_id;

      SELECT @@ROWCOUNT AS affected_rows;
    `);

  return result.recordset[0].affected_rows > 0;
};

export const deactivateSpec = async ({ specId, username }) => {
  const pool = await getPool();

  const result = await pool
    .request()
    .input("spec_id", sql.Int, specId)
    .input("update_by", sql.VarChar(sql.MAX), username)
    .query(`
      UPDATE dbo.dx_ams_m_spec
      SET
        active_flag = 0,
        update_by = @update_by,
        update_date = GETDATE()
      WHERE spec_id = @spec_id
        AND active_flag = 1;

      SELECT @@ROWCOUNT AS affected_rows;
    `);

  return result.recordset[0].affected_rows > 0;
};