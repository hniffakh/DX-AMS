import apiClient from "./apiClient.js";

export const getDashboardApi = async (limit = 10) =>
  (await apiClient.get("/api/dashboard", { params: { limit } })).data;