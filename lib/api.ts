import axios from 'axios';

const API_URL = 'https://store-manage-backend.vercel.app/api';

export const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
});

let memoryToken: string | null = null;

export const setAuthToken = (token: string | null) => {
  memoryToken = token;
  if (token) {
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common['Authorization'];
  }
};

api.interceptors.request.use((config) => {
  if (memoryToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${memoryToken}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});
