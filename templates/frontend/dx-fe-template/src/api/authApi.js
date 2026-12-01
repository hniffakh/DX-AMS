import apiClient from "./apiClient.js";

export const loginApi = async (username, password) => {
  const response = await apiClient.post("/api/auth/login", {
    username,
    password,
  });

  return response.data;
};

export const registerApi = async (payload) => {
  const response = await apiClient.post("/api/auth/register", payload);

  return response.data;
};