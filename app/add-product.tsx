import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Platform,
  Modal,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Package, Tag, Scan, X, BarChart2, Zap } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { api } from '../lib/api';
import { Colors } from '../constants/theme';
import { MOBILE_QUERY_KEYS } from '../lib/queryClient';

const UNITS = [
  { value: 'pcs', label: 'Pieces (pcs)' },
  { value: 'kg', label: 'Kilograms (kg)' },
  { value: 'liter', label: 'Liters (ltr)' },
  { value: 'packet', label: 'Packets (pkt)' },
  { value: 'dozen', label: 'Dozen' },
  { value: 'gram', label: 'Grams (g)' },
  { value: 'box', label: 'Box' },
  { value: 'crate', label: 'Crate' },
];

const WEIGHT_UNITS = ['kg', 'liter', 'gram'];

export default function AddProductScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scannedLock, setScannedLock] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [priceMode, setPriceMode] = useState<'single' | 'box'>('single');

  const [form, setForm] = useState({
    name: '',
    sku: '',
    buyPrice: '',
    salePrice: '',
    minStockLevel: '5',
    unit: 'pcs',
    piecesPerUnit: '1',
    description: '',
    categoryId: '',
  });

  const [stockEntry, setStockEntry] = useState({ boxes: '', pieces: '' });

  const categoriesQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.categories,
    queryFn: async () => {
      const res = await api.get('/categories');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const categories = categoriesQuery.data ?? [];
  const isWeightUnit = WEIGHT_UNITS.includes(form.unit);

  const handleUnitChange = useCallback((unit: string) => {
    setForm((prev) => ({
      ...prev,
      unit,
      piecesPerUnit: WEIGHT_UNITS.includes(unit) ? '1' : prev.piecesPerUnit,
    }));
    if (WEIGHT_UNITS.includes(unit)) setPriceMode('single');
  }, []);

  const handlePriceModeChange = (mode: 'single' | 'box') => {
    setPriceMode(mode);
    if (mode === 'single') {
      setForm((prev) => ({ ...prev, piecesPerUnit: '1' }));
      setStockEntry((prev) => ({ ...prev, boxes: '' }));
    } else if ((parseInt(form.piecesPerUnit) || 1) <= 1) {
      setForm((prev) => ({ ...prev, piecesPerUnit: '12' }));
    }
  };

  const buy = parseFloat(form.buyPrice) || 0;
  const sale = parseFloat(form.salePrice) || 0;
  const ppu = Math.max(1, parseInt(form.piecesPerUnit) || 1);
  const costPerPiece = priceMode === 'box' ? buy / ppu : buy;
  const profitPerPiece = sale - costPerPiece;
  const profitMargin = costPerPiece > 0 ? (profitPerPiece / costPerPiece) * 100 : 0;

  const totalStock =
    priceMode === 'box'
      ? (parseInt(stockEntry.boxes) || 0) * ppu + (parseFloat(stockEntry.pieces) || 0)
      : parseFloat(stockEntry.pieces) || 0;

  const handleSave = async () => {
    if (loading) return;
    if (!form.name.trim() || !form.buyPrice || !form.salePrice || !form.categoryId) {
      Alert.alert('Missing Fields', 'Please fill in Name, Buy Price, Sale Price, and Category.');
      return;
    }
    if (!stockEntry.pieces && !stockEntry.boxes) {
      Alert.alert('Initial Stock', 'Please enter initial stock quantity.');
      return;
    }

    setLoading(true);
    try {
      const finalPpu = priceMode === 'box' && !isWeightUnit ? ppu : 1;
      await api.post('/products', {
        name: form.name.trim(),
        sku: form.sku.trim() || undefined,
        description: form.description.trim(),
        buyPrice: buy,
        salePrice: sale,
        stock: Number(totalStock.toFixed(3)),
        minStockLevel: parseFloat(form.minStockLevel) || 5,
        unit: form.unit,
        piecesPerUnit: finalPpu,
        categoryId: form.categoryId,
      });

      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.categories });
      Alert.alert('Success', 'Product added to inventory!');
      router.back();
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.message || 'Failed to add product');
    } finally {
      setLoading(false);
    }
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const { granted } = await requestPermission();
      if (!granted) {
        Alert.alert('Permission Required', 'Camera permission is needed to scan barcodes.');
        return;
      }
    }
    setScannedLock(false);
    setScannerVisible(true);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ChevronLeft size={26} color="#fff" />
          </TouchableOpacity>
          <View>
            <Text style={styles.title}>Add New Product</Text>
            <Text style={styles.subtitle}>Stock your shelves accurately</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* Basic Info */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Package size={14} color={Colors.dark.amber} />
              <Text style={styles.sectionTitle}>BASIC INFORMATION</Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Product Name *</Text>
              <TextInput
                style={styles.input}
                value={form.name}
                onChangeText={(v) => setForm((p) => ({ ...p, name: v }))}
                placeholder="e.g. Tibet Soap"
                placeholderTextColor="rgba(255,255,255,0.25)"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>SKU / Barcode</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={form.sku}
                  onChangeText={(v) => setForm((p) => ({ ...p, sku: v }))}
                  placeholder="Scan or type SKU"
                  placeholderTextColor="rgba(255,255,255,0.25)"
                />
                <TouchableOpacity style={styles.scanBtn} onPress={openScanner}>
                  <Scan size={20} color={Colors.dark.amber} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Category *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {categories.map((cat) => (
                    <TouchableOpacity
                      key={cat.id}
                      style={[styles.chip, form.categoryId === cat.id && styles.chipActive]}
                      onPress={() => setForm((p) => ({ ...p, categoryId: cat.id }))}
                    >
                      <Text style={[styles.chipText, form.categoryId === cat.id && styles.chipTextActive]}>
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Unit Type *</Text>
              <View style={styles.unitGrid}>
                {UNITS.map((u) => (
                  <TouchableOpacity
                    key={u.value}
                    style={[styles.unitChip, form.unit === u.value && styles.unitChipActive]}
                    onPress={() => handleUnitChange(u.value)}
                  >
                    <Text style={[styles.unitChipText, form.unit === u.value && styles.unitChipTextActive]}>
                      {u.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>

          {/* Pricing */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Tag size={14} color={Colors.dark.amber} />
              <Text style={styles.sectionTitle}>PRICING & COST</Text>
            </View>

            {!isWeightUnit && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>How do you buy this?</Text>
                <View style={styles.toggleRow}>
                  <TouchableOpacity
                    style={[styles.toggleBtn, priceMode === 'single' && styles.toggleActive]}
                    onPress={() => handlePriceModeChange('single')}
                  >
                    <Text style={[styles.toggleText, priceMode === 'single' && styles.toggleTextActive]}>
                      By Piece
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.toggleBtn, priceMode === 'box' && styles.toggleActive]}
                    onPress={() => handlePriceModeChange('box')}
                  >
                    <Text style={[styles.toggleText, priceMode === 'box' && styles.toggleTextActive]}>
                      By Box / Pack
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>
                  {priceMode === 'box' ? 'Purchase Price (Full Box)' : `Cost Price (per ${form.unit})`}
                </Text>
                <TextInput
                  style={styles.input}
                  value={form.buyPrice}
                  onChangeText={(v) => setForm((p) => ({ ...p, buyPrice: v }))}
                  placeholder="0.00"
                  placeholderTextColor="rgba(255,255,255,0.25)"
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.label}>Sale Price (per {form.unit})</Text>
                <TextInput
                  style={styles.input}
                  value={form.salePrice}
                  onChangeText={(v) => setForm((p) => ({ ...p, salePrice: v }))}
                  placeholder="0.00"
                  placeholderTextColor="rgba(255,255,255,0.25)"
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            {priceMode === 'box' && !isWeightUnit && (
              <View style={[styles.fieldGroup, { marginTop: 14 }]}>
                <Text style={styles.label}>Items in 1 Box / Pack</Text>
                <TextInput
                  style={styles.input}
                  value={form.piecesPerUnit}
                  onChangeText={(v) => setForm((p) => ({ ...p, piecesPerUnit: v }))}
                  placeholder="e.g. 12"
                  placeholderTextColor="rgba(255,255,255,0.25)"
                  keyboardType="number-pad"
                />
              </View>
            )}

            {buy > 0 && sale > 0 && (
              <LinearGradient
                colors={
                  profitPerPiece >= 0
                    ? ['rgba(16,185,129,0.14)', 'rgba(16,185,129,0.04)']
                    : ['rgba(244,63,94,0.14)', 'rgba(244,63,94,0.04)']
                }
                style={[styles.profitCard, { marginTop: 14 }]}
              >
                <View>
                  <Text style={styles.profitLabel}>PROFIT PER {form.unit.toUpperCase()}</Text>
                  <Text style={styles.profitSub}>
                    {priceMode === 'box'
                      ? `Box Rs.${buy} ÷ ${ppu} = Rs.${costPerPiece.toFixed(2)}/${form.unit}`
                      : `Cost Rs.${buy}`}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.profitValue, { color: profitPerPiece >= 0 ? '#10b981' : Colors.dark.rose }]}>
                    {profitPerPiece >= 0 ? '+' : ''}Rs.{profitPerPiece.toFixed(2)}
                  </Text>
                  <Text style={[styles.profitMargin, { color: profitPerPiece >= 0 ? '#10b981' : Colors.dark.rose }]}>
                    {profitMargin.toFixed(1)}% margin
                  </Text>
                </View>
              </LinearGradient>
            )}
          </View>

          {/* Inventory */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <BarChart2 size={14} color="#10b981" />
              <Text style={[styles.sectionTitle, { color: '#10b981' }]}>INVENTORY SETUP</Text>
            </View>

            <View style={styles.stockBox}>
              {isWeightUnit ? (
                <View>
                  <Text style={styles.label}>Initial Weight ({form.unit})</Text>
                  <TextInput
                    style={styles.input}
                    value={stockEntry.pieces}
                    onChangeText={(v) => setStockEntry((p) => ({ ...p, pieces: v }))}
                    placeholder="0.00"
                    placeholderTextColor="rgba(255,255,255,0.25)"
                    keyboardType="decimal-pad"
                  />
                </View>
              ) : (
                <View style={styles.twoCol}>
                  {priceMode === 'box' && (
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>Full Boxes</Text>
                      <TextInput
                        style={styles.input}
                        value={stockEntry.boxes}
                        onChangeText={(v) => setStockEntry((p) => ({ ...p, boxes: v }))}
                        placeholder="0"
                        placeholderTextColor="rgba(255,255,255,0.25)"
                        keyboardType="number-pad"
                      />
                    </View>
                  )}
                  <View style={{ flex: 1, marginLeft: priceMode === 'box' ? 12 : 0 }}>
                    <Text style={styles.label}>{priceMode === 'box' ? 'Loose Pieces' : 'Initial Count'}</Text>
                    <TextInput
                      style={styles.input}
                      value={stockEntry.pieces}
                      onChangeText={(v) => setStockEntry((p) => ({ ...p, pieces: v }))}
                      placeholder="0"
                      placeholderTextColor="rgba(255,255,255,0.25)"
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>
              )}

              {priceMode === 'box' && !isWeightUnit && (
                <View style={styles.stockPreview}>
                  <Text style={styles.stockPreviewLabel}>TOTAL STOCK</Text>
                  <Text style={styles.stockPreviewValue}>{totalStock.toFixed(0)} pieces</Text>
                </View>
              )}
            </View>

            <View>
              <Text style={styles.label}>Low Stock Alert Threshold</Text>
              <TextInput
                style={styles.input}
                value={form.minStockLevel}
                onChangeText={(v) => setForm((p) => ({ ...p, minStockLevel: v }))}
                placeholder="5"
                placeholderTextColor="rgba(255,255,255,0.25)"
                keyboardType="decimal-pad"
              />
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Description (Optional)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={form.description}
              onChangeText={(v) => setForm((p) => ({ ...p, description: v }))}
              placeholder="Product notes..."
              placeholderTextColor="rgba(255,255,255,0.25)"
              multiline
              numberOfLines={3}
            />
          </View>

          <TouchableOpacity style={styles.saveButton} onPress={handleSave} disabled={loading}>
            <LinearGradient colors={['#f59e0b', '#d97706']} style={styles.saveGradient}>
              {loading ? <ActivityIndicator color="#0a0a0f" /> : <Text style={styles.saveText}>Add to Inventory</Text>}
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>

        <Modal
          visible={scannerVisible}
          animationType="slide"
          onRequestClose={() => {
            setScannerVisible(false);
            setTorchOn(false);
          }}
        >
          <View style={{ flex: 1, backgroundColor: '#000' }}>
            <CameraView
              onBarcodeScanned={({ data }) => {
                if (scannedLock) return;
                setScannedLock(true);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                setForm((p) => ({ ...p, sku: data }));
                setScannerVisible(false);
                setTorchOn(false);
              }}
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'code128', 'upc_a', 'upc_e'] }}
              style={StyleSheet.absoluteFillObject}
            />
            <TouchableOpacity
              style={[styles.scannerCircleBtn, { top: 50, left: 20 }, torchOn && { backgroundColor: '#f59e0b' }]}
              onPress={() => setTorchOn((v) => !v)}
            >
              <Zap size={22} color={torchOn ? '#0a0a0f' : '#fff'} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.scannerCircleBtn, { top: 50, right: 20 }]}
              onPress={() => {
                setScannerVisible(false);
                setTorchOn(false);
              }}
            >
              <X size={26} color="#fff" />
            </TouchableOpacity>
          </View>
        </Modal>
      </KeyboardAvoidingView>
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
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  backBtn: { marginRight: 14 },
  title: { fontSize: 19, fontWeight: '900', color: '#fff' },
  subtitle: { fontSize: 11, color: 'rgba(255,255,255,0.5)', fontWeight: '600', marginTop: 2 },
  form: { padding: 18, paddingBottom: 50 },
  section: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  sectionTitle: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4, color: Colors.dark.amber },
  fieldGroup: { marginBottom: 14 },
  label: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.5)',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    height: 48,
    paddingHorizontal: 14,
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  textArea: { height: 84, paddingTop: 12, textAlignVertical: 'top' },
  inputRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  scanBtn: {
    width: 48,
    height: 48,
    borderRadius: 13,
    backgroundColor: 'rgba(245,158,11,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
  },
  twoCol: { flexDirection: 'row' },
  unitGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  unitChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  unitChipActive: { backgroundColor: Colors.dark.amber, borderColor: Colors.dark.amber },
  unitChipText: { fontSize: 12, color: 'rgba(255,255,255,0.55)', fontWeight: '700' },
  unitChipTextActive: { color: '#0a0a0f', fontWeight: '900' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  chipActive: { backgroundColor: Colors.dark.amber, borderColor: Colors.dark.amber },
  chipText: { fontSize: 13, color: 'rgba(255,255,255,0.6)', fontWeight: '700' },
  chipTextActive: { color: '#0a0a0f', fontWeight: '900' },
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 13,
    padding: 4,
    gap: 4,
  },
  toggleBtn: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  toggleActive: { backgroundColor: Colors.dark.amber },
  toggleText: { fontSize: 12, fontWeight: '800', color: 'rgba(255,255,255,0.5)' },
  toggleTextActive: { color: '#0a0a0f' },
  profitCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
  },
  profitLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1.2, color: '#10b981', marginBottom: 3 },
  profitSub: { fontSize: 11, color: 'rgba(255,255,255,0.65)', fontWeight: '600' },
  profitValue: { fontSize: 18, fontWeight: '900' },
  profitMargin: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  stockBox: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  stockPreview: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  stockPreviewLabel: { fontSize: 9, color: 'rgba(255,255,255,0.45)', fontWeight: '900' },
  stockPreviewValue: { fontSize: 15, color: Colors.dark.amber, fontWeight: '900' },
  saveButton: { borderRadius: 16, overflow: 'hidden', marginTop: 6 },
  saveGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#0a0a0f', fontSize: 16, fontWeight: '900' },
  scannerCircleBtn: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
