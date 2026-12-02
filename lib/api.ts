import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://store-manage-backend.vercel.app/api';

let unauthorizedHandler: (() => void | Promise<void>) | null = null;
let handling401 = false;

export function setUnauthorizedHandler(fn: (() => void | Promise<void>) | null) {
  unauthorizedHandler = fn;
}

export const api = axios.create({
  baseURL: API_URL,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const reqUrl = String(error?.config?.url || '');
    if (status === 401 && !reqUrl.includes('/auth/login') && unauthorizedHandler && !handling401) {
      handling401 = true;
      try {
        await unauthorizedHandler();
      } finally {
        handling401 = false;
      }
    }
    return Promise.reject(error);
  }
);
