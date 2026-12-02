import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  ScrollView,
  Modal,
  TextInput,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ChevronLeft,
  FileText,
  Wallet,
  TrendingUp,
  Download,
  Users,
  X,
  Search,
  Award,
  PieChart,
  Share2,
} from 'lucide-react-native';
import { api, API_URL } from '../lib/api';
import { Colors } from '../constants/theme';
import { buildLocalDayBounds, formatPkr } from '../lib/formatters';
import { rankSearchMatches } from '../lib/searchRank';

type TabType = 'all' | 'sales' | 'udhar' | 'inventory';
type PeriodType = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

export default function ReportsScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [period, setPeriod] = useState<PeriodType>('today');
  const [downloading, setDownloading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const dateRange = useMemo(() => {
    const now = new Date();
    if (period === 'today') return buildLocalDayBounds(now);
    if (period === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return buildLocalDayBounds(y);
    }
    if (period === 'week') {
      const w = new Date(now);
      w.setDate(w.getDate() - 7);
      return { startDate: buildLocalDayBounds(w).startDate, endDate: buildLocalDayBounds(now).endDate };
    }
    if (period === 'month') {
      const m = new Date(now);
      m.setMonth(m.getMonth() - 1);
      return { startDate: buildLocalDayBounds(m).startDate, endDate: buildLocalDayBounds(now).endDate };
    }
    const s = customStart ? new Date(`${customStart}T00:00:00`) : now;
    const e = customEnd ? new Date(`${customEnd}T23:59:59`) : now;
    return {
      startDate: Number.isNaN(s.getTime()) ? buildLocalDayBounds(now).startDate : buildLocalDayBounds(s).startDate,
      endDate: Number.isNaN(e.getTime()) ? buildLocalDayBounds(now).endDate : buildLocalDayBounds(e).endDate,
    };
  }, [period, customStart, customEnd]);

  const salesQuery = useQuery<any[]>({
    queryKey: ['sales-report-data', dateRange.startDate, dateRange.endDate],
    queryFn: async () => {
      const res = await api.get('/admin/sales-report-data', { params: dateRange });
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 30 * 1000,
  });

  const inventoryQuery = useQuery<any>({
    queryKey: ['admin', 'inventory-value'] as const,
    queryFn: async () => {
      const res = await api.get('/admin/inventory-value');
      return res.data || { products: [], grandTotal: 0 };
    },
    staleTime: 60 * 1000,
  });

  const rawSalesData = useMemo(() => salesQuery.data ?? [], [salesQuery.data]);
  const inventoryData = inventoryQuery.data || { products: [], grandTotal: 0 };

  const handleDownload = async (format: 'xlsx' | 'csv') => {
    setDownloading(true);
    try {
      const token = await AsyncStorage.getItem('token');
      const query = new URLSearchParams({
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        format,
      }).toString();

      const fileUri = `${FileSystem.cacheDirectory}store_sales_${Date.now()}.${format}`;
      const downloadRes = await FileSystem.downloadAsync(`${API_URL}/admin/export-sales?${query}`, fileUri, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (downloadRes.status !== 200) {
        throw new Error(`Export returned HTTP ${downloadRes.status}`);
      }

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloadRes.uri, {
          mimeType:
            format === 'xlsx'
              ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
              : 'text/csv',
          dialogTitle: `Store Sales Report (${format.toUpperCase()})`,
        });
      } else {
        Alert.alert('Downloaded', `Saved to ${downloadRes.uri}`);
      }
    } catch (error: any) {
      Alert.alert('Export Error', error?.message || 'Failed to download report');
    } finally {
      setDownloading(false);
    }
  };

  const filteredSalesData = useMemo(() => {
    const byTab = rawSalesData.filter((s: any) => {
      if (activeTab === 'sales') return s.type === 'CASH';
      if (activeTab === 'udhar') return s.type === 'UDHAR';
      return true;
    });
    return rankSearchMatches(byTab, searchQuery, (s) => [s.customer, s.type]);
  }, [rawSalesData, activeTab, searchQuery]);

  const metrics = useMemo(() => {
    const totalRevenue = filteredSalesData.reduce((acc, s) => acc + (s.total || 0), 0);
    const totalProfit = filteredSalesData.reduce((acc, s) => acc + (s.profit || 0), 0);
    const totalCount = filteredSalesData.length;
    const profitMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
    const avgOrderValue = totalCount > 0 ? totalRevenue / totalCount : 0;

    const cashSales = rawSalesData.filter((s: any) => s.type === 'CASH');
    const udharSales = rawSalesData.filter((s: any) => s.type === 'UDHAR');
    return {
      totalRevenue,
      totalProfit,
      totalCount,
      profitMargin,
      avgOrderValue,
      cashTotal: cashSales.reduce((acc, s) => acc + (s.total || 0), 0),
      udharTotal: udharSales.reduce((acc, s) => acc + (s.total || 0), 0),
      cashCount: cashSales.length,
      udharCount: udharSales.length,
    };
  }, [filteredSalesData, rawSalesData]);

  const topProducts = useMemo(() => {
    const map: Record<string, { name: string; quantity: number; unit: string; total: number }> = {};
    filteredSalesData.forEach((sale: any) => {
      sale.itemDetails?.forEach((item: any) => {
        const key = `${item.name}-${item.unit}`;
        if (!map[key]) map[key] = { name: item.name, quantity: 0, unit: item.unit, total: 0 };
        map[key].quantity += item.quantity || 0;
        map[key].total += item.total || 0;
      });
    });
    return Object.values(map).sort((a, b) => b.total - a.total).slice(0, 5);
  }, [filteredSalesData]);

  const shareReceipt = (rec: any) => {
    const text = [
      `${rec.type} SALE RECEIPT`,
      `Customer: ${rec.customer || 'Walk-in Customer'}`,
      `Date: ${new Date(rec.date).toLocaleString()}`,
      ...(rec.itemDetails || []).map(
        (d: any) => `- ${d.name} (${d.quantity} ${d.unit}) = ${formatPkr(d.total || 0)}`
      ),
      `Total: ${formatPkr(rec.total || 0)}`,
    ].join('\n');
    Share.share({ message: text }).catch(() => {});
  };

  const loading = salesQuery.isLoading || inventoryQuery.isLoading;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <ChevronLeft size={26} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Sales & Stock Reports</Text>
          <Text style={styles.subtitle}>PKT local-time filtered analytics</Text>
        </View>
        {activeTab !== 'inventory' && (
          <TouchableOpacity
            style={styles.downloadBtn}
            onPress={() =>
              Alert.alert('Download Sales Report', 'Choose format:', [
                { text: 'Excel (.xlsx)', onPress: () => handleDownload('xlsx') },
                { text: 'CSV (.csv)', onPress: () => handleDownload('csv') },
                { text: 'Cancel', style: 'cancel' },
              ])
            }
            disabled={downloading}
          >
            {downloading ? (
              <ActivityIndicator size="small" color={Colors.dark.amber} />
            ) : (
              <Download size={20} color={Colors.dark.amber} />
            )}
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.tabContainer}>
        {[
          { id: 'all' as const, label: 'All', icon: PieChart, color: '#6366f1' },
          { id: 'sales' as const, label: 'Cash', icon: TrendingUp, color: '#f59e0b' },
          { id: 'udhar' as const, label: 'Udhar', icon: Users, color: '#f43f5e' },
          { id: 'inventory' as const, label: 'Stock Assets', icon: Wallet, color: '#10b981' },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              style={[styles.tab, active && { backgroundColor: t.color }]}
              onPress={() => setActiveTab(t.id)}
            >
              <Icon size={14} color={active ? '#0a0a0f' : 'rgba(255,255,255,0.5)'} />
              <Text style={[styles.tabText, active && { color: '#0a0a0f', fontWeight: '900' }]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {activeTab !== 'inventory' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodRow}>
          {[
            { label: 'Today', value: 'today' as PeriodType },
            { label: 'Yesterday', value: 'yesterday' as PeriodType },
            { label: 'Last 7 Days', value: 'week' as PeriodType },
            { label: 'Last 30 Days', value: 'month' as PeriodType },
            { label: 'Custom Dates', value: 'custom' as PeriodType },
          ].map((p) => (
            <TouchableOpacity
              key={p.value}
              style={[styles.periodBtn, period === p.value && styles.periodBtnActive]}
              onPress={() => {
                if (p.value === 'custom') setDateModalVisible(true);
                else setPeriod(p.value);
              }}
            >
              <Text style={[styles.periodText, period === p.value && styles.periodTextActive]}>
                {p.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={salesQuery.isRefetching || inventoryQuery.isRefetching}
            onRefresh={() => {
              salesQuery.refetch();
              inventoryQuery.refetch();
            }}
            tintColor="#fbbf24"
          />
        }
        contentContainerStyle={{ paddingBottom: 50 }}
      >
        {activeTab !== 'inventory' ? (
          <View style={styles.metricsContainer}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Sales Revenue</Text>
                <Text style={styles.summaryValue}>{formatPkr(metrics.totalRevenue)}</Text>
                <Text style={styles.summaryCount}>{metrics.totalCount} bills</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Net Profit</Text>
                <Text style={[styles.summaryValue, { color: '#10b981' }]}>
                  {formatPkr(metrics.totalProfit)}
                </Text>
                <Text style={styles.summaryCount}>{metrics.profitMargin.toFixed(1)}% margin</Text>
              </View>
            </View>

            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Cash vs Udhar</Text>
                <Text style={[styles.summaryValue, { fontSize: 15, color: '#22d3ee' }]}>
                  {formatPkr(metrics.cashTotal)} / {formatPkr(metrics.udharTotal)}
                </Text>
                <Text style={styles.summaryCount}>
                  {metrics.cashCount} cash · {metrics.udharCount} udhar
                </Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Avg Bill Value</Text>
                <Text style={[styles.summaryValue, { color: '#a78bfa' }]}>
                  {formatPkr(Math.round(metrics.avgOrderValue))}
                </Text>
                <Text style={styles.summaryCount}>per order</Text>
              </View>
            </View>
          </View>
        ) : (
          <LinearGradient colors={['rgba(245,158,11,0.14)', 'rgba(245,158,11,0.04)']} style={styles.inventoryHeader}>
            <View>
              <Text style={styles.summaryLabel}>Total Stock Valuation</Text>
              <Text style={[styles.summaryValue, { color: Colors.dark.amber, fontSize: 24 }]}>
                {formatPkr(inventoryData.grandTotal || 0)}
              </Text>
              <Text style={styles.summaryCount}>Cost valuation across all stock</Text>
            </View>
          </LinearGradient>
        )}

        {!loading && activeTab !== 'inventory' && topProducts.length > 0 && (
          <View style={styles.summarySection}>
            <View style={styles.sectionHeaderRow}>
              <Award size={15} color={Colors.dark.amber} />
              <Text style={styles.summaryTitle}>Top Selling Products</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {topProducts.map((item, idx) => (
                <View key={idx} style={styles.summaryItemCard}>
                  <Text style={styles.rankText}>#{idx + 1}</Text>
                  <Text style={styles.summaryItemName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.summaryItemQty}>
                    {item.quantity} {item.unit}
                  </Text>
                  <Text style={styles.summaryItemTotal}>{formatPkr(item.total)}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {activeTab !== 'inventory' && (
          <View style={styles.searchSection}>
            <View style={styles.searchContainer}>
              <Search size={17} color="rgba(255,255,255,0.35)" style={{ marginRight: 8 }} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search by customer or CASH/UDHAR..."
                placeholderTextColor="rgba(255,255,255,0.35)"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <X size={17} color="rgba(255,255,255,0.5)" />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {loading ? (
          <ActivityIndicator size="large" color={Colors.dark.amber} style={{ marginTop: 40 }} />
        ) : (
          <View style={{ paddingHorizontal: 18 }}>
            {activeTab === 'inventory' ? (
              (inventoryData.products || []).map((item: any) => (
                <View key={item.id} style={styles.inventoryCard}>
                  <View style={styles.inventoryIcon}>
                    <Text style={styles.inventoryLetter}>{(item.name || '?').charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.productName}>{item.name}</Text>
                    <Text style={styles.categoryBadge}>
                      {item.category || 'General'} · {item.stock} {item.unit}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.inventoryValue}>{formatPkr(item.value || 0)}</Text>
                    <Text style={styles.costText}>@ Rs.{Number(item.costPerUnit || 0).toFixed(1)}</Text>
                  </View>
                </View>
              ))
            ) : filteredSalesData.length > 0 ? (
              filteredSalesData.map((item: any) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.transactionCard}
                  onPress={() => setSelectedReceipt(item)}
                >
                  <View style={styles.cardTop}>
                    <View
                      style={[
                        styles.typeBadge,
                        { backgroundColor: item.type === 'CASH' ? 'rgba(245,158,11,0.14)' : 'rgba(244,63,94,0.14)' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeText,
                          { color: item.type === 'CASH' ? Colors.dark.amber : Colors.dark.rose },
                        ]}
                      >
                        {item.type}
                      </Text>
                    </View>
                    <Text style={styles.dateText}>
                      {new Date(item.date).toLocaleDateString()} ·{' '}
                      {new Date(item.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                  <Text style={styles.customerLabel}>{item.customer || 'Walk-in Customer'}</Text>
                  {item.itemDetails?.slice(0, 3).map((d: any, idx: number) => (
                    <View key={idx} style={styles.detailRow}>
                      <Text style={styles.detailName} numberOfLines={1}>
                        {d.name}
                      </Text>
                      <Text style={styles.detailQty}>
                        {d.quantity} {d.unit}
                      </Text>
                      <Text style={styles.detailPrice}>{formatPkr(d.total || 0)}</Text>
                    </View>
                  ))}
                  <View style={styles.cardFooter}>
                    <Text style={styles.profitValue}>Profit: {formatPkr(item.profit || 0)}</Text>
                    <Text style={styles.totalValue}>{formatPkr(item.total || 0)}</Text>
                  </View>
                </TouchableOpacity>
              ))
            ) : (
              <View style={styles.emptyContainer}>
                <FileText size={48} color="rgba(255,255,255,0.14)" />
                <Text style={styles.emptyTitle}>No transactions in this range</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Receipt Detail Modal */}
      <Modal
        visible={Boolean(selectedReceipt)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedReceipt(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.receiptContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Sales Receipt</Text>
                <Text style={styles.subtitle}>
                  {selectedReceipt?.date ? new Date(selectedReceipt.date).toLocaleString() : ''}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedReceipt(null)}>
                <X size={22} color="#fff" />
              </TouchableOpacity>
            </View>
            {selectedReceipt && (
              <ScrollView style={{ maxHeight: 380 }}>
                <Text style={styles.customerLabel}>{selectedReceipt.customer || 'Walk-in Customer'}</Text>
                {selectedReceipt.itemDetails?.map((d: any, i: number) => (
                  <View key={i} style={styles.receiptItemRow}>
                    <Text style={styles.detailName}>
                      {d.name} ({d.quantity} {d.unit})
                    </Text>
                    <Text style={styles.detailPrice}>{formatPkr(d.total || 0)}</Text>
                  </View>
                ))}
                <View style={[styles.cardFooter, { marginTop: 14 }]}>
                  <Text style={styles.profitValue}>Profit: {formatPkr(selectedReceipt.profit || 0)}</Text>
                  <Text style={styles.totalValue}>{formatPkr(selectedReceipt.total || 0)}</Text>
                </View>
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              {selectedReceipt && (
                <TouchableOpacity style={styles.shareBtn} onPress={() => shareReceipt(selectedReceipt)}>
                  <Share2 size={16} color="#0a0a0f" />
                  <Text style={styles.shareBtnText}>Share Receipt</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.closeModalBtn} onPress={() => setSelectedReceipt(null)}>
                <Text style={styles.closeModalText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Custom Date Modal */}
      <Modal
        visible={dateModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setDateModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.receiptContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Custom Date Range</Text>
              <TouchableOpacity onPress={() => setDateModalVisible(false)}>
                <X size={22} color="rgba(255,255,255,0.6)" />
              </TouchableOpacity>
            </View>
            <Text style={styles.summaryLabel}>Start Date (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.dateInput}
              value={customStart}
              onChangeText={setCustomStart}
              placeholder="2026-12-01"
              placeholderTextColor="rgba(255,255,255,0.3)"
            />
            <Text style={[styles.summaryLabel, { marginTop: 12 }]}>End Date (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.dateInput}
              value={customEnd}
              onChangeText={setCustomEnd}
              placeholder="2026-12-02"
              placeholderTextColor="rgba(255,255,255,0.3)"
            />
            <TouchableOpacity
              style={[styles.shareBtn, { marginTop: 18 }]}
              onPress={() => {
                if (!customStart || !customEnd) {
                  Alert.alert('Required', 'Please enter both start and end dates.');
                  return;
                }
                setPeriod('custom');
                setDateModalVisible(false);
              }}
            >
              <Text style={styles.shareBtnText}>Apply Filter</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0c0c14' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    backgroundColor: '#151722',
  },
  backButton: { marginRight: 12 },
  title: { fontSize: 19, fontWeight: '900', color: '#fff' },
  subtitle: { fontSize: 11, color: 'rgba(255,255,255,0.5)', marginTop: 2 },
  downloadBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(245,158,11,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabContainer: { flexDirection: 'row', paddingHorizontal: 18, paddingTop: 12, gap: 6 },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tabText: { color: 'rgba(255,255,255,0.65)', fontSize: 11, fontWeight: '800' },
  periodRow: { paddingHorizontal: 18, paddingVertical: 12, gap: 8 },
  periodBtn: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  periodBtnActive: { backgroundColor: '#f59e0b' },
  periodText: { color: 'rgba(255,255,255,0.65)', fontSize: 12, fontWeight: '700' },
  periodTextActive: { color: '#0a0a0f', fontWeight: '900' },
  metricsContainer: { paddingHorizontal: 18, gap: 10, marginBottom: 14 },
  summaryRow: { flexDirection: 'row', gap: 10 },
  summaryCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  summaryLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: '700' },
  summaryValue: { color: '#fbbf24', fontSize: 20, fontWeight: '900', marginTop: 4 },
  summaryCount: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 3 },
  inventoryHeader: {
    marginHorizontal: 18,
    marginBottom: 14,
    marginTop: 12,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
  },
  summarySection: { paddingHorizontal: 18, marginBottom: 14 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  summaryTitle: { color: '#fff', fontSize: 14, fontWeight: '800' },
  summaryItemCard: {
    width: 136,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  rankText: { color: '#fbbf24', fontSize: 11, fontWeight: '900', marginBottom: 4 },
  summaryItemName: { color: '#fff', fontSize: 13, fontWeight: '800' },
  summaryItemQty: { color: 'rgba(255,255,255,0.5)', fontSize: 11, marginTop: 2 },
  summaryItemTotal: { color: '#34d399', fontSize: 13, fontWeight: '900', marginTop: 6 },
  searchSection: { paddingHorizontal: 18, marginBottom: 12 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 13,
    paddingHorizontal: 12,
    height: 46,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  transactionCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  typeText: { fontSize: 10, fontWeight: '900' },
  dateText: { color: 'rgba(255,255,255,0.45)', fontSize: 11 },
  customerLabel: { color: '#fff', fontSize: 15, fontWeight: '800', marginBottom: 8 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  detailName: { flex: 1, color: 'rgba(255,255,255,0.75)', fontSize: 12 },
  detailQty: { color: 'rgba(255,255,255,0.45)', fontSize: 12 },
  detailPrice: { color: '#fff', fontSize: 12, fontWeight: '800' },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  profitValue: { color: '#10b981', fontSize: 13, fontWeight: '800' },
  totalValue: { color: '#fbbf24', fontSize: 15, fontWeight: '900' },
  inventoryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    padding: 13,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  inventoryIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(245,158,11,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  inventoryLetter: { color: '#fbbf24', fontWeight: '900' },
  productName: { color: '#fff', fontSize: 14, fontWeight: '800' },
  categoryBadge: { color: 'rgba(255,255,255,0.5)', fontSize: 11, marginTop: 2 },
  inventoryValue: { color: '#fbbf24', fontSize: 14, fontWeight: '900' },
  costText: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 2 },
  emptyContainer: { paddingVertical: 60, alignItems: 'center', gap: 10 },
  emptyTitle: { color: 'rgba(255,255,255,0.45)', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 20 },
  receiptContent: {
    backgroundColor: '#131420',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  receiptItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  shareBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#f59e0b',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  shareBtnText: { color: '#0a0a0f', fontWeight: '900', fontSize: 14 },
  closeModalBtn: {
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeModalText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  dateInput: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    height: 46,
    paddingHorizontal: 12,
    color: '#fff',
    marginTop: 6,
  },
});
