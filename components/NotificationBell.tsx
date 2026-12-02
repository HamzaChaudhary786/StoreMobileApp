import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { Bell } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { MOBILE_QUERY_KEYS } from '../lib/queryClient';

export default function NotificationBell() {
  const router = useRouter();

  const { data } = useQuery<{ unreadCount: number }>({
    queryKey: MOBILE_QUERY_KEYS.unreadCount,
    queryFn: async () => {
      const res = await api.get('/admin/notifications/unread-count');
      return { unreadCount: Number(res.data?.unreadCount || 0) };
    },
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  });

  const unreadCount = data?.unreadCount ?? 0;

  return (
    <TouchableOpacity
      style={styles.container}
      onPress={() => router.push('/notifications' as any)}
      accessibilityLabel="Notifications"
    >
      <Bell size={22} color="#fff" />
      {unreadCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 6,
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: '#f43f5e',
    borderRadius: 10,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#0c0c14',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '900',
  },
});
