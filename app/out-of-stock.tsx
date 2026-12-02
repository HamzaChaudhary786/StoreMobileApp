import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Package, ChevronLeft, Plus } from 'lucide-react-native';
import { api } from '../lib/api';
import { Colors } from '../constants/theme';
import { MOBILE_QUERY_KEYS } from '../lib/queryClient';

export default function OutOfStockScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [restockingId, setRestockingId] = useState<string | null>(null);

  const outStockQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.outOfStock,
    queryFn: async () => {
      const response = await api.get('/products?stockStatus=out');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 30 * 1000,
  });

  const products = outStockQuery.data ?? [];

  const handleQuickRestock = async (item: any) => {
    setRestockingId(item.id);
    try {
      await api.patch(`/products/${item.id}/stock`, {
        change: 10,
        reason: 'OUT_OF_STOCK_RESTOCK_+10',
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.outOfStock });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.message || 'Failed to restock item');
    } finally {
      setRestockingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Out of Stock</Text>
          <Text style={styles.subtitle}>{products.length} items unavailable</Text>
        </View>
      </View>

      {outStockQuery.isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.dark.rose} />
        </View>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={outStockQuery.isRefetching}
              onRefresh={() => outStockQuery.refetch()}
              tintColor="#fb7185"
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.productCard}
              onPress={() => router.push({ pathname: '/product-details', params: { id: item.id } })}
            >
              <View style={styles.productInfo}>
                <Text style={styles.productName}>{item.name}</Text>
                <Text style={styles.categoryName}>
                  {item.category?.name || 'General'} · {item.sku || 'No SKU'}
                </Text>
              </View>
              <View style={styles.rightCol}>
                <Text style={styles.stockValue}>0 {item.unit}</Text>
                <TouchableOpacity
                  style={styles.restockBtn}
                  onPress={(e) => {
                    e.stopPropagation();
                    handleQuickRestock(item);
                  }}
                  disabled={restockingId === item.id}
                >
                  <Plus size={12} color="#fff" />
                  <Text style={styles.restockText}>{restockingId === item.id ? '...' : '+10'}</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          )}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Package size={56} color="rgba(255,255,255,0.12)" />
              <Text style={styles.emptyText}>Every item has available stock!</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0c0c14' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 18, gap: 14 },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontWeight: '900', color: '#fff' },
  subtitle: { fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 2 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { paddingHorizontal: 18, paddingBottom: 30 },
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    padding: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.24)',
  },
  productInfo: { flex: 1, paddingRight: 10 },
  productName: { color: '#fff', fontSize: 15, fontWeight: '800' },
  categoryName: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 3 },
  rightCol: { alignItems: 'flex-end', gap: 6 },
  stockValue: { color: '#fb7185', fontSize: 13, fontWeight: '900' },
  restockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#f43f5e',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  restockText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  emptyContainer: { alignItems: 'center', paddingVertical: 80, gap: 12 },
  emptyText: { color: 'rgba(255,255,255,0.45)', fontSize: 14 },
});
