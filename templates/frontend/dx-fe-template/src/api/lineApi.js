import apiClient from "./apiClient.js";

export const getLines = async () => {
  const response = await apiClient.get("/api/lines");
  return response.data;
};

export const getLineByCode = async (lineCode) => {
  const response = await apiClient.get(`/api/lines/${lineCode}`);
  return response.data;
};

export const createLine = async (data) => {
  const response = await apiClient.post("/api/lines", data);
  return response.data;
};

export const updateLine = async (lineCode, data) => {
  const response = await apiClient.put(
    `/api/lines/${lineCode}`,
    data
  );
  return response.data;
};

export const deleteLine = async (lineCode) => {
  const response = await apiClient.delete(`/api/lines/${lineCode}`);
  return response.data;
};
