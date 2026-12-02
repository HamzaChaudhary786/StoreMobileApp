import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TextInput,
  RefreshControl,
  TouchableOpacity,
  Alert,
  Modal,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Search, Package, AlertTriangle, Plus, Edit2, Trash2, Scan, X, Zap } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { api } from '../../lib/api';
import { Colors } from '../../constants/theme';
import { MOBILE_QUERY_KEYS } from '../../lib/queryClient';
import { rankSearchMatches } from '../../lib/searchRank';
import { formatPkr } from '../../lib/formatters';

export default function InventoryScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('ALL');
  const [scannerVisible, setScannerVisible] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scannedLock, setScannedLock] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();

  const productsQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.products,
    queryFn: async () => {
      const response = await api.get('/products');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 60 * 1000,
  });

  const categoriesQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.categories,
    queryFn: async () => {
      const response = await api.get('/categories');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const handleDeleteProduct = (productId: string, productName: string) => {
    Alert.alert(
      'Delete Product',
      `Are you sure you want to remove "${productName}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/products/${productId}`);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
              queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });
            } catch (error: any) {
              Alert.alert('Error', error.response?.data?.message || 'Failed to delete product');
            }
          },
        },
      ]
    );
  };

  const openBarcodeLookup = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert('Camera Permission', 'Camera access is needed to scan product barcodes.');
        return;
      }
    }
    setScannedLock(false);
    setScannerVisible(true);
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (scannedLock) return;
    setScannedLock(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const found = products.find((p) => (p.sku || '').toLowerCase() === data.trim().toLowerCase());
    setScannerVisible(false);
    setTorchOn(false);
    if (found) {
      router.push({ pathname: '/product-details', params: { id: found.id } });
    } else {
      setSearch(data.trim());
    }
    setTimeout(() => setScannedLock(false), 800);
  };

  const filteredProducts = useMemo(() => {
    const scoped =
      selectedCategoryId === 'ALL'
        ? products
        : products.filter(
            (p) => p.categoryId === selectedCategoryId || p.category?.id === selectedCategoryId
          );
    return rankSearchMatches(scoped, search, (p) => [p.name, p.sku]);
  }, [products, selectedCategoryId, search]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.topRow}>
          <View style={styles.searchContainer}>
            <Search size={18} color="rgba(255,255,255,0.4)" style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search name or SKU..."
              placeholderTextColor="rgba(255,255,255,0.35)"
              value={search}
              onChangeText={setSearch}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')} style={{ padding: 4 }}>
                <X size={16} color="rgba(255,255,255,0.5)" />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity style={styles.iconBtn} onPress={openBarcodeLookup} accessibilityLabel="Scan barcode">
            <Scan size={20} color={Colors.dark.amber} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.categoryBtn} onPress={() => router.push('/categories')}>
            <Plus size={18} color={Colors.dark.amber} />
            <Text style={styles.categoryBtnText}>Categories</Text>
          </TouchableOpacity>
        </View>

        {categories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            <TouchableOpacity
              onPress={() => setSelectedCategoryId('ALL')}
              style={[styles.chip, selectedCategoryId === 'ALL' && styles.chipActive]}
            >
              <Text style={[styles.chipText, selectedCategoryId === 'ALL' && styles.chipTextActive]}>
                All ({products.length})
              </Text>
            </TouchableOpacity>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setSelectedCategoryId(cat.id)}
                style={[styles.chip, selectedCategoryId === cat.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, selectedCategoryId === cat.id && styles.chipTextActive]}>
                  {cat.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      <FlatList
        data={filteredProducts}
        keyExtractor={(item) => item.id}
        initialNumToRender={12}
        maxToRenderPerBatch={15}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={productsQuery.isRefetching}
            onRefresh={() => productsQuery.refetch()}
            tintColor="#fbbf24"
          />
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.productCard}
            onPress={() => router.push({ pathname: '/product-details', params: { id: item.id } })}
          >
            <View style={styles.iconContainer}>
              <Package size={22} color={Colors.dark.amber} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.productName}>{item.name}</Text>
              <Text style={styles.productSku}>
                {item.sku || 'No SKU'} {item.category?.name ? `· ${item.category.name}` : ''}
              </Text>
              <View style={styles.detailsRow}>
                <View>
                  <Text style={styles.label}>Buy</Text>
                  <Text style={styles.value}>{formatPkr(item.buyPrice)}</Text>
                </View>
                <View>
                  <Text style={styles.label}>Sale</Text>
                  <Text style={styles.value}>{formatPkr(item.salePrice)}</Text>
                </View>
                <View>
                  <Text style={styles.label}>Stock</Text>
                  <Text
                    style={[
                      styles.value,
                      item.stock <= (item.minStockLevel ?? 5) && { color: Colors.dark.rose },
                    ]}
                  >
                    {Number(item.stock || 0).toFixed(1)} {item.unit}
                  </Text>
                </View>
              </View>
            </View>
            <View style={styles.cardActions}>
              {item.stock <= (item.minStockLevel ?? 5) && (
                <AlertTriangle size={17} color={Colors.dark.rose} />
              )}
              <Edit2 size={16} color="rgba(255,255,255,0.45)" style={{ marginTop: 8 }} />
              <TouchableOpacity
                onPress={(e) => {
                  e.stopPropagation();
                  handleDeleteProduct(item.id, item.name);
                }}
                style={{ marginTop: 10, padding: 6 }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Trash2 size={17} color={Colors.dark.rose} />
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Package size={38} color="rgba(255,255,255,0.18)" />
            <Text style={styles.emptyText}>No products match your filter.</Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
      />

      <TouchableOpacity style={styles.fab} onPress={() => router.push('/add-product')}>
        <Plus size={28} color="#0a0a0f" />
      </TouchableOpacity>

      <Modal visible={scannerVisible} animationType="slide" onRequestClose={() => setScannerVisible(false)}>
        <View style={styles.scannerContainer}>
          <CameraView
            onBarcodeScanned={handleBarcodeScanned}
            enableTorch={torchOn}
            barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'code128', 'upc_a', 'upc_e'] }}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={styles.scannerOverlay}>
            <View style={styles.scannerTarget} />
            <Text style={styles.scannerText}>Point camera at product barcode</Text>
            <View style={styles.scannerBtnRow}>
              <TouchableOpacity
                style={[styles.scannerControlBtn, torchOn && { backgroundColor: '#f59e0b' }]}
                onPress={() => setTorchOn((prev) => !prev)}
              >
                <Zap size={22} color={torchOn ? '#0a0a0f' : '#fff'} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.scannerControlBtn}
                onPress={() => {
                  setScannerVisible(false);
                  setTorchOn(false);
                }}
              >
                <X size={24} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0c0c14',
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    height: 48,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
  },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245,158,11,0.12)',
    paddingHorizontal: 12,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
    gap: 4,
  },
  categoryBtnText: {
    color: Colors.dark.amber,
    fontSize: 12,
    fontWeight: '800',
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  chipActive: {
    backgroundColor: '#f59e0b',
    borderColor: '#f59e0b',
  },
  chipText: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#0a0a0f',
    fontWeight: '900',
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 100,
    paddingTop: 4,
  },
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  iconContainer: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: 'rgba(245,158,11,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  productName: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '800',
  },
  productSku: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 11,
    marginTop: 2,
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingRight: 8,
  },
  label: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 10,
    fontWeight: '700',
  },
  value: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 1,
  },
  cardActions: {
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#f59e0b',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 60,
    gap: 10,
  },
  emptyText: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 14,
  },
  scannerContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  scannerOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    gap: 20,
  },
  scannerTarget: {
    width: 240,
    height: 150,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#f59e0b',
  },
  scannerText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  scannerBtnRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 20,
  },
  scannerControlBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
