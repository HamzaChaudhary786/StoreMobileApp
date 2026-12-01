import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet, View, Text, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator, Platform, Alert, ScrollView, Modal, TextInput
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as SecureStore from 'expo-secure-store';
import { api } from '../lib/api';
import { Colors } from '../constants/theme';
import {
  ChevronLeft, FileText, Wallet, TrendingUp, Download,
  Calendar, Users, Filter, X, CheckCircle, Search, Award,
  DollarSign, PieChart, ShoppingBag, ArrowUpRight, ChevronRight, Info, Layers
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';

const BASE_URL = 'https://store-manage-backend.vercel.app/api';

type TabType = 'all' | 'sales' | 'udhar' | 'inventory';
type PeriodType = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

export default function ReportsScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [period, setPeriod] = useState<PeriodType>('today');
  const [rawSalesData, setRawSalesData] = useState<any[]>([]);
  const [inventoryData, setInventoryData] = useState<any>({ products: [], grandTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);

  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const getDateRange = (p: PeriodType) => {
    const now = new Date();
    const start = new Date(now);
    const end = new Date(now);

    if (p === 'today') {
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
    } else if (p === 'yesterday') {
      start.setDate(start.getDate() - 1);
      start.setHours(0, 0, 0, 0);
      end.setDate(end.getDate() - 1);
      end.setHours(23, 59, 59, 999);
    } else if (p === 'week') {
      start.setDate(start.getDate() - 7);
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
    } else if (p === 'month') {
      start.setMonth(start.getMonth() - 1);
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
    }

    const formatDate = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    let startStr = formatDate(start);
    let endStr = formatDate(end);

    if (p === 'custom') {
      startStr = customStart || startStr;
      endStr = customEnd || endStr;
    }

    return {
      startDate: `${startStr}T00:00:00.000Z`,
      endDate: `${endStr}T23:59:59.999Z`,
    };
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const range = getDateRange(period);
      const [salesRes, invRes] = await Promise.all([
        api.get('/admin/sales-report-data', { params: range }),
        api.get('/admin/inventory-value')
      ]);

      setRawSalesData(salesRes.data || []);
      setInventoryData(invRes.data || { products: [], grandTotal: 0 });
    } catch (error) {
      console.error('Failed to fetch analytics data', error);
      Alert.alert('Error', 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  }, [period, customStart, customEnd]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData().then(() => setRefreshing(false));
  };

  const handleDownload = async (format: 'xlsx' | 'csv') => {
    setDownloading(true);
    try {
      const token = await SecureStore.getItemAsync('authToken');
      const range = getDateRange(period);
      const params = new URLSearchParams({
        period,
        startDate: range.startDate,
        endDate: range.endDate,
        format,
      });
      const url = `${BASE_URL}/admin/export-sales?${params.toString()}`;
      const fileName = `Sales_Report_${period}_${new Date().toISOString().split('T')[0]}.${format}`;
      const fs = FileSystem as any;
      const dir: string = fs.documentDirectory || fs.cacheDirectory || '';
      const fileUri = dir + fileName;

      const { uri } = await fs.downloadAsync(url, fileUri, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv',
          dialogTitle: `Sales Report - ${format.toUpperCase()}`,
        });
      } else {
        Alert.alert('Saved', `Report saved to: ${uri}`);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to download report.');
    } finally {
      setDownloading(false);
    }
  };

  const filteredSalesData = useMemo(() => {
    let list = rawSalesData;
    if (activeTab === 'sales') {
      list = list.filter((s: any) => s.type === 'CASH');
    } else if (activeTab === 'udhar') {
      list = list.filter((s: any) => s.type === 'UDHAR');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((s: any) => {
        const custMatch = (s.customer || '').toLowerCase().includes(q);
        const typeMatch = (s.type || '').toLowerCase().includes(q);
        return custMatch || typeMatch;
      });
    }
    return list;
  }, [rawSalesData, activeTab, searchQuery]);

  const metrics = useMemo(() => {
    const totalRevenue = filteredSalesData.reduce((acc, s) => acc + (s.total || 0), 0);
    const totalProfit = filteredSalesData.reduce((acc, s) => acc + (s.profit || 0), 0);
    const totalCount = filteredSalesData.length;
    const profitMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
    const avgOrderValue = totalCount > 0 ? totalRevenue / totalCount : 0;

    const cashSales = rawSalesData.filter((s: any) => s.type === 'CASH');
    const udharSales = rawSalesData.filter((s: any) => s.type === 'UDHAR');
    
    const cashTotal = cashSales.reduce((acc, s) => acc + (s.total || 0), 0);
    const udharTotal = udharSales.reduce((acc, s) => acc + (s.total || 0), 0);

    return { totalRevenue, totalProfit, totalCount, profitMargin, avgOrderValue, cashTotal, udharTotal, cashCount: cashSales.length, udharCount: udharSales.length };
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

  const PeriodButton = ({ label, value }: { label: string; value: PeriodType }) => (
    <TouchableOpacity
      style={[styles.periodBtn, period === value && styles.periodBtnActive]}
      onPress={() => {
        if (value === 'custom') setDateModalVisible(true);
        else setPeriod(value);
      }}
    >
      <Text style={[styles.periodText, period === value && styles.periodTextActive]}>{label}</Text>
    </TouchableOpacity>
  );

  const renderSalesItem = ({ item }: { item: any }) => (
    <TouchableOpacity style={styles.transactionCard} onPress={() => setSelectedReceipt(item)} activeOpacity={0.8}>
      <View style={styles.cardTop}>
        <View style={[styles.typeBadge, { backgroundColor: item.type === 'CASH' ? 'rgba(245,158,11,0.12)' : 'rgba(244,63,94,0.12)' }]}>
          <Text style={[styles.typeText, { color: item.type === 'CASH' ? Colors.dark.amber : Colors.dark.rose }]}>{item.type}</Text>
        </View>
        <Text style={styles.dateText}>{new Date(item.date).toLocaleDateString()} {new Date(item.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
      </View>
      <Text style={styles.customerLabel}>{item.customer || 'Walk-in Customer'}</Text>
      <View style={styles.itemDetailsList}>
        {item.itemDetails?.slice(0, 3).map((detail: any, idx: number) => (
          <View key={idx} style={styles.detailRow}>
            <Text style={styles.detailName}>{detail.name}</Text>
            <Text style={styles.detailQty}>{detail.quantity} {detail.unit}</Text>
            <Text style={styles.detailPrice}>₨{(detail.total || 0).toLocaleString()}</Text>
          </View>
        ))}
        {(item.itemDetails?.length || 0) > 3 && <Text style={styles.moreItemsText}>+ {(item.itemDetails?.length || 0) - 3} more items...</Text>}
      </View>
      <View style={styles.cardFooter}>
        <View><Text style={styles.footerLabel}>PROFIT</Text><Text style={styles.profitValue}>₨{(item.profit || 0).toLocaleString()}</Text></View>
        <View style={{ alignItems: 'flex-end' }}><Text style={styles.footerLabel}>TOTAL</Text><Text style={styles.totalValue}>₨{(item.total || 0).toLocaleString()}</Text></View>
      </View>
    </TouchableOpacity>
  );

  const renderInventoryItem = ({ item }: { item: any }) => (
    <View style={styles.inventoryCard}>
      <View style={styles.inventoryIcon}><Text style={styles.inventoryLetter}>{item.name.charAt(0).toUpperCase()}</Text></View>
      <View style={{ flex: 1 }}><Text style={styles.productName}>{item.name}</Text><Text style={styles.categoryBadge}>{item.category || 'General'} • {item.stock} {item.unit}</Text></View>
      <View style={{ alignItems: 'flex-end' }}><Text style={styles.inventoryValue}>₨{(item.value || 0).toLocaleString()}</Text><Text style={styles.costText}>@ ₨{(item.costPerUnit || 0).toFixed(1)}</Text></View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}><ChevronLeft size={28} color="#fff" /></TouchableOpacity>
        <View style={{ flex: 1 }}><Text style={styles.title}>Analytics & Reports</Text><Text style={styles.subtitle}>Insights, trends & data export</Text></View>
        {activeTab !== 'inventory' && (
          <TouchableOpacity style={styles.downloadBtn} onPress={() => { Alert.alert('Download Sales Report', 'Select format:', [{ text: 'Excel (.xlsx)', onPress: () => handleDownload('xlsx') }, { text: 'CSV (.csv)', onPress: () => handleDownload('csv') }, { text: 'Cancel', style: 'cancel' }]); }} disabled={downloading}>{downloading ? <ActivityIndicator size="small" color={Colors.dark.amber} /> : <Download size={22} color={Colors.dark.amber} />}</TouchableOpacity>
        )}
      </View>

      <View style={styles.tabContainer}>
        <TouchableOpacity style={[styles.tab, activeTab === 'all' && styles.activeTabPurple]} onPress={() => setActiveTab('all')}><PieChart size={15} color={activeTab === 'all' ? '#fff' : 'rgba(255,255,255,0.4)'} /><Text style={[styles.tabText, activeTab === 'all' && styles.activeTabText]}>All Overview</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.tab, activeTab === 'sales' && styles.activeTab]} onPress={() => setActiveTab('sales')}><TrendingUp size={15} color={activeTab === 'sales' ? '#fff' : 'rgba(255,255,255,0.4)'} /><Text style={[styles.tabText, activeTab === 'sales' && styles.activeTabText]}>Cash</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.tab, activeTab === 'udhar' && styles.activeTabRed]} onPress={() => setActiveTab('udhar')}><Users size={15} color={activeTab === 'udhar' ? '#fff' : 'rgba(255,255,255,0.4)'} /><Text style={[styles.tabText, activeTab === 'udhar' && styles.activeTabText]}>Udhar</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.tab, activeTab === 'inventory' && styles.activeTabGreen]} onPress={() => setActiveTab('inventory')}><Wallet size={15} color={activeTab === 'inventory' ? '#fff' : 'rgba(255,255,255,0.4)'} /><Text style={[styles.tabText, activeTab === 'inventory' && styles.activeTabText]}>Stock Assets</Text></TouchableOpacity>
      </View>

      {activeTab !== 'inventory' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodRow}>
          <PeriodButton label="Today" value="today" />
          <PeriodButton label="Yesterday" value="yesterday" />
          <PeriodButton label="This Week" value="week" />
          <PeriodButton label="This Month" value="month" />
          <PeriodButton label="📅 Custom Date" value="custom" />
        </ScrollView>
      )}

      <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" />} contentContainerStyle={{ paddingBottom: 60 }}>
        {activeTab !== 'inventory' ? (
          <View style={styles.metricsContainer}>
            <View style={styles.summaryRow}>
              <LinearGradient colors={['rgba(245,158,11,0.15)', 'rgba(245,158,11,0.05)']} style={styles.summaryCard}><Text style={styles.summaryLabel}>Total Sales Revenue</Text><Text style={styles.summaryValue}>₨{metrics.totalRevenue.toLocaleString()}</Text><Text style={styles.summaryCount}>{metrics.totalCount} total orders</Text></LinearGradient>
              <LinearGradient colors={['rgba(16,185,129,0.15)', 'rgba(16,185,129,0.05)']} style={styles.summaryCard}><Text style={styles.summaryLabel}>Net Profit</Text><Text style={[styles.summaryValue, { color: '#10b981' }]}>₨{metrics.totalProfit.toLocaleString()}</Text><Text style={styles.summaryCount}>{metrics.totalRevenue > 0 ? `${metrics.profitMargin.toFixed(1)}% net margin` : '0% margin'}</Text></LinearGradient>
            </View>
            <View style={styles.summaryRow}>
              <LinearGradient colors={['rgba(139,92,246,0.15)', 'rgba(139,92,246,0.05)']} style={styles.summaryCard}><Text style={styles.summaryLabel}>Average Sale Value</Text><Text style={[styles.summaryValue, { color: '#a78bfa' }]}>₨{Math.round(metrics.avgOrderValue).toLocaleString()}</Text><Text style={styles.summaryCount}>per transaction</Text></LinearGradient>
              <LinearGradient colors={['rgba(6,182,212,0.15)', 'rgba(6,182,212,0.05)']} style={styles.summaryCard}><Text style={styles.summaryLabel}>Cash vs Udhar Split</Text><Text style={[styles.summaryValue, { color: '#22d3ee', fontSize: 16 }]}>₨{metrics.cashTotal.toLocaleString()} / ₨{metrics.udharTotal.toLocaleString()}</Text><Text style={styles.summaryCount}>Cash ({metrics.cashCount}) • Udhar ({metrics.udharCount})</Text></LinearGradient>
            </View>
          </View>
        ) : (
          <LinearGradient colors={['rgba(245,158,11,0.12)', 'rgba(245,158,11,0.04)']} style={styles.inventoryHeader}>
            <View><Text style={styles.summaryLabel}>Total Stock Valuation</Text><Text style={[styles.summaryValue, { color: Colors.dark.amber, fontSize: 26 }]}>₨{(inventoryData.grandTotal || 0).toLocaleString()}</Text><Text style={styles.summaryCount}>Based on buy cost at retail unit level</Text></View>
            <View style={styles.costBadge}><Text style={styles.costBadgeText}>Cost-Based</Text></View>
          </LinearGradient>
        )}

        {!loading && activeTab !== 'inventory' && topProducts.length > 0 && (
          <View style={styles.summarySection}>
            <View style={styles.sectionHeaderRow}><Award size={16} color={Colors.dark.amber} /><Text style={styles.summaryTitle}>Top Selling Products</Text></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.summaryScroll}>
              {topProducts.map((item: any, idx: number) => (
                <LinearGradient key={idx} colors={['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.02)']} style={styles.summaryItemCard}>
                  <View style={styles.rankBadge}><Text style={styles.rankText}>#{idx + 1}</Text></View>
                  <Text style={styles.summaryItemName} numberOfLines={1}>{item.name}</Text><Text style={styles.summaryItemQty}>{item.quantity} {item.unit} sold</Text><Text style={styles.summaryItemTotal}>₨{item.total.toLocaleString()}</Text>
                </LinearGradient>
              ))}
            </ScrollView>
          </View>
        )}

        {activeTab !== 'inventory' && (
          <View style={styles.searchSection}>
            <View style={styles.searchContainer}>
              <Search size={18} color="rgba(255,255,255,0.3)" style={styles.searchIcon} />
              <TextInput style={styles.searchInput} placeholder="Search transactions..." placeholderTextColor="rgba(255,255,255,0.3)" value={searchQuery} onChangeText={setSearchQuery} />
              {searchQuery.length > 0 && <TouchableOpacity onPress={() => setSearchQuery('')}><X size={18} color="rgba(255,255,255,0.4)" /></TouchableOpacity>}
            </View>
          </View>
        )}

        {loading ? (
          <View style={styles.loadingContainer}><ActivityIndicator size="large" color={Colors.dark.amber} /></View>
        ) : (
          <View style={{ paddingHorizontal: 20 }}>
            {activeTab === 'inventory' ? inventoryData.products?.map((item: any) => <View key={item.id}>{renderInventoryItem({ item })}</View>) : (filteredSalesData.length > 0 ? filteredSalesData.map((item: any) => <View key={item.id}>{renderSalesItem({ item })}</View>) : <View style={styles.emptyContainer}><FileText size={50} color="rgba(255,255,255,0.1)" /><Text style={styles.emptyTitle}>No transactions found</Text></View>)}
          </View>
        )}
      </ScrollView>

      <Modal visible={!!selectedReceipt} animationType="slide" transparent onRequestClose={() => setSelectedReceipt(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.receiptContent}>
            <View style={styles.receiptHeader}>
              <View><Text style={styles.receiptTitle}>Digital Sales Receipt</Text><Text style={styles.receiptSubtitle}>{selectedReceipt?.date ? new Date(selectedReceipt.date).toLocaleString() : ''}</Text></View>
              <TouchableOpacity onPress={() => setSelectedReceipt(null)} style={styles.closeBtn}><X size={22} color="#fff" /></TouchableOpacity>
            </View>
            {selectedReceipt && (
              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 400 }}>
                <View style={styles.receiptInfoRow}><Text style={styles.receiptInfoLabel}>Type:</Text><Text style={[styles.receiptInfoValue, { color: selectedReceipt.type === 'CASH' ? Colors.dark.amber : Colors.dark.rose }]}>{selectedReceipt.type} SALE</Text></View>
                <View style={styles.receiptInfoRow}><Text style={styles.receiptInfoLabel}>Customer:</Text><Text style={styles.receiptInfoValue}>{selectedReceipt.customer || 'Walk-in Customer'}</Text></View>
                <View style={styles.divider} /><Text style={styles.receiptItemsHeader}>ITEMS PURCHASED</Text>
                {selectedReceipt.itemDetails?.map((detail: any, i: number) => (
                  <View key={i} style={styles.receiptItemRow}>
                    <View style={{ flex: 1 }}><Text style={styles.receiptItemName}>{detail.name}</Text><Text style={styles.receiptItemQty}>{detail.quantity} {detail.unit} @ ₨{(detail.price || 0).toFixed(2)}</Text></View>
                    <Text style={styles.receiptItemTotal}>₨{(detail.total || 0).toLocaleString()}</Text>
                  </View>
                ))}
                <View style={styles.divider} />
                <View style={styles.receiptSummaryRow}><Text style={styles.receiptSummaryLabel}>Profit Earned:</Text><Text style={[styles.receiptSummaryValue, { color: '#10b981' }]}>₨{(selectedReceipt.profit || 0).toLocaleString()}</Text></View>
                <View style={styles.receiptSummaryRow}><Text style={styles.receiptGrandLabel}>Grand Total:</Text><Text style={styles.receiptGrandValue}>₨{(selectedReceipt.total || 0).toLocaleString()}</Text></View>
              </ScrollView>
            )}
            <TouchableOpacity style={styles.receiptCloseBtn} onPress={() => setSelectedReceipt(null)}><Text style={styles.receiptCloseBtnText}>Close Receipt</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={dateModalVisible} animationType="slide" transparent onRequestClose={() => setDateModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}><Text style={styles.modalTitle}>Custom Date Filter</Text><TouchableOpacity onPress={() => setDateModalVisible(false)}><X size={24} color="rgba(255,255,255,0.5)" /></TouchableOpacity></View>
            <View style={styles.inputGroup}><Text style={styles.inputLabel}>Start Date (YYYY-MM-DD)</Text><TextInput style={styles.modalInput} value={customStart} onChangeText={setCustomStart} placeholder="e.g. 2026-04-01" placeholderTextColor="rgba(255,255,255,0.2)" /></View>
            <View style={styles.inputGroup}><Text style={styles.inputLabel}>End Date (YYYY-MM-DD)</Text><TextInput style={styles.modalInput} value={customEnd} onChangeText={setCustomEnd} placeholder="e.g. 2026-04-30" placeholderTextColor="rgba(255,255,255,0.2)" /></View>
            <TouchableOpacity style={styles.applyBtn} onPress={() => { if (!customStart || !customEnd) return Alert.alert('Error', 'Enter dates'); setPeriod('custom'); setDateModalVisible(false); }}>
              <LinearGradient colors={['#f59e0b', '#d97706']} style={styles.applyGradient}><CheckCircle size={18} color="#fff" /><Text style={styles.applyText}>Apply Date Range</Text></LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0c0c14' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 20, paddingTop: Platform.OS === 'ios' ? 60 : 40, backgroundColor: '#151718', borderBottomLeftRadius: 30, borderBottomRightRadius: 30, paddingBottom: 25 },
  backButton: { marginRight: 15 },
  title: { fontSize: 20, fontWeight: '900', color: '#fff' },
  subtitle: { fontSize: 11, color: 'rgba(255,255,255,0.4)', fontWeight: '600', marginTop: 2 },
  downloadBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(245,158,11,0.1)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(245,158,11,0.25)' },
  tabContainer: { flexDirection: 'row', margin: 20, marginBottom: 10, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 16, padding: 4 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 40, borderRadius: 12, gap: 4 },
  activeTabPurple: { backgroundColor: '#8b5cf6' },
  activeTab: { backgroundColor: Colors.dark.amber },
  activeTabRed: { backgroundColor: Colors.dark.rose },
  activeTabGreen: { backgroundColor: '#10b981' },
  tabText: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.4)' },
  activeTabText: { color: '#fff' },
  periodRow: { paddingHorizontal: 20, paddingVertical: 8, gap: 8 },
  periodBtn: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  periodBtnActive: { backgroundColor: 'rgba(245,158,11,0.15)', borderColor: Colors.dark.amber },
  periodText: { fontSize: 12, color: 'rgba(255,255,255,0.4)', fontWeight: '700' },
  periodTextActive: { color: Colors.dark.amber },
  metricsContainer: { marginTop: 10 },
  summaryRow: { flexDirection: 'row', marginHorizontal: 20, marginBottom: 12, gap: 12 },
  summaryCard: { flex: 1, padding: 16, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  summaryLabel: { fontSize: 9, color: 'rgba(255,255,255,0.4)', fontWeight: '800', textTransform: 'uppercase', marginBottom: 6 },
  summaryValue: { fontSize: 17, fontWeight: '900', color: '#fff', marginBottom: 4 },
  summaryCount: { fontSize: 10, color: 'rgba(255,255,255,0.3)', fontWeight: '600' },
  inventoryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 20, marginTop: 10, marginBottom: 15, padding: 20, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(245,158,11,0.15)' },
  costBadge: { backgroundColor: 'rgba(255,255,255,0.06)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  costBadgeText: { fontSize: 10, color: Colors.dark.amber, fontWeight: '700' },
  summarySection: { marginHorizontal: 20, marginTop: 10, marginBottom: 15 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  summaryTitle: { fontSize: 13, fontWeight: '800', color: Colors.dark.amber, textTransform: 'uppercase', letterSpacing: 0.5 },
  summaryScroll: { gap: 10 },
  summaryItemCard: { width: 140, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  rankBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(245,158,11,0.15)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginBottom: 6 },
  rankText: { fontSize: 10, color: Colors.dark.amber, fontWeight: '800' },
  summaryItemName: { fontSize: 13, fontWeight: '700', color: '#fff', marginBottom: 4 },
  summaryItemQty: { fontSize: 10, color: 'rgba(255,255,255,0.4)', fontWeight: '600', marginBottom: 6 },
  summaryItemTotal: { fontSize: 14, fontWeight: '800', color: '#10b981' },
  searchSection: { marginHorizontal: 20, marginBottom: 15 },
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, paddingHorizontal: 14, height: 46, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, color: '#fff', fontSize: 13 },
  transactionCard: { backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 18, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  typeText: { fontSize: 10, fontWeight: '800' },
  dateText: { fontSize: 10, color: 'rgba(255,255,255,0.3)', fontWeight: '600' },
  customerLabel: { fontSize: 15, fontWeight: '700', color: '#fff', marginBottom: 10 },
  itemDetailsList: { gap: 6, marginBottom: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailName: { fontSize: 12, color: 'rgba(255,255,255,0.7)', flex: 1 },
  detailQty: { fontSize: 11, color: 'rgba(255,255,255,0.4)', marginHorizontal: 8 },
  detailPrice: { fontSize: 12, fontWeight: '700', color: '#fff' },
  moreItemsText: { fontSize: 11, color: Colors.dark.amber, marginTop: 4, fontWeight: '600' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  footerLabel: { fontSize: 9, color: 'rgba(255,255,255,0.3)', fontWeight: '800' },
  profitValue: { fontSize: 13, fontWeight: '800', color: '#10b981' },
  totalValue: { fontSize: 15, fontWeight: '900', color: '#fff' },
  inventoryCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  inventoryIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: 'rgba(245,158,11,0.1)', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  inventoryLetter: { fontSize: 16, fontWeight: '800', color: Colors.dark.amber },
  productName: { fontSize: 14, fontWeight: '700', color: '#fff' },
  categoryBadge: { fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 2 },
  inventoryValue: { fontSize: 15, fontWeight: '800', color: '#10b981' },
  costText: { fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 2 },
  loadingContainer: { padding: 40, alignItems: 'center' },
  emptyContainer: { padding: 40, alignItems: 'center' },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: 'rgba(255,255,255,0.6)', marginTop: 12 },
  emptySubtitle: { fontSize: 12, color: 'rgba(255,255,255,0.3)', marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  receiptContent: { width: '100%', backgroundColor: '#151718', borderRadius: 24, padding: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  receiptHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  receiptTitle: { fontSize: 18, fontWeight: '900', color: '#fff' },
  receiptSubtitle: { fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 2 },
  closeBtn: { padding: 4 },
  receiptInfoRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  receiptInfoLabel: { fontSize: 12, color: 'rgba(255,255,255,0.4)', fontWeight: '600' },
  receiptInfoValue: { fontSize: 13, fontWeight: '800', color: '#fff' },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 12 },
  receiptItemsHeader: { fontSize: 10, fontWeight: '800', color: Colors.dark.amber, letterSpacing: 1, marginBottom: 10 },
  receiptItemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  receiptItemName: { fontSize: 13, fontWeight: '700', color: '#fff' },
  receiptItemQty: { fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 2 },
  receiptItemTotal: { fontSize: 13, fontWeight: '700', color: '#fff' },
  receiptSummaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  receiptSummaryLabel: { fontSize: 12, color: 'rgba(255,255,255,0.5)' },
  receiptSummaryValue: { fontSize: 14, fontWeight: '800' },
  receiptGrandLabel: { fontSize: 15, fontWeight: '900', color: '#fff' },
  receiptGrandValue: { fontSize: 18, fontWeight: '900', color: Colors.dark.amber },
  receiptCloseBtn: { backgroundColor: 'rgba(255,255,255,0.08)', height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  receiptCloseBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  modalContent: { width: '100%', backgroundColor: '#151718', borderRadius: 24, padding: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 18, fontWeight: '900', color: '#fff' },
  inputGroup: { marginBottom: 15 },
  inputLabel: { fontSize: 11, color: 'rgba(255,255,255,0.4)', fontWeight: '700', marginBottom: 8 },
  modalInput: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, paddingHorizontal: 16, height: 48, color: '#fff', fontSize: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  applyBtn: { marginTop: 10, borderRadius: 16, overflow: 'hidden' },
  applyGradient: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  applyText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
