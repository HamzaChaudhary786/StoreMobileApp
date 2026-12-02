import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  RefreshControl,
  Modal,
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  Layers,
  Plus,
  X,
  Search,
  Package,
  ChevronRight,
  ArrowRightLeft,
  Edit2,
  Trash2,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../lib/api';
import { Colors } from '../constants/theme';
import { MOBILE_QUERY_KEYS } from '../lib/queryClient';
import { rankSearchMatches } from '../lib/searchRank';
import { formatPkr } from '../lib/formatters';

interface Category {
  id: string;
  name: string;
  description?: string;
  _count?: {
    products: number;
  };
}

interface Product {
  id: string;
  name: string;
  salePrice: number;
  stock: number;
  unit: string;
}

export default function CategoriesScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');

  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [form, setForm] = useState({ name: '', description: '' });
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [categoryProducts, setCategoryProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Sibling Move Modal (never nested inside products modal — safe for iOS & Android)
  const [moveModalVisible, setMoveModalVisible] = useState(false);
  const [productToMove, setProductToMove] = useState<Product | null>(null);

  const categoriesQuery = useQuery<Category[]>({
    queryKey: MOBILE_QUERY_KEYS.categories,
    queryFn: async () => {
      const response = await api.get('/categories');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const handleSave = async () => {
    if (!form.name.trim()) {
      Alert.alert('Required', 'Category name is required.');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      if (isEditing && editingId) {
        await api.patch(`/categories/${editingId}`, form);
        Alert.alert('Updated', 'Category updated successfully.');
      } else {
        await api.post('/categories', form);
        Alert.alert('Created', 'Category created successfully.');
      }
      setCreateModalVisible(false);
      setForm({ name: '', description: '' });
      setIsEditing(false);
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.categories });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.message || 'Failed to save category');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (cat: Category) => {
    setForm({ name: cat.name, description: cat.description || '' });
    setEditingId(cat.id);
    setIsEditing(true);
    setCreateModalVisible(true);
  };

  const handleDelete = (id: string) => {
    Alert.alert('Confirm Delete', 'Delete this category? Make sure it has no products.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/categories/${id}`);
            queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.categories });
          } catch (error: any) {
            Alert.alert('Error', error?.response?.data?.message || 'Failed to delete');
          }
        },
      },
    ]);
  };

  const fetchCategoryProducts = async (cat: Category) => {
    setSelectedCategory(cat);
    setLoadingProducts(true);
    try {
      const response = await api.get('/products', { params: { category: cat.id } });
      setCategoryProducts(Array.isArray(response.data) ? response.data : []);
    } catch {
      Alert.alert('Error', 'Failed to fetch products for this category.');
    } finally {
      setLoadingProducts(false);
    }
  };

  const handleMoveProduct = async (targetCatId: string) => {
    if (!productToMove) return;
    try {
      await api.patch(`/products/${productToMove.id}/category`, { categoryId: targetCatId });
      setMoveModalVisible(false);
      setProductToMove(null);
      Alert.alert('Moved', 'Product moved to selected category.');
      if (selectedCategory) await fetchCategoryProducts(selectedCategory);
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.categories });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
    } catch {
      Alert.alert('Error', 'Failed to move product');
    }
  };

  const filteredCategories = useMemo(
    () => rankSearchMatches(categories, search, (c) => [c.name, c.description]),
    [categories, search]
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <ChevronLeft size={26} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.title}>Categories</Text>
      </View>

      <View style={styles.searchSection}>
        <View style={styles.searchContainer}>
          <Search size={18} color="rgba(255,255,255,0.4)" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search categories..."
            placeholderTextColor="rgba(255,255,255,0.35)"
            value={search}
            onChangeText={setSearch}
          />
        </View>
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => {
            setIsEditing(false);
            setEditingId(null);
            setForm({ name: '', description: '' });
            setCreateModalVisible(true);
          }}
        >
          <Plus size={22} color={Colors.dark.amber} />
        </TouchableOpacity>
      </View>

      {categoriesQuery.isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.dark.amber} />
        </View>
      ) : (
        <FlatList
          data={filteredCategories}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={categoriesQuery.isRefetching}
              onRefresh={() => categoriesQuery.refetch()}
              tintColor="#fbbf24"
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.categoryCard} onPress={() => fetchCategoryProducts(item)}>
              <LinearGradient
                colors={['rgba(245,158,11,0.16)', 'rgba(245,158,11,0.05)']}
                style={styles.iconContainer}
              >
                <Layers size={22} color={Colors.dark.amber} />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={styles.categoryName}>{item.name}</Text>
                <View style={styles.statsRow}>
                  <Package size={12} color="rgba(255,255,255,0.45)" style={{ marginRight: 4 }} />
                  <Text style={styles.statsText}>{item._count?.products || 0} Products</Text>
                </View>
              </View>
              <View style={styles.actionRow}>
                <TouchableOpacity onPress={() => handleEdit(item)} style={styles.actionBtn}>
                  <Edit2 size={16} color="rgba(255,255,255,0.55)" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDelete(item.id)} style={[styles.actionBtn, { marginLeft: 6 }]}>
                  <Trash2 size={16} color={Colors.dark.rose} />
                </TouchableOpacity>
              </View>
              <ChevronRight size={18} color="rgba(255,255,255,0.25)" />
            </TouchableOpacity>
          )}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Layers size={54} color="rgba(255,255,255,0.1)" />
              <Text style={styles.emptyText}>No categories found</Text>
            </View>
          }
        />
      )}

      {/* Create/Edit Category Modal */}
      <Modal
        visible={createModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCreateModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{isEditing ? 'Edit Category' : 'New Category'}</Text>
              <TouchableOpacity onPress={() => setCreateModalVisible(false)}>
                <X size={22} color="#fff" />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>Category Name *</Text>
            <TextInput
              style={styles.modalInput}
              value={form.name}
              onChangeText={(name) => setForm({ ...form, name })}
              placeholder="e.g. Beverages"
              placeholderTextColor="rgba(255,255,255,0.3)"
            />

            <Text style={[styles.inputLabel, { marginTop: 12 }]}>Description</Text>
            <TextInput
              style={[styles.modalInput, { height: 90, textAlignVertical: 'top', paddingTop: 12 }]}
              value={form.description}
              onChangeText={(description) => setForm({ ...form, description })}
              placeholder="Brief description..."
              placeholderTextColor="rgba(255,255,255,0.3)"
              multiline
            />

            <TouchableOpacity style={styles.saveButton} onPress={handleSave} disabled={saving}>
              <LinearGradient colors={['#f59e0b', '#d97706']} style={styles.saveGradient}>
                {saving ? (
                  <ActivityIndicator color="#0a0a0f" />
                ) : (
                  <Text style={styles.saveText}>{isEditing ? 'Update Category' : 'Create Category'}</Text>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Category Products Modal (Sibling, NOT enclosing Move modal) */}
      <Modal
        visible={Boolean(selectedCategory) && !moveModalVisible}
        animationType="slide"
        onRequestClose={() => setSelectedCategory(null)}
      >
        <SafeAreaView style={styles.productsModalContainer} edges={['top']}>
          <View style={styles.modalHeaderExtended}>
            <TouchableOpacity onPress={() => setSelectedCategory(null)}>
              <ChevronLeft size={26} color="#fff" />
            </TouchableOpacity>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.modalTitle}>{selectedCategory?.name}</Text>
              <Text style={styles.modalSubTitle}>{categoryProducts.length} Products</Text>
            </View>
          </View>

          {loadingProducts ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={Colors.dark.amber} />
            </View>
          ) : (
            <FlatList
              data={categoryProducts}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => (
                <View style={styles.productItem}>
                  <View style={styles.productIcon}>
                    <Text style={styles.productLetter}>{item.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.productName}>{item.name}</Text>
                    <Text style={styles.productSub}>
                      {formatPkr(item.salePrice)} · {item.stock} {item.unit}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.moveBtn}
                    onPress={() => {
                      setProductToMove(item);
                      setMoveModalVisible(true);
                    }}
                  >
                    <ArrowRightLeft size={16} color={Colors.dark.amber} />
                    <Text style={styles.moveText}>Move</Text>
                  </TouchableOpacity>
                </View>
              )}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Package size={50} color="rgba(255,255,255,0.1)" />
                  <Text style={styles.emptyText}>No products in this category</Text>
                </View>
              }
            />
          )}
        </SafeAreaView>
      </Modal>

      {/* Sibling Move Selection Modal */}
      <Modal
        visible={moveModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMoveModalVisible(false)}
      >
        <View style={styles.moveModalOverlay}>
          <View style={styles.moveModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Move to Category</Text>
              <TouchableOpacity onPress={() => setMoveModalVisible(false)}>
                <X size={22} color="rgba(255,255,255,0.5)" />
              </TouchableOpacity>
            </View>
            <Text style={styles.moveTargetName}>Moving: {productToMove?.name}</Text>

            <ScrollView style={{ maxHeight: 320 }}>
              {categories
                .filter((c) => c.id !== selectedCategory?.id)
                .map((cat) => (
                  <TouchableOpacity
                    key={cat.id}
                    style={styles.moveTargetItem}
                    onPress={() => handleMoveProduct(cat.id)}
                  >
                    <Layers size={18} color="rgba(255,255,255,0.5)" />
                    <Text style={styles.moveTargetText}>{cat.name}</Text>
                    <ChevronRight size={18} color="rgba(255,255,255,0.2)" />
                  </TouchableOpacity>
                ))}
            </ScrollView>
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
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  backButton: { marginRight: 12 },
  title: { fontSize: 22, fontWeight: '900', color: '#fff' },
  searchSection: {
    flexDirection: 'row',
    paddingHorizontal: 18,
    marginBottom: 14,
    gap: 10,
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
  searchInput: { flex: 1, color: '#fff', fontSize: 15 },
  addButton: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { paddingHorizontal: 18, paddingBottom: 40 },
  categoryCard: {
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
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  categoryName: { color: '#fff', fontSize: 15, fontWeight: '800' },
  statsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  statsText: { color: 'rgba(255,255,255,0.5)', fontSize: 12 },
  actionRow: { flexDirection: 'row', alignItems: 'center', marginRight: 8 },
  actionBtn: { padding: 8 },
  emptyContainer: { paddingVertical: 60, alignItems: 'center', gap: 10 },
  emptyText: { color: 'rgba(255,255,255,0.4)', fontSize: 14 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#131420',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  modalSubTitle: { color: 'rgba(255,255,255,0.5)', fontSize: 12 },
  inputLabel: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '800', marginBottom: 6 },
  modalInput: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    height: 48,
    paddingHorizontal: 14,
    color: '#fff',
    fontSize: 15,
  },
  saveButton: { borderRadius: 14, overflow: 'hidden', marginTop: 18 },
  saveGradient: { height: 50, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#0a0a0f', fontSize: 15, fontWeight: '900' },
  productsModalContainer: { flex: 1, backgroundColor: '#0c0c14' },
  modalHeaderExtended: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  productItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  productIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(245,158,11,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  productLetter: { color: '#fbbf24', fontWeight: '900', fontSize: 16 },
  productName: { color: '#fff', fontSize: 14, fontWeight: '800' },
  productSub: { color: 'rgba(255,255,255,0.5)', fontSize: 12, marginTop: 2 },
  moveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: 'rgba(245,158,11,0.14)',
  },
  moveText: { color: '#fbbf24', fontSize: 12, fontWeight: '800' },
  moveModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  moveModalContent: {
    backgroundColor: '#131420',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  moveTargetName: { color: '#fbbf24', fontSize: 13, fontWeight: '700', marginBottom: 12 },
  moveTargetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  moveTargetText: { color: '#fff', fontSize: 15, fontWeight: '700', flex: 1 },
});
