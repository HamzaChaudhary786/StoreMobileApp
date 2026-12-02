import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { api } from './api';

const OUTBOX_STORAGE_KEY = 'FRESHMART_OFFLINE_OUTBOX_V1';

export type OfflineActionMethod = 'POST' | 'PATCH' | 'PUT';

export interface OfflineOutboxItem {
  id: string;
  idempotencyKey: string;
  method: OfflineActionMethod;
  url: string;
  body: any;
  label: string;
  createdAt: string;
}

type Listener = (count: number, syncing: boolean) => void;
const listeners = new Set<Listener>();
let isSyncing = false;
let currentCount = 0;

function notify() {
  for (const l of listeners) l(currentCount, isSyncing);
}

export function subscribeOutbox(fn: Listener): () => void {
  listeners.add(fn);
  fn(currentCount, isSyncing);
  return () => {
    listeners.delete(fn);
  };
}

export async function getOutboxItems(): Promise<OfflineOutboxItem[]> {
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    const valid = Array.isArray(arr) ? arr : [];
    currentCount = valid.length;
    return valid;
  } catch {
    return [];
  }
}

export async function enqueueOfflineAction(params: {
  method: OfflineActionMethod;
  url: string;
  body: any;
  label: string;
}): Promise<OfflineOutboxItem> {
  const item: OfflineOutboxItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    idempotencyKey: `mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    method: params.method,
    url: params.url,
    body: params.body,
    label: params.label,
    createdAt: new Date().toISOString(),
  };
  const existing = await getOutboxItems();
  const next = [...existing, item];
  await AsyncStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(next));
  currentCount = next.length;
  notify();
  return item;
}

export async function flushOutbox(onSynced?: () => void): Promise<{ synced: number; remaining: number }> {
  if (isSyncing) return { synced: 0, remaining: currentCount };
  const net = await NetInfo.fetch();
  if (!net.isConnected) {
    const items = await getOutboxItems();
    currentCount = items.length;
    notify();
    return { synced: 0, remaining: items.length };
  }

  const items = await getOutboxItems();
  if (items.length === 0) return { synced: 0, remaining: 0 };

  isSyncing = true;
  notify();

  let synced = 0;
  const remaining: OfflineOutboxItem[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    try {
      await api.request({
        method: item.method,
        url: item.url,
        data: item.body,
        headers: { 'X-Idempotency-Key': item.idempotencyKey },
      });
      synced++;
    } catch (err: any) {
      // Stop & preserve order on network/5xx errors; drop permanently only on unrecoverable 400/404
      const status = err?.response?.status;
      if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
        continue;
      }
      remaining.push(...items.slice(i));
      break;
    }
  }

  await AsyncStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(remaining));
  currentCount = remaining.length;
  isSyncing = false;
  notify();
  if (synced > 0 && onSynced) onSynced();
  return { synced, remaining: remaining.length };
}

export function isNetworkOfflineError(error: any): boolean {
  if (!error) return false;
  if (error.response) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === 'ERR_NETWORK' ||
    error.code === 'ECONNABORTED' ||
    msg.includes('network') ||
    msg.includes('timeout')
  );
}
