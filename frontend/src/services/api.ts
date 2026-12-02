import axios from "axios";
import { APP_CONFIG } from "@/lib/constants";
import { ApiError } from "@/lib/types";

const apiClient = axios.create({
  baseURL: APP_CONFIG.apiUrl,
  headers: { "Content-Type": "application/json" },
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const apiError: ApiError = {
      detail:
        error.response?.data?.detail ||
        error.message ||
        "An unexpected error occurred.",
      code: error.response?.data?.code,
    };
    return Promise.reject(apiError);
  }
);

export default apiClient;
