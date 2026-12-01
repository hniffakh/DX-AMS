import { getDashboardService } from "../services/dashboardService.js";

// GET /api/dashboard
export const getDashboard = async (req, res, next) => {
  try {
    const data = await getDashboardService({ limit: req.query.limit });
    return res.status(200).json({
      success: true,
      message: "Data dashboard berhasil diambil",
      data,
    });
  } catch (error) {
    next(error);
  }
};