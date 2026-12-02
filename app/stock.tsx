import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import {
  ChevronLeft,
  ArrowUp,
  ArrowDown,
  RefreshCcw,
  Search,
  AlertTriangle,
  TrendingUp,
  Zap,
  History,
  Boxes,
} from 'lucide-react-native';
import { api } from '../lib/api';
import { Colors } from '../constants/theme';
import { MOBILE_QUERY_KEYS } from '../lib/queryClient';
import { rankSearchMatches } from '../lib/searchRank';

const QUICK_TAGS = [5, 10, 25, 50, 100];
const WEIGHT_UNITS = new Set(['kg', 'liter', 'gram', 'litre', 'ml']);

export default function StockScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'levels' | 'logs'>('levels');
  const [search, setSearch] = useState('');
  const [restockById, setRestockById] = useState<Record<string, string>>({});
  const [restockNoteById, setRestockNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const productsQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.products,
    queryFn: async () => {
      const response = await api.get('/products');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 45 * 1000,
  });

  const logsQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.stockLogs,
    enabled: activeTab === 'logs',
    queryFn: async () => {
      const response = await api.get('/products/stock-logs?limit=150');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 30 * 1000,
  });

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const logs = useMemo(() => logsQuery.data ?? [], [logsQuery.data]);

  const handleUpdateStock = async (product: any, change: number) => {
    if (change < 0 && product.stock <= 0) return;
    setBusyId(product.id);

    // Optimistic update
    queryClient.setQueryData(MOBILE_QUERY_KEYS.products, (old: any[] | undefined) =>
      (old || []).map((p) =>
        p.id === product.id ? { ...p, stock: Math.max(0, Number((p.stock + change).toFixed(3))) } : p
      )
    );

    try {
      await api.patch(`/products/${product.id}/stock`, {
        change,
        reason: change > 0 ? 'MANUAL_ADD' : 'MANUAL_REDUCE',
      });
      Haptics.selectionAsync().catch(() => {});
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stockLogs });
    } catch {
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
      Alert.alert('Error', 'Failed to update stock');
    } finally {
      setBusyId(null);
    }
  };

  const handleCustomRestock = async (id: string, directQty?: number) => {
    const rawQty = directQty !== undefined ? directQty : parseFloat(restockById[id] || '');
    if (!rawQty || Number.isNaN(rawQty) || rawQty <= 0) {
      Alert.alert('Enter Quantity', 'Please enter a valid restock quantity greater than 0.');
      return;
    }

    setBusyId(id);
    try {
      const note = (restockNoteById[id] || '').trim();
      await api.patch(`/products/${id}/stock`, {
        change: rawQty,
        reason: note ? `RESTOCK (+${rawQty}): ${note}` : `RESTOCK (+${rawQty})`,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setRestockById((prev) => ({ ...prev, [id]: '' }));
      setRestockNoteById((prev) => ({ ...prev, [id]: '' }));
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stockLogs });
      Alert.alert('Stock Added', `Added +${rawQty} to inventory.`);
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.message || 'Failed to update stock');
    } finally {
      setBusyId(null);
    }
  };

  const lowStockCount = products.filter((p) => p.stock > 0 && p.stock <= (p.minStockLevel ?? 5)).length;
  const outOfStockCount = products.filter((p) => p.stock <= 0).length;
  const healthyCount = products.filter((p) => p.stock > (p.minStockLevel ?? 5)).length;

  const filteredProducts = useMemo(
    () => rankSearchMatches(products, search, (p) => [p.name, p.sku]),
    [products, search]
  );

  const filteredLogs = useMemo(
    () => rankSearchMatches(logs, search, (l) => [l.product?.name, l.product?.sku, l.reason]),
    [logs, search]
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <ChevronLeft size={26} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.title}>Inventory & Stock Logs</Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'levels' && styles.tabBtnActive]}
          onPress={() => setActiveTab('levels')}
        >
          <Boxes size={15} color={activeTab === 'levels' ? '#0a0a0f' : 'rgba(255,255,255,0.6)'} />
          <Text style={[styles.tabText, activeTab === 'levels' && styles.tabTextActive]}>
            Stock Refill ({products.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'logs' && styles.tabBtnActive]}
          onPress={() => setActiveTab('logs')}
        >
          <History size={15} color={activeTab === 'logs' ? '#0a0a0f' : 'rgba(255,255,255,0.6)'} />
          <Text style={[styles.tabText, activeTab === 'logs' && styles.tabTextActive]}>
            Movement Logs
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchSection}>
        <View style={styles.searchContainer}>
          <Search size={18} color="rgba(255,255,255,0.35)" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder={activeTab === 'levels' ? 'Search products or SKU...' : 'Filter movement logs...'}
            placeholderTextColor="rgba(255,255,255,0.35)"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      {activeTab === 'levels' ? (
        <FlatList
          data={filteredProducts}
          keyExtractor={(item) => item.id}
          initialNumToRender={10}
          maxToRenderPerBatch={12}
          windowSize={6}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={productsQuery.isRefetching}
              onRefresh={() => productsQuery.refetch()}
              tintColor="#fbbf24"
            />
          }
          ListHeaderComponent={
            <View style={styles.statsGrid}>
              <LinearGradient colors={['#f43f5e', '#9f1239']} style={styles.statCard}>
                <AlertTriangle size={18} color="#fff" />
                <Text style={styles.statValue}>{outOfStockCount}</Text>
                <Text style={styles.statLabel}>Out of Stock</Text>
              </LinearGradient>
              <LinearGradient colors={['#f59e0b', '#b45309']} style={styles.statCard}>
                <RefreshCcw size={18} color="#fff" />
                <Text style={styles.statValue}>{lowStockCount}</Text>
                <Text style={styles.statLabel}>Low Stock</Text>
              </LinearGradient>
              <LinearGradient colors={['#10b981', '#065f46']} style={styles.statCard}>
                <TrendingUp size={18} color="#fff" />
                <Text style={styles.statValue}>{healthyCount}</Text>
                <Text style={styles.statLabel}>Healthy</Text>
              </LinearGradient>
            </View>
          }
          renderItem={({ item: p }) => {
            const isOut = (p.stock || 0) <= 0;
            const isLow = !isOut && p.stock <= (p.minStockLevel ?? 5);
            const statusColor = isOut ? Colors.dark.rose : isLow ? Colors.dark.amber : '#10b981';
            const isWeight = WEIGHT_UNITS.has(p.unit);
            const typedQty = parseFloat(restockById[p.id] || '0');
            const predictedStock = p.stock + (Number.isNaN(typedQty) ? 0 : typedQty);

            return (
              <View style={styles.stockItem}>
                <View style={styles.itemMain}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{p.name}</Text>
                    <View style={styles.badgeRow}>
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: `${statusColor}20`, borderColor: `${statusColor}40` },
                        ]}
                      >
                        <Text style={[styles.badgeText, { color: statusColor }]}>
                          {isOut ? 'OUT' : isLow ? 'LOW' : 'OK'}
                        </Text>
                      </View>
                      <Text style={styles.minStockText}>
                        Min: {p.minStockLevel ?? 5} {p.unit}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.stockDisplay}>
                    <Text style={[styles.stockQty, { color: statusColor }]}>
                      {isWeight ? Number(p.stock).toFixed(2) : Math.round(p.stock)}
                    </Text>
                    <Text style={styles.unitText}>{p.unit}</Text>
                  </View>
                </View>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    disabled={isOut || busyId === p.id}
                    onPress={() => handleUpdateStock(p, -1)}
                    style={[styles.adjustBtn, isOut && { opacity: 0.3 }]}
                  >
                    <ArrowDown size={16} color="rgba(255,255,255,0.75)" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={busyId === p.id}
                    onPress={() => handleUpdateStock(p, 1)}
                    style={styles.adjustBtn}
                  >
                    <ArrowUp size={16} color="rgba(255,255,255,0.75)" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={busyId === p.id}
                    onPress={() => handleCustomRestock(p.id, 10)}
                    style={styles.replenishBtn}
                  >
                    <Zap size={14} color={Colors.dark.amber} />
                    <Text style={styles.replenishText}>+10 {p.unit}</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.tagRow}
                >
                  {QUICK_TAGS.map((tagVal) => {
                    const selected = restockById[p.id] === String(tagVal);
                    return (
                      <TouchableOpacity
                        key={tagVal}
                        onPress={() => setRestockById((prev) => ({ ...prev, [p.id]: String(tagVal) }))}
                        style={[styles.tagChip, selected && styles.tagChipActive]}
                      >
                        <Text style={[styles.tagChipText, selected && styles.tagChipTextActive]}>
                          +{tagVal}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={styles.customRestockRow}>
                  <TextInput
                    style={styles.customRestockInput}
                    placeholder={`Qty (${p.unit})`}
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    value={restockById[p.id] || ''}
                    onChangeText={(v) => setRestockById((prev) => ({ ...prev, [p.id]: v }))}
                    keyboardType="decimal-pad"
                  />
                  <TextInput
                    style={styles.noteInput}
                    placeholder="Reason / note"
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    value={restockNoteById[p.id] || ''}
                    onChangeText={(v) => setRestockNoteById((prev) => ({ ...prev, [p.id]: v }))}
                  />
                  <TouchableOpacity
                    disabled={busyId === p.id}
                    onPress={() => handleCustomRestock(p.id)}
                    style={styles.customRestockBtn}
                  >
                    <Text style={styles.customRestockText}>Refill</Text>
                  </TouchableOpacity>
                </View>

                {typedQty > 0 && (
                  <Text style={styles.predictionText}>
                    New stock: {predictedStock.toFixed(isWeight ? 2 : 0)} {p.unit}
                  </Text>
                )}
              </View>
            );
          }}
          contentContainerStyle={{ paddingBottom: 40 }}
        />
      ) : (
        <FlatList
          data={filteredLogs}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={logsQuery.isRefetching}
              onRefresh={() => logsQuery.refetch()}
              tintColor="#fbbf24"
            />
          }
          renderItem={({ item: log }) => {
            const positive = log.change >= 0;
            return (
              <View style={styles.logCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logProductName}>{log.product?.name || 'Product'}</Text>
                  <Text style={styles.logReason}>{log.reason}</Text>
                  <Text style={styles.logDate}>
                    {new Date(log.createdAt).toLocaleDateString()} ·{' '}
                    {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.logChange, { color: positive ? '#10b981' : '#fb7185' }]}>
                    {positive ? `+${log.change}` : log.change} {log.product?.unit || ''}
                  </Text>
                  <Text style={styles.logTrail}>
                    {log.previous} → {log.current}
                  </Text>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            logsQuery.isLoading ? (
              <ActivityIndicator size="large" color={Colors.dark.amber} style={{ marginTop: 40 }} />
            ) : (
              <Text style={styles.emptyLogs}>No stock movement logs yet.</Text>
            )
          }
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40 }}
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
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#151722',
  },
  backButton: { marginRight: 12 },
  title: { fontSize: 19, fontWeight: '900', color: '#fff' },
  tabRow: { flexDirection: 'row', paddingHorizontal: 18, paddingTop: 12, gap: 10 },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tabBtnActive: { backgroundColor: '#f59e0b' },
  tabText: { color: 'rgba(255,255,255,0.65)', fontSize: 12, fontWeight: '800' },
  tabTextActive: { color: '#0a0a0f', fontWeight: '900' },
  searchSection: { paddingHorizontal: 18, paddingVertical: 12 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 13,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    height: 46,
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  statsGrid: { flexDirection: 'row', paddingHorizontal: 18, paddingBottom: 14, gap: 8 },
  statCard: { flex: 1, borderRadius: 16, padding: 12, alignItems: 'center', gap: 4 },
  statValue: { color: '#fff', fontSize: 20, fontWeight: '900' },
  statLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '700' },
  stockItem: {
    marginHorizontal: 18,
    marginBottom: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    gap: 10,
  },
  itemMain: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemName: { color: '#fff', fontSize: 15, fontWeight: '800' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  badgeText: { fontSize: 9, fontWeight: '900' },
  minStockText: { color: 'rgba(255,255,255,0.45)', fontSize: 11 },
  stockDisplay: { alignItems: 'flex-end' },
  stockQty: { fontSize: 20, fontWeight: '900' },
  unitText: { color: 'rgba(255,255,255,0.45)', fontSize: 11 },
  actionRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  adjustBtn: {
    width: 38,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  replenishBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(245,158,11,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  replenishText: { color: '#fbbf24', fontSize: 12, fontWeight: '800' },
  tagRow: { gap: 6 },
  tagChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tagChipActive: { backgroundColor: '#f59e0b' },
  tagChipText: { color: 'rgba(255,255,255,0.65)', fontSize: 11, fontWeight: '800' },
  tagChipTextActive: { color: '#0a0a0f' },
  customRestockRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  customRestockInput: {
    width: 78,
    height: 40,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 10,
    paddingHorizontal: 10,
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  noteInput: {
    flex: 1,
    height: 40,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 10,
    paddingHorizontal: 10,
    color: '#fff',
    fontSize: 12,
  },
  customRestockBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customRestockText: { color: '#0a0a0f', fontSize: 12, fontWeight: '900' },
  predictionText: { color: '#34d399', fontSize: 11, fontWeight: '700' },
  logCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  logProductName: { color: '#fff', fontSize: 14, fontWeight: '800' },
  logReason: { color: 'rgba(255,255,255,0.65)', fontSize: 12, marginTop: 2 },
  logDate: { color: 'rgba(255,255,255,0.4)', fontSize: 10, marginTop: 3 },
  logChange: { fontSize: 15, fontWeight: '900' },
  logTrail: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 2 },
  emptyLogs: { color: 'rgba(255,255,255,0.45)', textAlign: 'center', marginTop: 50 },
});
