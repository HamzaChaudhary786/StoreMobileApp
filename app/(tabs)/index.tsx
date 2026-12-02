import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  TrendingUp,
  Users,
  Package,
  AlertCircle,
  Layers,
  FileText,
  BarChart2,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  ShoppingBag,
  Activity as ActivityIcon,
  CircleDollarSign,
  ScanLine,
  LogOut,
  WifiOff,
  RefreshCw,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { Colors } from '../../constants/theme';
import { MOBILE_QUERY_KEYS } from '../../lib/queryClient';
import { useAuth } from '../../context/AuthContext';
import { formatPkr } from '../../lib/formatters';
import { flushOutbox } from '../../lib/offlineOutbox';
import NotificationBell from '../../components/NotificationBell';

interface DashboardStats {
  todayRevenue: number;
  todayCashRevenue?: number;
  todayUdharRevenue?: number;
  todayProfit: number;
  totalUdhar: number;
  totalStockValue?: number;
  totalProducts: number;
  totalCustomers?: number;
  activeDebtorsCount?: number;
  lowStock: number;
  outOfStock: number;
  dailyTrend?: Array<{
    date: string;
    label: string;
    cash: number;
    udhar: number;
    total: number;
  }>;
  recentActivity: Array<{
    id: string;
    name: string;
    amount: number;
    type: 'CASH' | 'UDHAR';
    createdAt: string;
  }>;
}

