import React, { createContext, useState, useContext, useEffect, useCallback, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useRouter } from 'expo-router';
import { api, setUnauthorizedHandler } from '../lib/api';
import { mobileQueryClient, MOBILE_QUERY_KEYS } from '../lib/queryClient';
import { flushOutbox, getOutboxItems, subscribeOutbox } from '../lib/offlineOutbox';

interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isOffline: boolean;
  pendingOutboxCount: number;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const router = useRouter();
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  const logout = useCallback(async () => {
    await Promise.all([AsyncStorage.removeItem('token'), AsyncStorage.removeItem('user')]);
    mobileQueryClient.clear();
    setUser(null);
    router.replace('/login');
  }, [router]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    async function loadStorageData() {
      try {
        const [storedUser, storedToken, outboxItems] = await Promise.all([
          AsyncStorage.getItem('user'),
          AsyncStorage.getItem('token'),
          getOutboxItems(),
        ]);
        setPendingOutboxCount(outboxItems.length);
        if (storedUser && storedToken) {
          setUser(JSON.parse(storedUser));
        }
      } catch (e) {
        console.error('Failed to load auth data', e);
      } finally {
        setLoading(false);
      }
    }
    loadStorageData();

    const unsubOutbox = subscribeOutbox((count) => setPendingOutboxCount(count));
    const unsubNet = NetInfo.addEventListener(async (state) => {
      const offline = state.isConnected === false || state.isInternetReachable === false;
      setIsOffline(offline);
      if (!offline && userRef.current) {
        const res = await flushOutbox();
        if (res.synced > 0) {
          mobileQueryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });
          mobileQueryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
          mobileQueryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.customers });
        }
      }
    });

    return () => {
      unsubOutbox();
      unsubNet();
    };
  }, []);

  const login = async (email: string, password: string) => {
    const response = await api.post('/auth/login', { email, password });
    const accessToken = response.data?.token || response.data?.access_token;
    const userData = response.data?.admin || response.data?.user;

    if (!accessToken || !userData) {
      throw new Error('Invalid login response from server.');
    }

    if (userData?.role && userData.role !== 'ADMIN') {
      throw new Error('Admin privileges required for Store Management.');
    }

    await Promise.all([
      AsyncStorage.setItem('token', accessToken),
      AsyncStorage.setItem('user', JSON.stringify(userData)),
    ]);

    setUser(userData);
    router.replace('/(tabs)');
  };

  return (
    <AuthContext.Provider value={{ user, loading, isOffline, pendingOutboxCount, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
