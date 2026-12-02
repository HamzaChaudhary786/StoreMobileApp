import React, { useEffect, useState } from 'react';
import { AppState, Platform, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { WifiOff, RefreshCw } from 'lucide-react-native';
import { flushOutbox, getOutboxItems, subscribeOutbox } from './offlineOutbox';

export const MOBILE_QUERY_KEYS = {
  stats: ['admin', 'stats'] as const,
  products: ['products'] as const,
  lowStock: ['products', 'low-stock'] as const,
  outOfStock: ['products', 'out-of-stock'] as const,
  stockLogs: ['products', 'stock-logs'] as const,
  categories: ['categories'] as const,
  customers: ['customers'] as const,
  customer: (id: string) => ['customer', id] as const,
  khataPhotos: (customerId: string) => ['khata-photos', customerId] as const,
  notifications: ['admin', 'notifications'] as const,
  unreadCount: ['admin', 'notifications', 'unread-count'] as const,
  scannerStatus: ['customers', 'scanner', 'status'] as const,
};

onlineManager.setEventListener((setOnline) => {
  return NetInfo.addEventListener((state) => {
    setOnline(Boolean(state.isConnected));
  });
});

export const mobileQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      gcTime: 48 * 60 * 60 * 1000,
      retry: 1,
      refetchOnReconnect: true,
    },
  },
});

const asyncStoragePersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'FRESHMART_MOBILE_QUERY_CACHE_V1',
  throttleTime: 1000,
});

export function MobileQueryProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(true);
  const [outboxCount, setOutboxCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (status) => {
      focusManager.setFocused(status === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    getOutboxItems();
    const unsubOutbox = subscribeOutbox((count, isSync) => {
      setOutboxCount(count);
      setSyncing(isSync);
    });
    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected);
      setIsOnline(online);
      if (online) {
        flushOutbox(() => {
          mobileQueryClient.invalidateQueries();
        });
      }
    });
    return () => {
      unsubOutbox();
      unsubNet();
    };
  }, []);

  return (
    <PersistQueryClientProvider
      client={mobileQueryClient}
      persistOptions={{
        persister: asyncStoragePersister,
        maxAge: 48 * 60 * 60 * 1000,
      }}
    >
      {(!isOnline || outboxCount > 0) && (
        <View style={[styles.banner, !isOnline ? styles.bannerOffline : styles.bannerSync]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            {!isOnline ? (
              <WifiOff size={14} color="#fbbf24" />
            ) : (
              <RefreshCw size={14} color="#38bdf8" />
            )}
            <Text style={styles.bannerText} numberOfLines={1}>
              {!isOnline
                ? `Offline Mode${outboxCount > 0 ? ` • ${outboxCount} queued` : ' • Using cached data'}`
                : syncing
                ? `Syncing ${outboxCount} queued changes...`
                : `${outboxCount} offline change(s) pending sync`}
            </Text>
          </View>
          {isOnline && outboxCount > 0 && !syncing && (
            <TouchableOpacity
              onPress={() =>
                flushOutbox(() => {
                  mobileQueryClient.invalidateQueries();
                })
              }
              style={styles.syncBtn}
            >
              <Text style={styles.syncBtnText}>Sync Now</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      {children}
    </PersistQueryClientProvider>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  bannerOffline: {
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderBottomColor: 'rgba(245,158,11,0.4)',
  },
  bannerSync: {
    backgroundColor: 'rgba(56,189,248,0.16)',
    borderBottomColor: 'rgba(56,189,248,0.4)',
  },
  bannerText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  syncBtn: {
    backgroundColor: '#38bdf8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  syncBtnText: {
    color: '#000',
    fontSize: 10,
    fontWeight: '900',
  },
});
