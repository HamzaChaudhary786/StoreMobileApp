import React, { useState, useRef, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  RefreshControl,
  KeyboardAvoidingView,
  Share,
  Linking,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import {
  Search,
  Plus,
  Minus,
  ShoppingCart,
  Scan,
  X,
  User,
  Banknote,
  CreditCard,
  ChevronRight,
  Zap,
  CheckCircle2,
  Share2,
  MessageCircle,
  Trash2,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { Colors } from '../../constants/theme';
import { MOBILE_QUERY_KEYS } from '../../lib/queryClient';
import { rankSearchMatches } from '../../lib/searchRank';
import { formatPkr, buildWhatsAppUrl } from '../../lib/formatters';
import { enqueueOfflineAction, isNetworkOfflineError } from '../../lib/offlineOutbox';

interface ReceiptState {
  kind: 'cash' | 'udhar' | 'payment';
  customerName?: string;
  customerPhone?: string;
  items: Array<{ name: string; unit: string; quantity: number; priceAtTime: number }>;
  subtotal: number;
  discount: number;
  total: number;
  paidNow?: number;
  queuedOffline?: boolean;
}

function makeKey(): string {
  return `mpos_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export default function POSScreen() {
  const queryClient = useQueryClient();
  const idempotencyKeyRef = useRef<string>(makeKey());

  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('ALL');
  const [cart, setCart] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saleMode, setSaleMode] = useState<'cash' | 'udhar' | 'payment'>('cash');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discount, setDiscount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentNote, setPaymentNote] = useState('');

  const [customerModalVisible, setCustomerModalVisible] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');

  const [permission, requestPermission] = useCameraPermissions();
  const [scannerVisible, setScannerVisible] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [continuousScan, setContinuousScan] = useState(false);
  const [scanned, setScanned] = useState(false);

  const [receipt, setReceipt] = useState<ReceiptState | null>(null);

  const isUdhar = saleMode === 'udhar';
  const isPaymentOnly = saleMode === 'payment';

  const productsQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.products,
    queryFn: async () => {
      const { data } = await api.get('/products');
      return Array.isArray(data) ? data : [];
    },
    staleTime: 60 * 1000,
  });

  const customersQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.customers,
    queryFn: async () => {
      const { data } = await api.get('/customers');
      return Array.isArray(data) ? data : [];
    },
    staleTime: 60 * 1000,
  });

  const categoriesQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.categories,
    queryFn: async () => {
      const { data } = await api.get('/categories');
      return Array.isArray(data) ? data : [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data]);
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  const refreshAll = async () => {
    await Promise.all([
      productsQuery.refetch(),
      customersQuery.refetch(),
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats }),
    ]);
  };

  const addToCart = (product: any) => {
    if ((product.stock || 0) <= 0) {
      Alert.alert('Out of Stock', `${product.name} is currently out of stock.`);
      return;
    }
    idempotencyKeyRef.current = makeKey();
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        const nextQty = Number((existing.quantity + 1).toFixed(3));
        if (nextQty > product.stock) {
          Alert.alert('Stock Limit', `Only ${product.stock.toFixed(1)} ${product.unit} available.`);
          return prev;
        }
        return prev.map((item) =>
          item.id === product.id ? { ...item, quantity: nextQty, rawQty: undefined } : item
        );
      }
      return [...prev, { ...product, quantity: Math.min(1, product.stock), mode: 'qty', rawQty: undefined }];
    });
  };

  const handleBarCodeScanned = ({ data }: { data: string }) => {
    if (scanned) return;
    setScanned(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const product = products.find((p) => (p.sku || '').toLowerCase() === data.trim().toLowerCase());
    if (product) {
      addToCart(product);
      if (!continuousScan) {
        setScannerVisible(false);
        setTorchOn(false);
      }
    } else {
      Alert.alert('Not Found', `No product found with SKU: ${data}`);
    }
    setTimeout(() => setScanned(false), 1200);
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const { granted } = await requestPermission();
      if (!granted) {
        Alert.alert('Permission Required', 'Camera permission is needed to scan barcodes.');
        return;
      }
    }
    setScanned(false);
    setScannerVisible(true);
  };

  const updateQuantity = (id: string, nextQty: number | null, raw?: string) => {
    idempotencyKeyRef.current = makeKey();
    if (nextQty !== null && nextQty <= 0 && raw === undefined) {
      setCart((prev) => prev.filter((item) => item.id !== id));
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (nextQty === null) return { ...item, rawQty: raw };
        let clamped = nextQty;
        if (item.stock > 0 && clamped > item.stock) {
          clamped = item.stock;
          Alert.alert('Stock Limit', `Max available: ${item.stock.toFixed(1)} ${item.unit}`);
        }
        return { ...item, quantity: Math.max(0.001, Number(clamped.toFixed(3))), rawQty: raw };
      })
    );
  };

  const commitRawOnBlur = (id: string) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id || item.rawQty === undefined) return item;
        const parsed = parseFloat(item.rawQty);
        if (!item.rawQty.trim() || Number.isNaN(parsed) || parsed <= 0) {
          return { ...item, rawQty: undefined };
        }
        return item;
      })
    );
  };

  const toggleMode = (id: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              mode: item.mode === 'qty' ? 'price' : 'qty',
              rawQty: item.mode === 'qty' ? String(Math.round(item.quantity * item.salePrice)) : undefined,
            }
          : item
      )
    );
  };

  const subtotal = cart.reduce((acc, item) => acc + item.salePrice * item.quantity, 0);
  const rawDiscount = Math.max(0, parseFloat(discount) || 0);
  const safeDiscount = Math.min(rawDiscount, subtotal);
  const total = Math.max(0, subtotal - safeDiscount);
  const parsedPaidNow = Math.max(0, parseFloat(paidAmount) || 0);

  const handleCheckout = async () => {
    if (loading) return;

    if (isPaymentOnly) {
      const amt = parseFloat(paymentAmount);
      if (!selectedCustomerId) {
        Alert.alert('Customer Required', 'Please select a customer.');
        return;
      }
      if (Number.isNaN(amt) || amt <= 0) {
        Alert.alert('Invalid Amount', 'Please enter a valid payment amount.');
        return;
      }
      setLoading(true);
      const url = '/customers/pay';
      const body = {
        customerId: selectedCustomerId,
        amount: amt,
        note: paymentNote || 'Direct Payment via Mobile POS',
      };
      try {
        await api.post(url, body, { headers: { 'X-Idempotency-Key': idempotencyKeyRef.current } });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setReceipt({
          kind: 'payment',
          customerName: selectedCustomer?.name,
          customerPhone: selectedCustomer?.phone,
          items: [],
          subtotal: amt,
          discount: 0,
          total: amt,
          paidNow: amt,
        });
        setPaymentAmount('');
        setPaymentNote('');
        setSelectedCustomerId('');
        setSaleMode('cash');
        idempotencyKeyRef.current = makeKey();
        refreshAll();
      } catch (err: any) {
        if (isNetworkOfflineError(err)) {
          await enqueueOfflineAction({ method: 'POST', url, body, label: `Payment Rs.${amt}` });
          setReceipt({
            kind: 'payment',
            customerName: selectedCustomer?.name,
            customerPhone: selectedCustomer?.phone,
            items: [],
            subtotal: amt,
            discount: 0,
            total: amt,
            paidNow: amt,
            queuedOffline: true,
          });
          setPaymentAmount('');
          setPaymentNote('');
          setSelectedCustomerId('');
          setSaleMode('cash');
        } else {
          Alert.alert('Error', err?.response?.data?.message || 'Failed to record payment');
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (cart.length === 0) {
      Alert.alert('Empty Cart', 'Please add products before checkout.');
      return;
    }
    if (isUdhar && !selectedCustomerId) {
      setCustomerModalVisible(true);
      return;
    }

    setLoading(true);
    const receiptSnap: ReceiptState = {
      kind: isUdhar ? 'udhar' : 'cash',
      customerName: selectedCustomer?.name,
      customerPhone: selectedCustomer?.phone,
      items: cart.map((i) => ({
        name: i.name,
        unit: i.unit,
        quantity: i.quantity,
        priceAtTime: i.salePrice,
      })),
      subtotal,
      discount: safeDiscount,
      total,
      paidNow: isUdhar ? Math.min(parsedPaidNow, total) : total,
    };

    const url = isUdhar ? '/customers/transaction' : '/orders';
    const body = isUdhar
      ? {
          customerId: selectedCustomerId,
          items: cart.map((i) => ({ productId: i.id, quantity: i.quantity, priceAtTime: i.salePrice })),
          description: `Mobile POS Udhar: ${cart.map((i) => i.name).join(', ')}`,
          paidAmount: parsedPaidNow,
          discount: safeDiscount,
        }
      : {
          items: cart.map((i) => ({ productId: i.id, quantity: i.quantity, priceAtTime: i.salePrice })),
          isUdhar: false,
          discount: safeDiscount,
        };

    try {
      await api.post(url, body, { headers: { 'X-Idempotency-Key': idempotencyKeyRef.current } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setReceipt(receiptSnap);
      setCart([]);
      setSelectedCustomerId('');
      setDiscount('0');
      setPaidAmount('0');
      setSaleMode('cash');
      idempotencyKeyRef.current = makeKey();
      refreshAll();
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        await enqueueOfflineAction({
          method: 'POST',
          url,
          body,
          label: isUdhar ? `Udhar ${formatPkr(total)}` : `Sale ${formatPkr(total)}`,
        });
        setReceipt({ ...receiptSnap, queuedOffline: true });
        setCart([]);
        setSelectedCustomerId('');
        setDiscount('0');
        setPaidAmount('0');
        setSaleMode('cash');
        idempotencyKeyRef.current = makeKey();
      } else {
        Alert.alert('Checkout Failed', err?.response?.data?.message || 'Failed to record sale');
      }
    } finally {
      setLoading(false);
    }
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

  const filteredCustomers = useMemo(
    () => rankSearchMatches(customers, customerSearch, (c) => [c.name, c.phone], 40),
    [customers, customerSearch]
  );

  const shareReceiptText = (rec: ReceiptState) => {
    const lines = [
      `STORE MANAGEMENT RECEIPT`,
      rec.customerName ? `Customer: ${rec.customerName}` : null,
      ...rec.items.map((i) => `- ${i.name} (${i.quantity} ${i.unit}) = ${formatPkr(i.quantity * i.priceAtTime)}`),
      rec.discount > 0 ? `Subtotal: ${formatPkr(rec.subtotal)} | Discount: ${formatPkr(rec.discount)}` : null,
      rec.kind === 'payment' ? `Payment Received: ${formatPkr(rec.total)}` : `Net Total: ${formatPkr(rec.total)}`,
      rec.kind === 'udhar' && rec.paidNow !== undefined
        ? `Paid Now: ${formatPkr(rec.paidNow)} | Added Udhar: ${formatPkr(Math.max(0, rec.total - rec.paidNow))}`
        : null,
    ]
      .filter(Boolean)
      .join('\n');
    return lines;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Search & Mode Header */}
        <View style={styles.header}>
          <View style={styles.searchContainer}>
            <Search size={18} color="rgba(255,255,255,0.4)" style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search products or SKU..."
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

          <TouchableOpacity style={styles.scanButton} onPress={openScanner}>
            <Scan size={22} color={Colors.dark.amber} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.payToggleBtn, isPaymentOnly && styles.payToggleBtnActive]}
            onPress={() => setSaleMode(isPaymentOnly ? 'cash' : 'payment')}
          >
            <Banknote size={22} color={isPaymentOnly ? '#0a0a0f' : Colors.dark.amber} />
          </TouchableOpacity>
        </View>

        {/* Category Filter Chips */}
        {!isPaymentOnly && categories.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
            style={{ maxHeight: 40, marginBottom: 6 }}
          >
            <TouchableOpacity
              onPress={() => setSelectedCategoryId('ALL')}
              style={[styles.chip, selectedCategoryId === 'ALL' && styles.chipActive]}
            >
              <Text style={[styles.chipText, selectedCategoryId === 'ALL' && styles.chipTextActive]}>
                All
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

        {/* 3-Way Toggle when Cart Active or Payment Only */}
        {(cart.length > 0 || isPaymentOnly) && (
          <View style={styles.modeBar}>
            {[
              { id: 'cash' as const, label: 'Cash Sale', icon: Banknote },
              { id: 'udhar' as const, label: 'Udhar Sale', icon: CreditCard },
              { id: 'payment' as const, label: 'Pay Udhar', icon: User },
            ].map((m) => {
              const Icon = m.icon;
              const active = saleMode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[
                    styles.modeBtn,
                    active &&
                      (m.id === 'udhar'
                        ? styles.modeBtnRose
                        : m.id === 'payment'
                          ? styles.modeBtnEmerald
                          : styles.modeBtnAmber),
                  ]}
                  onPress={() => {
                    setSaleMode(m.id);
                    if ((m.id === 'udhar' || m.id === 'payment') && !selectedCustomerId) {
                      setCustomerModalVisible(true);
                    }
                  }}
                >
                  <Icon size={14} color={active ? '#0a0a0f' : 'rgba(255,255,255,0.6)'} />
                  <Text style={[styles.modeBtnText, active && { color: '#0a0a0f' }]}>{m.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {(isUdhar || isPaymentOnly) && (
          <TouchableOpacity style={styles.customerSelector} onPress={() => setCustomerModalVisible(true)}>
            <User size={18} color={isUdhar ? Colors.dark.rose : '#10b981'} style={{ marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.selectorLabel}>
                {isPaymentOnly ? 'Collect Payment From' : 'Udhar Customer'}
              </Text>
              <Text style={[styles.selectorValue, !selectedCustomer && { color: 'rgba(255,255,255,0.4)' }]}>
                {selectedCustomer
                  ? `${selectedCustomer.name} (Bal: ${formatPkr(selectedCustomer.currentBalance || 0)})`
                  : 'Tap to select customer...'}
              </Text>
            </View>
            <ChevronRight size={18} color="rgba(255,255,255,0.3)" />
          </TouchableOpacity>
        )}

        {isPaymentOnly ? (
          <ScrollView style={{ flex: 1, paddingHorizontal: 18 }} keyboardShouldPersistTaps="handled">
            <View style={styles.paymentBox}>
              <Text style={styles.paymentTitle}>Direct Udhar Payment</Text>
              <Text style={styles.paymentSub}>Reduce customer Udhar balance directly</Text>

              <Text style={styles.fieldLabel}>Amount Received (Rs.)</Text>
              <TextInput
                style={styles.fieldInput}
                value={paymentAmount}
                onChangeText={setPaymentAmount}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor="rgba(255,255,255,0.25)"
              />

              <Text style={styles.fieldLabel}>Note (Optional)</Text>
              <TextInput
                style={[styles.fieldInput, { height: 74, textAlignVertical: 'top', paddingTop: 12 }]}
                value={paymentNote}
                onChangeText={setPaymentNote}
                placeholder="e.g. Cash in hand / bank transfer..."
                placeholderTextColor="rgba(255,255,255,0.25)"
                multiline
              />

              <TouchableOpacity style={styles.payNowBtn} onPress={handleCheckout} disabled={loading}>
                <LinearGradient colors={['#10b981', '#059669']} style={styles.payNowGradient}>
                  {loading ? (
                    <ActivityIndicator color="#0a0a0f" />
                  ) : (
                    <Text style={styles.payNowText}>Record Payment Now</Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </ScrollView>
        ) : (
          <FlatList
            data={filteredProducts}
            keyExtractor={(item) => item.id}
            initialNumToRender={12}
            maxToRenderPerBatch={15}
            windowSize={7}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={productsQuery.isRefetching}
                onRefresh={refreshAll}
                tintColor={Colors.dark.amber}
              />
            }
            renderItem={({ item }) => {
              const cartItem = cart.find((c) => c.id === item.id);
              const out = (item.stock || 0) <= 0;
              return (
                <View style={[styles.productCard, out && { opacity: 0.45 }]}>
                  <TouchableOpacity style={{ flex: 1 }} onPress={() => addToCart(item)} disabled={out}>
                    <Text style={styles.productName}>{item.name}</Text>
                    <Text style={styles.productPrice}>
                      {formatPkr(item.salePrice)} / {item.unit}
                    </Text>
                    <Text style={[styles.productStock, item.stock <= 5 && { color: Colors.dark.rose }]}>
                      {out ? 'Out of Stock' : `Stock: ${Number(item.stock).toFixed(1)} ${item.unit}`}
                    </Text>
                  </TouchableOpacity>

                  {cartItem ? (
                    <View style={styles.cartControlWrapper}>
                      <View style={styles.modeToggleMini}>
                        <TouchableOpacity
                          onPress={() => toggleMode(item.id)}
                          style={[styles.miniModeBtn, cartItem.mode === 'qty' && styles.miniModeBtnActive]}
                        >
                          <Text style={[styles.miniModeText, cartItem.mode === 'qty' && { color: '#0a0a0f' }]}>
                            QTY
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => toggleMode(item.id)}
                          style={[styles.miniModeBtn, cartItem.mode === 'price' && styles.miniModeBtnActive]}
                        >
                          <Text style={[styles.miniModeText, cartItem.mode === 'price' && { color: '#0a0a0f' }]}>
                            RS
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.quantityControls}>
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => updateQuantity(item.id, cartItem.quantity - 1)}
                        >
                          <Minus size={16} color={Colors.dark.amber} />
                        </TouchableOpacity>
                        <TextInput
                          style={styles.quantityInput}
                          value={cartItem.rawQty !== undefined ? cartItem.rawQty : String(cartItem.quantity)}
                          keyboardType="decimal-pad"
                          onChangeText={(val) => {
                            const num = parseFloat(val);
                            if (val.trim() === '' || val.endsWith('.') || Number.isNaN(num) || num <= 0) {
                              updateQuantity(item.id, null, val);
                            } else if (cartItem.mode === 'price') {
                              updateQuantity(
                                item.id,
                                item.salePrice > 0 ? num / item.salePrice : item.quantity,
                                val
                              );
                            } else {
                              updateQuantity(item.id, num, val);
                            }
                          }}
                          onBlur={() => commitRawOnBlur(item.id)}
                        />
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => addToCart(item)}
                        >
                          <Plus size={16} color={Colors.dark.amber} />
                        </TouchableOpacity>
                      </View>

                      {cartItem.mode === 'price' && (
                        <Text style={styles.calcPreview}>
                          {cartItem.quantity.toFixed(2)} {item.unit}
                        </Text>
                      )}
                    </View>
                  ) : (
                    <TouchableOpacity
                      onPress={() => addToCart(item)}
                      disabled={out}
                      style={styles.addButton}
                    >
                      <Plus size={20} color="#0a0a0f" />
                    </TouchableOpacity>
                  )}
                </View>
              );
            }}
            contentContainerStyle={styles.listContent}
          />
        )}

        {/* Checkout Sticky Footer */}
        {!isPaymentOnly && cart.length > 0 && (
          <View style={styles.checkoutContainer}>
            <View style={styles.checkoutTopInputs}>
              <View style={styles.miniInputCard}>
                <Text style={styles.miniLabel}>Discount (Rs)</Text>
                <TextInput
                  style={styles.miniInput}
                  keyboardType="numeric"
                  value={discount}
                  onChangeText={setDiscount}
                  placeholder="0"
                  placeholderTextColor="rgba(255,255,255,0.3)"
                />
              </View>

              {isUdhar && (
                <View style={[styles.miniInputCard, { borderColor: 'rgba(244,63,94,0.3)' }]}>
                  <Text style={[styles.miniLabel, { color: '#fb7185' }]}>Paid Now (Rs)</Text>
                  <TextInput
                    style={styles.miniInput}
                    keyboardType="numeric"
                    value={paidAmount}
                    onChangeText={setPaidAmount}
                    placeholder="0"
                    placeholderTextColor="rgba(255,255,255,0.3)"
                  />
                </View>
              )}

              <TouchableOpacity
                style={styles.clearCartBtn}
                onPress={() => {
                  setCart([]);
                  setDiscount('0');
                  setPaidAmount('0');
                }}
              >
                <Trash2 size={16} color="#fb7185" />
              </TouchableOpacity>
            </View>

            <View style={styles.totalRow}>
              <View>
                <Text style={styles.totalLabel}>{isUdhar ? 'Remaining Udhar' : 'Total Payable'}</Text>
                {safeDiscount > 0 && (
                  <Text style={styles.subDiscountNote}>
                    Subtotal {formatPkr(subtotal)} · Disc -{formatPkr(safeDiscount)}
                  </Text>
                )}
              </View>
              <Text style={[styles.totalValue, isUdhar && { color: Colors.dark.rose }]}>
                {formatPkr(isUdhar ? Math.max(0, total - parsedPaidNow) : total)}
              </Text>
            </View>

            <TouchableOpacity style={styles.checkoutButton} onPress={handleCheckout} disabled={loading}>
              <LinearGradient
                colors={isUdhar ? ['#f43f5e', '#e11d48'] : ['#f59e0b', '#d97706']}
                style={styles.checkoutGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                {loading ? (
                  <ActivityIndicator color={isUdhar ? '#fff' : '#0a0a0f'} />
                ) : (
                  <>
                    <ShoppingCart size={19} color={isUdhar ? '#fff' : '#0a0a0f'} />
                    <Text style={[styles.checkoutText, isUdhar && { color: '#fff' }]}>
                      {isUdhar
                        ? `Post Udhar (${selectedCustomer?.name || 'Pick Customer'})`
                        : `Complete Cash Sale (${cart.length})`}
                    </Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}

        {/* Customer Picker Modal */}
        <Modal
          visible={customerModalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setCustomerModalVisible(false)}
        >
          <KeyboardAvoidingView
            style={styles.custModalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={styles.custModalContent}>
              <View style={styles.custModalHeader}>
                <Text style={styles.custModalTitle}>Select Customer</Text>
                <TouchableOpacity onPress={() => setCustomerModalVisible(false)}>
                  <X size={24} color="rgba(255,255,255,0.6)" />
                </TouchableOpacity>
              </View>

              <View style={styles.custSearchBar}>
                <Search size={16} color="rgba(255,255,255,0.35)" style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.custSearchInput}
                  placeholder="Search customers..."
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  value={customerSearch}
                  onChangeText={setCustomerSearch}
                  autoFocus
                />
              </View>

              <FlatList
                data={filteredCustomers}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 30 }}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[styles.custItem, selectedCustomerId === item.id && styles.custItemSelected]}
                    onPress={() => {
                      setSelectedCustomerId(item.id);
                      setCustomerModalVisible(false);
                      setCustomerSearch('');
                    }}
                  >
                    <View style={styles.custAvatar}>
                      <Text style={styles.custAvatarText}>{(item.name || '?').charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.custName}>{item.name}</Text>
                      <Text style={styles.custPhone}>{item.phone}</Text>
                    </View>
                    <Text
                      style={{
                        color: (item.currentBalance || 0) > 0 ? Colors.dark.rose : '#10b981',
                        fontWeight: '800',
                      }}
                    >
                      {formatPkr(item.currentBalance || 0)}
                    </Text>
                  </TouchableOpacity>
                )}
                ListEmptyComponent={
                  <Text style={{ color: 'rgba(255,255,255,0.4)', textAlign: 'center', padding: 30 }}>
                    No matching customers
                  </Text>
                }
              />
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* Barcode Scanner Modal */}
        <Modal
          visible={scannerVisible}
          animationType="slide"
          onRequestClose={() => {
            setScannerVisible(false);
            setTorchOn(false);
          }}
        >
          <View style={styles.scannerContainer}>
            <CameraView
              onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'code128', 'upc_a', 'upc_e'] }}
              style={StyleSheet.absoluteFillObject}
            />
            <View style={styles.scannerOverlay}>
              <View style={styles.scannerTarget} />
              <Text style={styles.scannerText}>
                {continuousScan ? 'Continuous Mode Active (Scan items)' : 'Center barcode inside frame'}
              </Text>
              <View style={styles.scannerBtnRow}>
                <TouchableOpacity
                  style={[styles.scannerBtn, torchOn && { backgroundColor: '#f59e0b' }]}
                  onPress={() => setTorchOn((v) => !v)}
                >
                  <Zap size={20} color={torchOn ? '#0a0a0f' : '#fff'} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.scannerBtn, continuousScan && { backgroundColor: '#10b981' }]}
                  onPress={() => setContinuousScan((v) => !v)}
                >
                  <Text style={{ color: continuousScan ? '#0a0a0f' : '#fff', fontSize: 11, fontWeight: '900' }}>
                    {continuousScan ? 'MULTI' : '1x'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.scannerBtn}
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

        {/* Post-Sale Digital Receipt Modal */}
        <Modal visible={Boolean(receipt)} transparent animationType="fade" onRequestClose={() => setReceipt(null)}>
          <View style={styles.receiptOverlay}>
            {receipt && (
              <View style={styles.receiptCard}>
                <View style={styles.receiptHeader}>
                  <CheckCircle2 size={24} color="#10b981" />
                  <Text style={styles.receiptTitle}>
                    {receipt.queuedOffline ? 'Saved Offline (Auto-Sync Ready)' : 'Transaction Recorded'}
                  </Text>
                </View>

                <View style={styles.receiptBody}>
                  {receipt.customerName && (
                    <Text style={styles.receiptCustomer}>Customer: {receipt.customerName}</Text>
                  )}
                  {receipt.items.slice(0, 8).map((item, idx) => (
                    <View key={idx} style={styles.receiptItemRow}>
                      <Text style={styles.receiptItemText} numberOfLines={1}>
                        {item.name} ({item.quantity} {item.unit})
                      </Text>
                      <Text style={styles.receiptItemAmount}>{formatPkr(item.quantity * item.priceAtTime)}</Text>
                    </View>
                  ))}
                  {receipt.discount > 0 && (
                    <View style={styles.receiptItemRow}>
                      <Text style={{ color: '#fbbf24', fontSize: 12 }}>Discount</Text>
                      <Text style={{ color: '#fbbf24', fontSize: 12 }}>-{formatPkr(receipt.discount)}</Text>
                    </View>
                  )}
                  <View style={styles.receiptTotalRow}>
                    <Text style={styles.receiptTotalLabel}>
                      {receipt.kind === 'payment' ? 'Payment Received' : 'Net Total'}
                    </Text>
                    <Text style={styles.receiptTotalValue}>{formatPkr(receipt.total)}</Text>
                  </View>
                </View>

                <View style={styles.receiptActions}>
                  <TouchableOpacity
                    style={styles.shareBtn}
                    onPress={() => Share.share({ message: shareReceiptText(receipt) })}
                  >
                    <Share2 size={16} color="#fff" />
                    <Text style={styles.shareBtnText}>Share</Text>
                  </TouchableOpacity>

                  {receipt.customerPhone && (
                    <TouchableOpacity
                      style={[styles.shareBtn, { backgroundColor: '#10b981' }]}
                      onPress={() => {
                        const url = buildWhatsAppUrl(receipt.customerPhone!, shareReceiptText(receipt));
                        if (url) Linking.openURL(url).catch(() => {});
                      }}
                    >
                      <MessageCircle size={16} color="#0a0a0f" />
                      <Text style={[styles.shareBtnText, { color: '#0a0a0f' }]}>WhatsApp</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity style={styles.doneBtn} onPress={() => setReceipt(null)}>
                    <Text style={styles.doneBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </Modal>
      </KeyboardAvoidingView>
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
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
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
    height: 46,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
  },
  scanButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payToggleBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payToggleBtnActive: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  chipsRow: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  chipActive: {
    backgroundColor: '#f59e0b',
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
  modeBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 8,
    gap: 6,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  modeBtnAmber: {
    backgroundColor: '#f59e0b',
  },
  modeBtnRose: {
    backgroundColor: '#f43f5e',
  },
  modeBtnEmerald: {
    backgroundColor: '#10b981',
  },
  modeBtnText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 11,
    fontWeight: '800',
  },
  customerSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.25)',
  },
  selectorLabel: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  selectorValue: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    padding: 13,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  productName: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },
  productPrice: {
    color: Colors.dark.amber,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  productStock: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 11,
    marginTop: 2,
  },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#f59e0b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartControlWrapper: {
    alignItems: 'flex-end',
    gap: 5,
  },
  modeToggleMini: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 8,
    padding: 2,
  },
  miniModeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  miniModeBtnActive: {
    backgroundColor: '#f59e0b',
  },
  miniModeText: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 9,
    fontWeight: '900',
  },
  quantityControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(245,158,11,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantityInput: {
    minWidth: 42,
    textAlign: 'center',
    color: '#fff',
    fontSize: 14,
    fontWeight: '900',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  calcPreview: {
    color: '#fbbf24',
    fontSize: 10,
    fontWeight: '700',
  },
  checkoutContainer: {
    backgroundColor: '#131420',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  checkoutTopInputs: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  miniInputCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  miniLabel: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  miniInput: {
    color: '#fbbf24',
    fontSize: 15,
    fontWeight: '900',
    padding: 0,
    marginTop: 2,
  },
  clearCartBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(244,63,94,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  totalLabel: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 12,
    fontWeight: '800',
  },
  subDiscountNote: {
    color: '#fbbf24',
    fontSize: 11,
    fontWeight: '600',
  },
  totalValue: {
    color: '#fbbf24',
    fontSize: 26,
    fontWeight: '900',
  },
  checkoutButton: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  checkoutGradient: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  checkoutText: {
    color: '#0a0a0f',
    fontSize: 14,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  paymentBox: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 10,
    marginTop: 6,
  },
  paymentTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '900',
  },
  paymentSub: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
    marginBottom: 6,
  },
  fieldLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  fieldInput: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    height: 48,
    paddingHorizontal: 14,
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  payNowBtn: {
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 8,
  },
  payNowGradient: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payNowText: {
    color: '#0a0a0f',
    fontSize: 15,
    fontWeight: '900',
  },
  custModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'flex-end',
  },
  custModalContent: {
    backgroundColor: '#131420',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '78%',
    padding: 18,
  },
  custModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  custModalTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '900',
  },
  custSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  custSearchInput: {
    flex: 1,
    color: '#fff',
    fontSize: 14,
  },
  custItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    gap: 10,
  },
  custItemSelected: {
    backgroundColor: 'rgba(245,158,11,0.1)',
    borderRadius: 12,
  },
  custAvatar: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(245,158,11,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  custAvatarText: {
    color: '#fbbf24',
    fontWeight: '900',
  },
  custName: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },
  custPhone: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 11,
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
    gap: 18,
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
    fontWeight: '800',
  },
  scannerBtnRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 18,
  },
  scannerBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  receiptCard: {
    backgroundColor: '#131420',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    gap: 14,
  },
  receiptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  receiptTitle: {
    color: '#34d399',
    fontSize: 16,
    fontWeight: '900',
    flex: 1,
  },
  receiptBody: {
    backgroundColor: '#0c0c14',
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  receiptCustomer: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 13,
    marginBottom: 4,
  },
  receiptItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  receiptItemText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    flex: 1,
  },
  receiptItemAmount: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 12,
  },
  receiptTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  receiptTotalLabel: {
    color: '#fff',
    fontWeight: '900',
    fontSize: 14,
  },
  receiptTotalValue: {
    color: '#fbbf24',
    fontWeight: '900',
    fontSize: 17,
  },
  receiptActions: {
    flexDirection: 'row',
    gap: 8,
  },
  shareBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  shareBtnText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
  },
  doneBtn: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#f59e0b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    color: '#0a0a0f',
    fontWeight: '900',
    fontSize: 13,
  },
});