export default function DashboardScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout, isOffline, pendingOutboxCount } = useAuth();
  const [syncing, setSyncing] = useState(false);

  const statsQuery = useQuery<DashboardStats>({
    queryKey: MOBILE_QUERY_KEYS.stats,
    queryFn: async () => {
      const response = await api.get('/admin/stats');
      return response.data as DashboardStats;
    },
    staleTime: 45 * 1000,
  });

  const stats = statsQuery.data;

  const onRefresh = async () => {
    await Promise.all([
      statsQuery.refetch(),
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.unreadCount }),
    ]);
  };

  const handleManualSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await flushOutbox();
      await onRefresh();
      if (res.synced > 0) {
        Alert.alert('Synced', `${res.synced} offline action(s) synced successfully.`);
      } else if (res.remaining > 0) {
        Alert.alert('Still Offline', `${res.remaining} action(s) waiting for network.`);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const trend = stats?.dailyTrend || [];
  const maxTrend = Math.max(1, ...trend.map((d) => d.total || 0));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={statsQuery.isRefetching}
            onRefresh={onRefresh}
            tintColor="#fbbf24"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Top Bar */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>Welcome Back,</Text>
            <Text style={styles.businessName} numberOfLines={1}>
              {user?.name || 'Store Admin'}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <NotificationBell />
            <TouchableOpacity style={styles.logoutBtn} onPress={handleSignOut} accessibilityLabel="Sign out">
              <LogOut size={18} color="#fb7185" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.content}>
          {/* Offline / Pending Sync Banner */}
          {(isOffline || pendingOutboxCount > 0) && (
            <TouchableOpacity style={styles.syncBanner} onPress={handleManualSync} activeOpacity={0.8}>
              <View style={styles.syncBannerLeft}>
                {isOffline ? <WifiOff size={16} color="#fbbf24" /> : <RefreshCw size={16} color="#10b981" />}
                <Text style={styles.syncBannerText}>
                  {isOffline
                    ? `Offline Mode${pendingOutboxCount > 0 ? ` · ${pendingOutboxCount} queued` : ' · showing cached data'}`
                    : `${pendingOutboxCount} offline transaction(s) ready to sync — Tap to sync`}
                </Text>
              </View>
              {syncing && <ActivityIndicator size="small" color="#fbbf24" />}
            </TouchableOpacity>
          )}

          {/* Error Retry */}
          {statsQuery.isError && !stats && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>Could not load live stats.</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={() => statsQuery.refetch()}>
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Loading Skeleton */}
          {statsQuery.isLoading && !stats && (
            <View style={{ paddingVertical: 20, gap: 12 }}>
              <ActivityIndicator size="large" color="#f59e0b" />
            </View>
          )}

          {/* Outstanding Udhar Hero Card */}
          <TouchableOpacity
            style={styles.udharCard}
            onPress={() => router.push('/(tabs)/customers')}
            activeOpacity={0.88}
          >
            <LinearGradient
              colors={['#f43f5e', '#881337']}
              style={styles.udharGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              <View style={styles.udharTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.udharLabel}>Total Outstanding Udhar</Text>
                  <Text style={styles.udharValue}>{formatPkr(stats?.totalUdhar || 0)}</Text>
                </View>
                <View style={styles.udharIcon}>
                  <ArrowUpRight size={22} color="#fff" />
                </View>
              </View>
              <View style={styles.udharBottom}>
                <Text style={styles.udharStatus}>
                  {stats?.activeDebtorsCount ?? 0} active debtor{(stats?.activeDebtorsCount ?? 0) === 1 ? '' : 's'}
                </Text>
                <View style={styles.udharAction}>
                  <Text style={styles.udharActionText}>Manage Khata</Text>
                  <ChevronRight size={14} color="#fff" />
                </View>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* Today Highlights Row */}
          <Text style={styles.sectionTitle}>Today Overview</Text>
          <View style={styles.kpiGrid}>
            <TouchableOpacity style={styles.kpiCard} onPress={() => router.push('/reports' as any)}>
              <LinearGradient colors={['#f59e0b', '#b45309']} style={styles.kpiGradient}>
                <TrendingUp size={18} color="rgba(255,255,255,0.8)" />
                <Text style={styles.kpiLabel}>Today Sales</Text>
                <Text style={styles.kpiValue}>{formatPkr(stats?.todayRevenue || 0)}</Text>
                <Text style={styles.kpiSub}>
                  Cash {formatPkr(stats?.todayCashRevenue || 0)} · Udhar {formatPkr(stats?.todayUdharRevenue || 0)}
                </Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={styles.kpiCard} onPress={() => router.push('/reports' as any)}>
              <LinearGradient colors={['#10b981', '#065f46']} style={styles.kpiGradient}>
                <TrendingUp size={18} color="rgba(255,255,255,0.8)" />
                <Text style={styles.kpiLabel}>Today Net Profit</Text>
                <Text style={styles.kpiValue}>{formatPkr(stats?.todayProfit || 0)}</Text>
                <Text style={styles.kpiSub}>After cost & discounts</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={styles.kpiCard} onPress={() => router.push('/stock' as any)}>
              <LinearGradient colors={['#8b5cf6', '#5b21b6']} style={styles.kpiGradient}>
                <CircleDollarSign size={18} color="rgba(255,255,255,0.8)" />
                <Text style={styles.kpiLabel}>Stock Value</Text>
                <Text style={styles.kpiValue}>{formatPkr(stats?.totalStockValue || 0)}</Text>
                <Text style={styles.kpiSub}>{stats?.totalProducts ?? 0} active items</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={styles.kpiCard} onPress={() => router.push('/(tabs)/customers' as any)}>
              <LinearGradient colors={['#06b6d4', '#0e7490']} style={styles.kpiGradient}>
                <Users size={18} color="rgba(255,255,255,0.8)" />
                <Text style={styles.kpiLabel}>Customers</Text>
                <Text style={styles.kpiValue}>{stats?.totalCustomers ?? 0}</Text>
                <Text style={styles.kpiSub}>{stats?.activeDebtorsCount ?? 0} with Udhar</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={styles.kpiCard} onPress={() => router.push('/low-stock' as any)}>
              <LinearGradient colors={['#f43f5e', '#9f1239']} style={styles.kpiGradient}>
                <AlertCircle size={18} color="rgba(255,255,255,0.8)" />
                <Text style={styles.kpiLabel}>Low Stock</Text>
                <Text style={styles.kpiValue}>{stats?.lowStock ?? 0}</Text>
                <Text style={styles.kpiSub}>Tap to refill</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={styles.kpiCard} onPress={() => router.push('/out-of-stock' as any)}>
              <LinearGradient colors={['#6366f1', '#3730a3']} style={styles.kpiGradient}>
                <Package size={18} color="rgba(255,255,255,0.8)" />
                <Text style={styles.kpiLabel}>Out of Stock</Text>
                <Text style={styles.kpiValue}>{stats?.outOfStock ?? 0}</Text>
                <Text style={styles.kpiSub}>Needs immediate order</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* 7-Day Cash vs Udhar Trend */}
          {trend.length > 0 && (
            <View style={styles.trendCard}>
              <View style={styles.trendHeader}>
                <Text style={styles.trendTitle}>Last 7 Days Sales</Text>
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: '#f59e0b' }]} />
                    <Text style={styles.legendText}>Cash</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: '#f43f5e' }]} />
                    <Text style={styles.legendText}>Udhar</Text>
                  </View>
                </View>
              </View>
              <View style={styles.barRow}>
                {trend.map((day) => {
                  const cashH = Math.round(((day.cash || 0) / maxTrend) * 64);
                  const udharH = Math.round(((day.udhar || 0) / maxTrend) * 64);
                  return (
                    <View key={day.date} style={styles.barCol}>
                      <View style={styles.barTrack}>
                        {udharH > 0 && (
                          <View style={[styles.barSeg, { height: udharH, backgroundColor: '#f43f5e' }]} />
                        )}
                        {cashH > 0 && (
                          <View style={[styles.barSeg, { height: cashH, backgroundColor: '#f59e0b' }]} />
                        )}
                      </View>
                      <Text style={styles.barLabel}>{day.label}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          <Text style={[styles.sectionTitle, { marginTop: 22 }]}>Quick Actions</Text>
          <View style={styles.actionGrid}>
            {[
              {
                title: 'Scan Udhar Book',
                desc: 'Urdu / Roman / EN AI OCR',
                icon: ScanLine,
                color: Colors.dark.amber,
                route: '/udhar-scanner',
              },
              {
                title: 'Point of Sale',
                desc: 'Cash & Udhar billing',
                icon: ShoppingBag,
                color: Colors.dark.amber,
                route: '/(tabs)/pos',
              },
              {
                title: 'Customers & Khata',
                desc: 'Balances & WhatsApp',
                icon: Users,
                color: Colors.dark.rose,
                route: '/(tabs)/customers',
              },
              {
                title: 'Products',
                desc: 'Browse & edit stock',
                icon: Package,
                color: '#6366f1',
                route: '/(tabs)/inventory',
              },
              {
                title: 'Add Product',
                desc: 'Create new item',
                icon: TrendingUp,
                color: '#10b981',
                route: '/add-product',
              },
              {
                title: 'Bulk CSV Import',
                desc: 'Import product catalog',
                icon: FileText,
                color: '#6366f1',
                route: '/bulk-upload',
              },
              {
                title: 'Categories',
                desc: 'Organize store shelves',
                icon: Layers,
                color: Colors.dark.amber,
                route: '/categories',
              },
              {
                title: 'Stock Refill',
                desc: 'Adjust quantities & logs',
                icon: BarChart2,
                color: '#10b981',
                route: '/stock',
              },
              {
                title: 'Sales Reports',
                desc: 'Revenue, Profit & CSV',
                icon: FileText,
                color: '#6366f1',
                route: '/reports',
              },
              {
                title: 'Analytics',
                desc: 'Live trends & insights',
                icon: ActivityIcon,
                color: Colors.dark.rose,
                route: '/(tabs)/explore',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <TouchableOpacity
                  key={item.title}
                  style={styles.actionCard}
                  onPress={() => router.push(item.route as any)}
                >
                  <View style={[styles.actionIcon, { backgroundColor: `${item.color}18` }]}>
                    <Icon size={20} color={item.color} />
                  </View>
                  <View style={styles.actionInfo}>
                    <Text style={styles.actionTitle}>{item.title}</Text>
                    <Text style={styles.actionDesc}>{item.desc}</Text>
                  </View>
                  <ChevronRight size={18} color="rgba(255,255,255,0.2)" />
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.activityHeader}>
            <Text style={styles.sectionTitle}>Recent Activities</Text>
            <TouchableOpacity onPress={() => router.push('/reports' as any)}>
              <Text style={styles.viewAllText}>View All</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.activityList}>
            {stats?.recentActivity && stats.recentActivity.length > 0 ? (
              stats.recentActivity.map((activity) => (
                <View key={activity.id} style={styles.activityItem}>
                  <View
                    style={[
                      styles.activityIcon,
                      {
                        backgroundColor:
                          activity.type === 'UDHAR' ? 'rgba(244,63,94,0.12)' : 'rgba(16,185,129,0.12)',
                      },
                    ]}
                  >
                    {activity.type === 'UDHAR' ? (
                      <ArrowUpRight size={18} color={Colors.dark.rose} />
                    ) : (
                      <ArrowDownLeft size={18} color="#10b981" />
                    )}
                  </View>
                  <View style={styles.activityInfo}>
                    <Text style={styles.activityName} numberOfLines={1}>
                      {activity.name}
                    </Text>
                    <Text style={styles.activityTime}>
                      {new Date(activity.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                  <View style={styles.activityValue}>
                    <Text
                      style={[
                        styles.activityAmount,
                        { color: activity.type === 'UDHAR' ? Colors.dark.rose : '#10b981' },
                      ]}
                    >
                      {activity.type === 'UDHAR' ? '-' : '+'}
                      {formatPkr(activity.amount)}
                    </Text>
                    <Text style={styles.activityType}>{activity.type}</Text>
                  </View>
                </View>
              ))
            ) : (
              <View style={styles.emptyContainer}>
                <Clock size={34} color="rgba(255,255,255,0.15)" />
                <Text style={styles.emptyText}>No recent activities yet</Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0c0c14',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  greeting: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.55)',
    fontWeight: '600',
  },
  businessName: {
    fontSize: 22,
    fontWeight: '900',
    color: '#fff',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoutBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(244,63,94,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
    marginBottom: 14,
  },
  syncBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  syncBannerText: {
    color: '#fde68a',
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  errorBox: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(244,63,94,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.3)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  errorText: {
    color: '#fda4af',
    fontSize: 13,
    fontWeight: '700',
  },
  retryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#f43f5e',
  },
  retryBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  udharCard: {
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: 22,
  },
  udharGradient: {
    padding: 20,
  },
  udharTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  udharLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  udharValue: {
    color: '#fff',
    fontSize: 30,
    fontWeight: '900',
    marginTop: 4,
  },
  udharIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  udharBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.15)',
  },
  udharStatus: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
  },
  udharAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  udharActionText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 12,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48.3%',
    borderRadius: 18,
    overflow: 'hidden',
  },
  kpiGradient: {
    padding: 14,
    minHeight: 108,
    justifyContent: 'space-between',
  },
  kpiLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 6,
  },
  kpiValue: {
    color: '#fff',
    fontSize: 19,
    fontWeight: '900',
    marginTop: 2,
  },
  kpiSub: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 4,
  },
  trendCard: {
    marginTop: 18,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 20,
    padding: 16,
  },
  trendHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  trendTitle: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
  },
  legendRow: {
    flexDirection: 'row',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 10,
    fontWeight: '700',
  },
  barRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 86,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  barTrack: {
    height: 64,
    justifyContent: 'flex-end',
    alignItems: 'center',
    width: 18,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.04)',
    overflow: 'hidden',
  },
  barSeg: {
    width: '100%',
  },
  barLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 10,
    fontWeight: '700',
  },
  actionGrid: {
    gap: 10,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  actionIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionInfo: {
    flex: 1,
  },
  actionTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },
  actionDesc: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
    marginTop: 2,
  },
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 24,
  },
  viewAllText: {
    color: '#fbbf24',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 12,
  },
  activityList: {
    gap: 10,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  activityIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityInfo: {
    flex: 1,
  },
  activityName: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  activityTime: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 11,
    marginTop: 2,
  },
  activityValue: {
    alignItems: 'flex-end',
  },
  activityAmount: {
    fontSize: 14,
    fontWeight: '900',
  },
  activityType: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 10,
    fontWeight: '800',
  },
  emptyContainer: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 13,
  },
});
