import apiClient from "./apiClient.js";

const BASE = "/api/asset-transactions";

export const getAssetsApi = async () => (await apiClient.get(BASE)).data;

export const getAssetTransactionOptionsApi = async () =>
  (await apiClient.get(`${BASE}/options`)).data;

export const createAssetTransactionApi = async (payload) =>
  (await apiClient.post(BASE, payload)).data;

export const updateAssetDetailApi = async (assetId, payload) =>
  (await apiClient.put(`${BASE}/${encodeURIComponent(assetId)}`, payload)).data;

export const repairAssetApi = async (assetId, payload) =>
  (await apiClient.post(`${BASE}/${encodeURIComponent(assetId)}/repair`, payload)).data;

export const createAssetsManualApi = async (payload) =>
  (await apiClient.post(`${BASE}/manual`, payload)).data;