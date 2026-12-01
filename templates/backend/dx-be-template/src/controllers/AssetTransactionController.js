import { getAssetsService, getAssetTransactionOptionsService, createAssetTransactionService, updateAssetDetailService, repairAssetService, createAssetsManualService} from "../services/AssetTransactionService.js";
import { HTTP_STATUS } from "../constants/httpStatusCodes.js";

const ok = (res, message, data) =>
  res.status(HTTP_STATUS.OK).json({ success: true, message, data });

export const getAssets = async (_req, res, next) => {
  try {
    ok(res, "Data aset berhasil diambil", await getAssetsService());
  } catch (error) {
    next(error);
  }
};

export const getAssetTransactionOptions = async (_req, res, next) => {
  try {
    ok(res, "Data pilihan berhasil diambil", await getAssetTransactionOptionsService());
  } catch (error) {
    next(error);
  }
};

export const createAssetTransaction = async (req, res, next) => {
  try {
    const body = req.body || {};
    const data = await createAssetTransactionService({
      assetId: body.asset_id,
      transType: body.trans_type,
      lineCode: body.line_code,
      condition: body.condition,
      remarks: body.remarks,
      username: req.user?.username,
    });
    ok(res, "Transaksi aset berhasil dicatat", data);
  } catch (error) {
    next(error);
  }
};

export const updateAssetDetail = async (req, res, next) => {
  try {
    const data = await updateAssetDetailService({
      assetId: req.params.assetId,
      data: req.body || {},
      username: req.user?.username,
    });
    ok(res, "Detail aset berhasil diperbarui", data);
  } catch (error) {
    next(error);
  }
};

export const repairAsset = async (req, res, next) => {
  try {
    const body = req.body || {};
    const data = await repairAssetService({
      assetId: req.params.assetId,
      action: body.action,
      result: body.result,
      lineCode: body.line_code,
      remarks: body.remarks,
      username: req.user?.username,
    });
    ok(
      res,
      body.action === "FINISH" ? "Repair selesai dicatat" : "Aset masuk status Repair",
      data
    );
  } catch (error) {
    next(error);
  }
};

// POST /api/asset-transactions/manual  (tambah aset baru dari supplier)
export const createAssetsManual = async (req, res, next) => {
  try {
    const data = await createAssetsManualService({
      data: req.body || {},
      username: req.user?.username,
    });
    ok(res, `${data.count} aset baru berhasil ditambahkan`, data);
  } catch (error) {
    next(error);
  }
};