import { getAllSpecsService, getSpecByIdService, createSpecService, updateSpecService, deleteSpecService} from "../services/specService.js";
import { HTTP_STATUS } from "../constants/httpStatusCodes.js";

export const getAllSpecs = async (req, res, next) => {
  try {
    const result = await getAllSpecsService();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Data spesifikasi berhasil diambil",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getSpecById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await getSpecByIdService(id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Detail spesifikasi berhasil diambil",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const createSpec = async (req, res, next) => {
  try {
    const {
      device_id,
      brand,
      spec_name,
      lifetime_year,
      order_point,
      order_qty,
      active_flag = 1,
    } = req.validated;

    const result = await createSpecService({
      deviceId: device_id,
      brand,
      specName: spec_name,
      lifetimeYear: lifetime_year,
      orderPoint: order_point,
      orderQty: order_qty,
      activeFlag: active_flag,
      username: req.user.username,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Spesifikasi berhasil ditambahkan",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updateSpec = async (req, res, next) => {
  try {
    const { id } = req.params;

    const {
      device_id,
      brand,
      spec_name,
      lifetime_year,
      order_point,
      order_qty,
      active_flag,
    } = req.validated;

    const result = await updateSpecService({
      specId: id,
      deviceId: device_id,
      brand,
      specName: spec_name,
      lifetimeYear: lifetime_year,
      orderPoint: order_point,
      orderQty: order_qty,
      activeFlag: active_flag,
      username: req.user.username,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Spesifikasi berhasil diperbarui",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteSpec = async (req, res, next) => {
  try {
    const { id } = req.params;

    const result = await deleteSpecService({
      specId: id,
      username: req.user.username,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Spesifikasi berhasil dinonaktifkan",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};