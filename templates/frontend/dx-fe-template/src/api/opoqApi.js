import apiClient from "./apiClient.js";

export const getOpoqApi = async () => (await apiClient.get("/api/opoq")).data;

export const createOpoqApi = async (payload) =>
  (await apiClient.post("/api/opoq", payload)).data;

export const updateOpoqApi = async (id, payload) =>
  (await apiClient.put(`/api/opoq/${id}`, payload)).data;

export const deleteOpoqApi = async (id) =>
  (await apiClient.delete(`/api/opoq/${id}`)).data;