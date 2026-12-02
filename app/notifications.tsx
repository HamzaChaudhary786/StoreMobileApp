import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronLeft, Bell, Package, CheckCheck } from 'lucide-react-native';
import { api } from '../lib/api';
import { Colors } from '../constants/theme';
import { MOBILE_QUERY_KEYS } from '../lib/queryClient';

export default function NotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [markingAll, setMarkingAll] = useState(false);

  const notificationsQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.notifications,
    queryFn: async () => {
      const res = await api.get('/admin/notifications');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 20 * 1000,
  });

  const notifications = notificationsQuery.data ?? [];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: string) => {
    try {
      await api.post(`/admin/notifications/${id}/read`);
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.notifications });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.unreadCount });
    } catch (e) {
      console.error(e);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await api.post('/admin/notifications/read-all');
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.notifications });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.unreadCount });
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <TouchableOpacity
          style={[styles.markAllBtn, unreadCount === 0 && { opacity: 0.4 }]}
          onPress={handleMarkAllRead}
          disabled={markingAll || unreadCount === 0}
        >
          <CheckCheck size={16} color="#fbbf24" />
          <Text style={styles.markAllText}>Read All</Text>
        </TouchableOpacity>
      </View>

      {notificationsQuery.isLoading ? (
        <ActivityIndicator size="large" color={Colors.dark.amber} style={{ marginTop: 50 }} />
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={notificationsQuery.isRefetching}
              onRefresh={() => notificationsQuery.refetch()}
              tintColor="#fbbf24"
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.notifCard, !item.isRead && styles.unreadCard]}
              onPress={() => !item.isRead && markRead(item.id)}
            >
              <View style={styles.cardRow}>
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: item.type === 'LOW_STOCK' ? 'rgba(244,63,94,0.14)' : 'rgba(245,158,11,0.14)' },
                  ]}
                >
                  {item.type === 'LOW_STOCK' ? (
                    <Package size={20} color="#f43f5e" />
                  ) : (
                    <Bell size={20} color="#f59e0b" />
                  )}
                </View>
                <View style={styles.content}>
                  <View style={styles.topRow}>
                    <Text style={[styles.title, !item.isRead && styles.unreadTitle]}>{item.title}</Text>
                    {!item.isRead && <View style={styles.unreadDot} />}
                  </View>
                  <Text style={styles.message}>{item.message}</Text>
                  <Text style={styles.date}>
                    {new Date(item.createdAt).toLocaleDateString()} ·{' '}
                    {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
          contentContainerStyle={{ padding: 18 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Bell size={56} color="rgba(255,255,255,0.12)" />
              <Text style={styles.emptyText}>No notifications yet</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0c0c14' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    backgroundColor: '#151722',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 19, fontWeight: '900', color: '#fff' },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(245,158,11,0.14)',
  },
  markAllText: { color: '#fbbf24', fontSize: 11, fontWeight: '800' },
  notifCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  unreadCard: {
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderColor: 'rgba(245,158,11,0.22)',
  },
  cardRow: { flexDirection: 'row', gap: 12 },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flex: 1 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  title: { fontSize: 14, fontWeight: '700', color: 'rgba(255,255,255,0.9)', flex: 1 },
  unreadTitle: { color: '#fff', fontWeight: '900' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#f59e0b' },
  message: { fontSize: 13, color: 'rgba(255,255,255,0.55)', lineHeight: 18 },
  date: { fontSize: 10, color: 'rgba(255,255,255,0.35)', marginTop: 6, fontWeight: '700' },
  empty: { alignItems: 'center', marginTop: 90 },
  emptyText: { color: 'rgba(255,255,255,0.4)', fontSize: 14, fontWeight: '700', marginTop: 12 },
});
