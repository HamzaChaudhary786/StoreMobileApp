import React from 'react';
import { StyleSheet, View, Text, ScrollView, RefreshControl, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { TrendingUp, ShoppingBag, Users, DollarSign, FileText, AlertCircle } from 'lucide-react-native';
import { api } from '../../lib/api';
import { Colors } from '../../constants/theme';
import { MOBILE_QUERY_KEYS } from '../../lib/queryClient';
import { formatPkr } from '../../lib/formatters';

export default function AnalyticsScreen() {
  const router = useRouter();

  const statsQuery = useQuery<any>({
    queryKey: MOBILE_QUERY_KEYS.stats,
    queryFn: async () => {
      const response = await api.get('/admin/stats');
      return response.data;
    },
    staleTime: 60 * 1000,
  });

  const stats = statsQuery.data || {};
  const trend: Array<{ date: string; label: string; cash: number; udhar: number; total: number }> =
    stats.dailyTrend || [];
  const maxTotal = Math.max(1, ...trend.map((d) => d.total || 0));

  const todayTotal = Number(stats.todayRevenue || 0);
  const todayCash = Number(stats.todayCashRevenue || 0);
  const todayUdhar = Number(stats.todayUdharRevenue || 0);
  const cashPct = todayTotal > 0 ? Math.round((todayCash / todayTotal) * 100) : 0;
  const udharPct = todayTotal > 0 ? 100 - cashPct : 0;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={statsQuery.isRefetching}
            onRefresh={() => statsQuery.refetch()}
            tintColor="#fbbf24"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Analytics</Text>
          <TouchableOpacity style={styles.detailedReportsBtn} onPress={() => router.push('/reports' as any)}>
            <FileText size={16} color={Colors.dark.amber} />
            <Text style={styles.detailedReportsText}>Full Reports</Text>
          </TouchableOpacity>
        </View>

        {statsQuery.isError && !statsQuery.data && (
          <View style={styles.errorBox}>
            <AlertCircle size={16} color="#fda4af" />
            <Text style={styles.errorText}>Unable to fetch live analytics.</Text>
            <TouchableOpacity onPress={() => statsQuery.refetch()}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.grid}>
          <View style={styles.statCard}>
            <View style={[styles.iconBox, { backgroundColor: 'rgba(245,158,11,0.14)' }]}>
              <DollarSign size={20} color={Colors.dark.amber} />
            </View>
            <Text style={styles.statLabel}>Today Revenue</Text>
            <Text style={styles.statValue}>{formatPkr(todayTotal)}</Text>
          </View>

          <View style={styles.statCard}>
            <View style={[styles.iconBox, { backgroundColor: 'rgba(16,185,129,0.14)' }]}>
              <TrendingUp size={20} color="#10b981" />
            </View>
            <Text style={styles.statLabel}>Today Profit</Text>
            <Text style={[styles.statValue, { color: '#34d399' }]}>{formatPkr(stats.todayProfit || 0)}</Text>
          </View>

          <View style={styles.statCard}>
            <View style={[styles.iconBox, { backgroundColor: 'rgba(99,102,241,0.14)' }]}>
              <Users size={20} color="#818cf8" />
            </View>
            <Text style={styles.statLabel}>Total Customers</Text>
            <Text style={styles.statValue}>{stats.totalCustomers ?? 0}</Text>
          </View>

          <View style={styles.statCard}>
            <View style={[styles.iconBox, { backgroundColor: 'rgba(244,63,94,0.14)' }]}>
              <ShoppingBag size={20} color={Colors.dark.rose} />
            </View>
            <Text style={styles.statLabel}>Active Products</Text>
            <Text style={styles.statValue}>{stats.totalProducts ?? 0}</Text>
          </View>
        </View>

        {/* Cash vs Udhar Ratio */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Today Collection Split</Text>
          <View style={styles.splitRow}>
            <Text style={styles.splitLabel}>Cash: {cashPct}% ({formatPkr(todayCash)})</Text>
            <Text style={[styles.splitLabel, { color: '#fb7185' }]}>
              Udhar: {udharPct}% ({formatPkr(todayUdhar)})
            </Text>
          </View>
          <View style={styles.splitBarTrack}>
            <View style={[styles.splitBarCash, { flex: Math.max(cashPct, 1) }]} />
            {udharPct > 0 && <View style={[styles.splitBarUdhar, { flex: udharPct }]} />}
          </View>
        </View>

        {/* 7-Day Real Trend Bars */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>7-Day Revenue Breakdown</Text>
          {trend.length === 0 ? (
            <Text style={styles.emptyHint}>No 7-day trend data loaded yet. Pull down to refresh.</Text>
          ) : (
            <View style={styles.chartBarGroup}>
              {trend.map((day) => {
                const hCash = Math.round(((day.cash || 0) / maxTotal) * 110);
                const hUdhar = Math.round(((day.udhar || 0) / maxTotal) * 110);
                return (
                  <View key={day.date} style={styles.barColumn}>
                    <Text style={styles.barValueLabel}>
                      {day.total >= 1000 ? `${(day.total / 1000).toFixed(1)}k` : Math.round(day.total)}
                    </Text>
                    <View style={styles.barStack}>
                      {hUdhar > 0 && (
                        <View style={{ height: hUdhar, width: 18, backgroundColor: '#f43f5e' }} />
                      )}
                      {hCash > 0 && (
                        <View style={{ height: hCash, width: 18, backgroundColor: '#f59e0b' }} />
                      )}
                    </View>
                    <Text style={styles.chartLabel}>{day.label}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Live Insights */}
        <View style={[styles.card, { marginBottom: 32 }]}>
          <Text style={styles.sectionTitle}>Store Health Insights</Text>
          <Text style={styles.insightText}>
            Outstanding Udhar is{' '}
            <Text style={{ color: '#fb7185', fontWeight: '800' }}>{formatPkr(stats.totalUdhar || 0)}</Text>{' '}
            across{' '}
            <Text style={{ color: '#fff', fontWeight: '800' }}>{stats.activeDebtorsCount ?? 0}</Text>{' '}
            customers. Total stock valuation sits at{' '}
            <Text style={{ color: '#fbbf24', fontWeight: '800' }}>{formatPkr(stats.totalStockValue || 0)}</Text>, with{' '}
            <Text style={{ color: '#f43f5e', fontWeight: '800' }}>
              {(stats.lowStock || 0) + (stats.outOfStock || 0)}
            </Text>{' '}
            items needing restock.
          </Text>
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
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: '#fff',
  },
  detailedReportsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245,158,11,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
  },
  detailedReportsText: {
    color: Colors.dark.amber,
    fontSize: 12,
    fontWeight: '800',
  },
  errorBox: {
    marginHorizontal: 20,
    marginBottom: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(244,63,94,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    color: '#fda4af',
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  retryText: {
    color: '#fff',
    fontWeight: '900',
    fontSize: 12,
  },
  grid: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    width: '48.3%',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  statLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 11,
    fontWeight: '700',
  },
  statValue: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '900',
    marginTop: 4,
  },
  card: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 12,
  },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  splitLabel: {
    color: '#fbbf24',
    fontSize: 11,
    fontWeight: '800',
  },
  splitBarTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.06)',
    flexDirection: 'row',
    overflow: 'hidden',
  },
  splitBarCash: {
    backgroundColor: '#f59e0b',
  },
  splitBarUdhar: {
    backgroundColor: '#f43f5e',
  },
  chartBarGroup: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 150,
    paddingTop: 12,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  barValueLabel: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 9,
    fontWeight: '700',
  },
  barStack: {
    height: 110,
    width: 18,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartLabel: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 11,
    fontWeight: '700',
  },
  emptyHint: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 12,
  },
  insightText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
    lineHeight: 20,
  },
});
