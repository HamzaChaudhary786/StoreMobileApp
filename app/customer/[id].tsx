import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput, FlatList, Platform, KeyboardAvoidingView, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api, API_URL } from '../../lib/api';
import { Colors } from '../../constants/theme';
import { buildWhatsAppUrl } from '../../lib/formatters';
import { rankSearchMatches } from '../../lib/searchRank';
import { ChevronLeft, Phone, MapPin, ArrowUpRight, ArrowDownLeft, CheckCircle2, Plus, X, MessageSquare, Search, Package, Trash2, Edit2, ScanLine, AlertTriangle, User, Calendar, Image as ImageIcon, Camera, MessageCircle } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

interface UdharItem {
  productId: string;
  quantity: number;
  rawQty?: string;
  priceAtTime: number;
  unit: string;
  name: string;
  mode: 'qty' | 'price';
}

interface UdharForm {
  items: UdharItem[];
  description: string;
  paidAmount?: number;
}

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams();
  const customerId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const [customer, setCustomer] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'history' | 'payments' | 'photos'>('history');
  const [khataPhotos, setKhataPhotos] = useState<any[]>([]);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<any | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  
  // Modals
  const [payModalVisible, setPayModalVisible] = useState(false);
  const [udharModalVisible, setUdharModalVisible] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '', address: '' });
  const [historyFilter, setHistoryFilter] = useState<'all' | 'missing_price'>('all');
  const [priceEditItem, setPriceEditItem] = useState<any | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);

  // Udhar Form State
  const [products, setProducts] = useState<any[]>([]);
  const [udharForm, setUdharForm] = useState<UdharForm>({
    items: [{ productId: '', quantity: 1, rawQty: '1', priceAtTime: 0, unit: 'pcs', name: '', mode: 'qty' }],
    description: '',
    paidAmount: 0
  });

  const parseSmartQuantity = (input: string, unitPrice: number): number | null => {
    const str = input.toLowerCase().trim();
    if (!str) return null;

    // 1. Price Based
    const priceMatch = str.match(/^(\d+(\.\d+)?)\s*(rs|rupees|rp|rupaye)$/) || str.match(/^(rs|rupees)\s*(\d+(\.\d+)?)$/);
    if (priceMatch) {
      const amount = parseFloat(priceMatch[1] || priceMatch[2]);
      return unitPrice > 0 ? amount / unitPrice : 0;
    }

    // 2. Local Fractions
    if (str === 'half kg' || str === 'half kilo' || str === 'aadha kilo' || str === 'aadha' || str === 'half') return 0.5;
    if (str === 'quarter' || str === 'quarter kg' || str === 'pao' || str === 'paa') return 0.25;
    if (str === 'three quarter' || str === 'pauna' || str === 'pona') return 0.75;
    if (str === 'sawa kg' || str === 'sawa') return 1.25;
    if (str === 'dedh kg' || str === 'dedh') return 1.5;
    if (str === 'dhayi kg' || str === 'dhayi' || str === 'adhai') return 2.5;

    // 3. Weight Units
    const gramMatch = str.match(/^(\d+(\.\d+)?)\s*(g|gram|grams)$/);
    if (gramMatch) return parseFloat(gramMatch[1]) / 1000;

    const kgMatch = str.match(/^(\d+(\.\d+)?)\s*(kg|kilo|kilos|kgm)$/);
    if (kgMatch) return parseFloat(kgMatch[1]);

    const num = parseFloat(str);
    return isNaN(num) ? null : num;
  };

  // Product Picker State
  const [udharModalView, setUdharModalView] = useState<'form' | 'picker'>('form');
  const [productSearch, setProductSearch] = useState('');
  const [currentPickingIndex, setCurrentPickingIndex] = useState<number | null>(null);

  const getUnitDisplay = (unit: string, name: string = '') => {
    const u = unit?.toLowerCase() || '';
    const n = name?.toLowerCase() || '';
    if (['kg', 'g', 'gram'].some(k => u.includes(k)) || n.includes('rice')) return 'kg';
    if (['ltr', 'litre', 'ml', 'bottle'].some(k => u.includes(k)) || n.includes('oil') || n.includes('milk')) return 'ltr';
    return 'pcs';
  };

  const fetchCustomerData = async () => {
    try {
      const [token, custRes, prodRes, photosRes] = await Promise.all([
        AsyncStorage.getItem('token'),
        api.get(`/customers/${customerId}`),
        api.get('/products'),
        api.get(`/customers/${customerId}/khata-photos?light=1`).catch(() => ({ data: [] }))
      ]);
      setAuthToken(token);
      setCustomer(custRes.data);
      setProducts(prodRes.data);
      setKhataPhotos(Array.isArray(photosRes.data) ? photosRes.data : []);
    } catch (error: any) {
      console.error('Failed to fetch data', error);
      Alert.alert('Error', 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const handleAddDirectKhataPhoto = async (source: 'camera' | 'gallery') => {
    if (!customerId || uploadingPhoto) return;
    try {
      let assets: ImagePicker.ImagePickerAsset[] = [];
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permission Required', 'Camera permission is needed to take a Khata photo.');
          return;
        }
        const camRes = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.65,
          base64: true,
        });
        if (!camRes.canceled && camRes.assets?.length) assets = camRes.assets;
      } else {
        const galRes = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: 5,
          quality: 0.65,
          base64: true,
        });
        if (!galRes.canceled && galRes.assets?.length) assets = galRes.assets;
      }

      const rawAssets = assets.filter((a) => Boolean(a.uri)).slice(0, 5);
      if (rawAssets.length === 0) return;

      const valid = await Promise.all(
        rawAssets.map(async (a) => {
          const manip = await ImageManipulator.manipulateAsync(
            a.uri,
            [{ resize: { width: 1280 } }],
            { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG, base64: true }
          );
          return { base64: manip.base64 || a.base64 || '', mimeType: 'image/jpeg' };
        })
      );
      if (valid.every((v) => !v.base64)) return;

      setUploadingPhoto(true);
      const res = await api.post(`/customers/${customerId}/khata-photos`, {
        images: valid.map((a, idx) => ({
          base64: a.base64,
          mimeType: a.mimeType || 'image/jpeg',
          pageLabel: `Khata Page ${khataPhotos.length + idx + 1}`,
        })),
      });
      const photosRes = await api.get(`/customers/${customerId}/khata-photos?light=1`);
      setKhataPhotos(Array.isArray(photosRes.data) ? photosRes.data : []);
      if (Number(res.data?.savedPhotosCount || 0) > 0) {
        Alert.alert('Saved', res.data.message || 'Khata photo(s) saved!');
      } else {
        Alert.alert('Already Saved', 'Yeh photo pehle se Khata mein mojood hai (duplicate skip kiya gaya).');
      }
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.response?.data?.message || 'Could not save Khata photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDeleteKhataPhoto = (photoId: string) => {
    Alert.alert(
      'Delete Khata Photo?',
      'Transactions linked to this photo will remain in Khata.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/customers/khata-photos/${photoId}`);
              setKhataPhotos((prev) => prev.filter((p) => p.id !== photoId));
              if (zoomPhoto?.id === photoId) setZoomPhoto(null);
            } catch (err: any) {
              Alert.alert('Error', err?.response?.data?.message || 'Failed to delete photo');
            }
          }
        }
      ]
    );
  };

  useEffect(() => {
    if (customerId) {
      fetchCustomerData();
    }
  }, [customerId]);

  const handleSaveMissingPrice = async (overrideAmount?: number) => {
    if (!priceEditItem) return;
    const raw = overrideAmount !== undefined ? String(overrideAmount) : priceInput;
    const val = parseFloat(raw);
    if (Number.isNaN(val) || val <= 0) {
      Alert.alert('Invalid Price', 'Please enter a valid price greater than 0');
      return;
    }
    setSavingPrice(true);
    try {
      await api.patch(`/customers/transaction-item/${priceEditItem.id}/price`, {
        totalPrice: val,
      });
      Alert.alert('Price Saved', `Price ₨${val} added and balance updated!`);
      setPriceEditItem(null);
      setPriceInput('');
      fetchCustomerData();
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed to update price');
    } finally {
      setSavingPrice(false);
    }
  };

  const handlePayment = async () => {
    if (!payAmount || isNaN(Number(payAmount))) {
      Alert.alert('Error', 'Please enter a valid amount');
      return;
    }
    setSubmitting(true);
    try {
      await api.post(
        '/customers/pay',
        {
          customerId: customerId,
          amount: Number(payAmount),
          note: payNote,
        },
        { headers: { 'X-Idempotency-Key': `mpay_${customerId}_${Date.now()}` } }
      );
      Alert.alert('Success', 'Payment recorded!');
      setPayModalVisible(false);
      setPayAmount('');
      setPayNote('');
      fetchCustomerData();
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddUdhar = async () => {
    const validItems = udharForm.items.filter(i => i.productId && i.quantity > 0);
    if (validItems.length === 0) {
      Alert.alert('Error', 'Please add at least one product');
      return;
    }
    setSubmitting(true);
    const total = udharForm.items.reduce((acc, i) => acc + (i.quantity * i.priceAtTime), 0);
    const paid = udharForm.paidAmount || 0;
    
    try {
      await api.post(
        '/customers/transaction',
        {
          customerId: customerId,
          items: validItems,
          description: udharForm.description,
          paidAmount: paid,
        },
        { headers: { 'X-Idempotency-Key': `mudh_${customerId}_${Date.now()}` } }
      );
      Alert.alert('Success', 'Udhar entry added!');
      setUdharModalVisible(false);
      setUdharModalView('form');
      setUdharForm({ items: [{ productId: '', quantity: 1, rawQty: '1', priceAtTime: 0, unit: 'pcs', name: '', mode: 'qty' }], description: '', paidAmount: 0 });
      fetchCustomerData();
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const updateUdharItem = (index: number, field: keyof UdharItem, value: any) => {
    const newItems = [...udharForm.items];
    if (field === 'productId') {
      const prod = products.find(p => p.id === value);
      newItems[index] = {
        ...newItems[index],
        productId: value,
        name: prod?.name || '',
        priceAtTime: prod?.salePrice || 0,
        unit: prod?.unit || 'pcs',
        rawQty: '1',
        quantity: 1,
        mode: 'qty'
      };
    } else {
      newItems[index] = { ...newItems[index], [field]: value };
    }
    setUdharForm({ ...udharForm, items: newItems });
  };


  const handleDeleteCustomer = async () => {
    if (!customer || deleteConfirmName !== customer.name) {
      Alert.alert('Error', 'Customer name does not match');
      return;
    }

    setSubmitting(true);
    try {
      await api.delete(`/customers/${customerId}`);
      setDeleteModalVisible(false);
      Alert.alert('Success', 'Customer deleted successfully');
      router.back();
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed to delete customer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateCustomer = async () => {
    if (!editForm.name || !editForm.phone) {
      Alert.alert('Error', 'Name and Phone are required');
      return;
    }

    setSubmitting(true);
    try {
      await api.patch(`/customers/${customerId}`, editForm);
      Alert.alert('Success', 'Customer updated successfully');
      setEditModalVisible(false);
      fetchCustomerData();
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed to update customer');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.dark.amber} />
      </View>
    );
  }

  const renderTransaction = ({ item }: { item: any }) => (
    <View
      style={[
        styles.historyCard,
        item.hasMissingPrice && { borderColor: '#fbbf24', borderWidth: 1.5, backgroundColor: 'rgba(245,158,11,0.06)' },
      ]}
      key={item.id}
    >
      <View style={styles.historyTop}>
        <View style={[styles.historyTypeRow, { flexWrap: 'wrap', flex: 1, marginRight: 8 }]}>
          <View style={styles.datePill}>
            <Calendar size={11} color="#818cf8" />
            <Text style={styles.datePillText}>
              {(item.transactionDate || item.createdAt)
                ? new Date(item.transactionDate || item.createdAt).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' })
                : '---'}
            </Text>
          </View>
          {!!item.takenBy && (
            <View style={styles.takenByBadge}>
              <User size={11} color="#38bdf8" />
              <Text style={styles.takenByText}>{item.takenBy}</Text>
            </View>
          )}
          {item.source === 'SCANNER' && (
            <View style={[styles.statusBadge, { backgroundColor: 'rgba(139,92,246,0.2)' }]}>
              <Text style={[styles.statusText, { color: '#c4b5fd' }]}>SCANNED</Text>
            </View>
          )}
          {!!item.photoId && (
            <TouchableOpacity
              style={[styles.statusBadge, { backgroundColor: 'rgba(56,189,248,0.2)', flexDirection: 'row', alignItems: 'center', gap: 3 }]}
              onPress={() => {
                const found = khataPhotos.find((p) => p.id === item.photoId);
                if (found) setZoomPhoto(found);
                else setActiveTab('photos');
              }}
            >
              <ImageIcon size={10} color="#38bdf8" />
              <Text style={[styles.statusText, { color: '#38bdf8' }]}>PHOTO</Text>
            </TouchableOpacity>
          )}
          {item.hasMissingPrice && (
            <View style={[styles.statusBadge, { backgroundColor: '#fbbf24' }]}>
              <Text style={[styles.statusText, { color: '#000' }]}>PRICE MISSING</Text>
            </View>
          )}
          <View style={[styles.statusBadge, { backgroundColor: item.isPaid ? 'rgba(16,185,129,0.1)' : 'rgba(244,63,94,0.1)' }]}>
            <Text style={[styles.statusText, { color: item.isPaid ? '#10b981' : '#fb7185' }]}>
              {item.isPaid ? 'PAID' : 'UNPAID'}
            </Text>
          </View>
        </View>
        <Text style={[styles.historyAmount, item.hasMissingPrice ? { color: '#fbbf24' } : { color: '#fff' }]}>
          ₨{(item.totalAmount || 0).toFixed(0)}{item.hasMissingPrice ? '+' : ''}
        </Text>
      </View>

      {item.items && item.items.length > 0 ? (
        <View style={styles.itemsList}>
          {item.items.map((i: any, idx: number) => {
            const label = i.product?.name || i.itemName || 'Manual Item';
            const unit = i.product?.unit || i.unit || 'pcs';
            const lineTotal = i.totalPrice ?? (i.quantity * i.priceAtTime);
            return (
              <View
                key={i.id || idx}
                style={[
                  styles.itemRow,
                  i.isPriceMissing && styles.itemRowMissing,
                ]}
              >
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={[styles.itemName, i.isPriceMissing && { color: '#fef08a' }]}>{label}</Text>
                  <Text style={styles.itemDetails}>
                    {i.quantity || 0} {unit}
                    {!i.isPriceMissing && i.totalPrice !== null ? ` × ₨${Number(i.priceAtTime || 0).toFixed(0)} = ₨${Number(lineTotal || 0).toFixed(0)}` : ''}
                    {i.totalPrice === null && !i.isPriceMissing ? ' (Included in bill total)' : ''}
                  </Text>
                </View>
                {i.isPriceMissing && (
                  <TouchableOpacity
                    style={styles.addPricePill}
                    onPress={() => {
                      setPriceEditItem(i);
                      setPriceInput('');
                    }}
                  >
                    <AlertTriangle size={11} color="#000" />
                    <Text style={styles.addPricePillText}>Add Price</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.historyTitle}>{item.description || 'Udhar Purchase'}</Text>
      )}

      <View style={styles.actionRow}>
        {!item.isPaid && !item.hasMissingPrice && (
          <TouchableOpacity 
            style={[styles.miniActionBtn, { backgroundColor: 'rgba(16,185,129,0.1)' }]}
            onPress={() => handlePaySpecificTransaction(item)}
          >
            <Text style={[styles.miniActionBtnText, { color: '#10b981' }]}>MARK PAID</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity 
          style={[styles.miniActionBtn, { backgroundColor: 'rgba(244,63,94,0.1)' }]}
          onPress={() => handleRevertTransaction(item)}
        >
          <Text style={[styles.miniActionBtnText, { color: '#fb7185' }]}>REVERT SALE</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const handleRevertTransaction = (transaction: any) => {
    Alert.alert(
      "Confirm Revert",
      `Are you sure you want to revert this transaction? Stock will be restored and the customer's balance will be reduced by ₨${transaction.totalAmount}.`,
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Confirm Revert", 
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/customers/transaction/${transaction.id}`);
              Alert.alert("Success", "Transaction reverted and stock restored!");
              fetchCustomerData();
            } catch (err: any) {
              Alert.alert("Error", err.response?.data?.message || "Failed to revert");
            }
          } 
        }
      ]
    );
  };

  const handlePaySpecificTransaction = (transaction: any) => {
    if (transaction.hasMissingPrice) {
      Alert.alert("Missing Price", "Please add the missing item prices before marking this entry as paid.");
      return;
    }
    Alert.alert(
      "Confirm Payment",
      `Mark this transaction of ₨${transaction.totalAmount} as paid? This will decrement the customer's balance.`,
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Confirm", 
          onPress: async () => {
            try {
              await api.post(`/customers/pay-transaction/${transaction.id}`);
              Alert.alert("Success", "Transaction marked as paid!");
              fetchCustomerData();
            } catch (err: any) {
              Alert.alert("Error", err.response?.data?.message || "Failed to process payment");
            }
          } 
        }
      ]
    );
  };

  const renderPayment = ({ item }: { item: any }) => (
    <View style={styles.historyItem} key={item.id}>
      <View style={[styles.historyIcon, { backgroundColor: 'rgba(16,185,129,0.1)' }]}>
        <CheckCircle2 size={18} color="#10b981" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.historyTitle}>{item.note || 'Cash Payment'}</Text>
        <Text style={styles.historyDate}>{new Date(item.createdAt).toLocaleDateString()} • {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
      </View>
      <Text style={[styles.historyAmount, { color: '#10b981' }]}>+₨{(item.amount || 0).toLocaleString()}</Text>
    </View>
  );

  const udharTotal = udharForm.items.reduce((acc, i) => acc + (i.quantity * i.priceAtTime), 0);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <ChevronLeft size={28} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.title}>Customer Profile</Text>
        <View style={styles.headerActions}>
          {(customer?.currentBalance || 0) > 0 && customer?.phone && (
            <TouchableOpacity
              style={[styles.headerBtn, { marginRight: 10 }]}
              onPress={() => {
                const url = buildWhatsAppUrl(
                  customer.phone,
                  `Assalam-o-Alaikum ${customer.name},\nAap ka baqaya Udhar hisab Rs. ${Math.round(
                    customer.currentBalance
                  )} hai. Meharbani kar ke clear kar dein. Shukriya!`
                );
                if (url) Linking.openURL(url).catch(() => {});
              }}
            >
              <MessageCircle size={20} color="#10b981" />
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            style={styles.headerBtn}
            onPress={() => {
              setEditForm({ name: customer?.name || '', phone: customer?.phone || '', address: customer?.address || '' });
              setEditModalVisible(true);
            }}
          >
            <Edit2 size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.headerBtn, { marginLeft: 15 }]}
            onPress={() => setDeleteModalVisible(true)}
          >
            <Trash2 size={20} color={Colors.dark.rose} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Profile Card */}
        <LinearGradient 
          colors={['#1c1c24', '#0c0c14']} 
          style={styles.profileCard}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
        >
          <View style={styles.profileTop}>
            <View style={styles.avatarLarge}>
              <Text style={styles.avatarTextLarge}>{customer?.name?.charAt(0).toUpperCase() || '?'}</Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.customerNameLarge}>{customer?.name || '---'}</Text>
              <View style={styles.infoRow}>
                <Phone size={14} color="rgba(255,255,255,0.4)" />
                <Text style={styles.infoTextLarge}>{customer?.phone || '---'}</Text>
              </View>
              {customer?.address && (
                <View style={styles.infoRow}>
                  <MapPin size={14} color="rgba(255,255,255,0.4)" />
                  <Text style={styles.infoTextLarge}>{customer?.address}</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.balanceSection}>
            <View>
              <Text style={styles.balanceLabelLarge}>Outstanding Udhar</Text>
              <Text style={[styles.balanceValueLarge, (customer?.currentBalance || 0) > 0 && { color: Colors.dark.rose }]}>
                ₨{(customer?.currentBalance || 0).toLocaleString()}
              </Text>
            </View>
          </View>
          
          <View style={styles.actionGridRow}>
            <TouchableOpacity 
              style={[styles.actionBtnExtended, { backgroundColor: 'rgba(244,63,94,0.1)' }]}
              onPress={() => setUdharModalVisible(true)}
            >
              <ArrowUpRight size={18} color={Colors.dark.rose} />
              <Text style={[styles.actionBtnText, { color: Colors.dark.rose }]}>Add Udhar</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[styles.actionBtnExtended, { backgroundColor: 'rgba(16,185,129,0.1)' }]}
              onPress={() => setPayModalVisible(true)}
            >
              <ArrowDownLeft size={18} color="#10b981" />
              <Text style={[styles.actionBtnText, { color: '#10b981' }]}>Mark Paid</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.actionBtnExtended, { backgroundColor: 'rgba(245,158,11,0.15)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)' }]}
              onPress={() => router.push({ pathname: '/udhar-scanner', params: { customerId: customerId || '', customerName: customer?.name || '' } } as any)}
            >
              <ScanLine size={18} color={Colors.dark.amber} />
              <Text style={[styles.actionBtnText, { color: Colors.dark.amber }]}>Scan</Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        {/* Tabs */}
        <View style={styles.tabContainer}>
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'history' && styles.activeTab]}
            onPress={() => setActiveTab('history')}
          >
            <Text style={[styles.tabText, activeTab === 'history' && styles.activeTabText]}>Udhar History</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'payments' && styles.activeTab]}
            onPress={() => setActiveTab('payments')}
          >
            <Text style={[styles.tabText, activeTab === 'payments' && styles.activeTabText]}>Payments</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'photos' && styles.activeTab]}
            onPress={() => setActiveTab('photos')}
          >
            <Text style={[styles.tabText, activeTab === 'photos' && styles.activeTabText]}>Photos ({khataPhotos.length})</Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'history' && (
          <View style={styles.historyFilterRow}>
            <TouchableOpacity
              style={[styles.historyFilterChip, historyFilter === 'all' && styles.historyFilterChipActive]}
              onPress={() => setHistoryFilter('all')}
            >
              <Text style={[styles.historyFilterText, historyFilter === 'all' && { color: '#000' }]}>
                All ({customer?.udharTransactions?.length || 0})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.historyFilterChip, historyFilter === 'missing_price' && styles.historyFilterChipAmber]}
              onPress={() => setHistoryFilter('missing_price')}
            >
              <Text style={[styles.historyFilterText, historyFilter === 'missing_price' && { color: '#000' }]}>
                ⚠ Missing Price ({customer?.udharTransactions?.filter((tx: any) => tx.hasMissingPrice).length || 0})
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.listSection}>
          {activeTab === 'history' ? (
            customer?.udharTransactions?.filter((tx: any) => historyFilter === 'all' || tx.hasMissingPrice)?.length > 0 ? (
              customer.udharTransactions
                .filter((tx: any) => historyFilter === 'all' || tx.hasMissingPrice)
                .map((item: any) => renderTransaction({ item }))
            ) : (
              <View style={styles.emptyContainer}>
                <MessageSquare size={40} color="rgba(255,255,255,0.05)" />
                <Text style={styles.emptyText}>No udhar history found</Text>
              </View>
            )
          ) : activeTab === 'payments' ? (
            customer?.paymentLogs?.length > 0 ? (
              customer.paymentLogs.map((item: any) => renderPayment({ item }))
            ) : (
              <View style={styles.emptyContainer}>
                <CheckCircle2 size={40} color="rgba(255,255,255,0.05)" />
                <Text style={styles.emptyText}>No payment logs found</Text>
              </View>
            )
          ) : (
            <View style={{ gap: 12 }}>
              <View style={styles.directPhotoActions}>
                <TouchableOpacity
                  style={styles.directPhotoBtn}
                  onPress={() => handleAddDirectKhataPhoto('camera')}
                  disabled={uploadingPhoto}
                >
                  <Camera size={16} color={Colors.dark.amber} />
                  <Text style={styles.directPhotoBtnText}>
                    {uploadingPhoto ? 'Saving...' : 'Camera Pic'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.directPhotoBtn, { borderColor: 'rgba(56,189,248,0.4)', backgroundColor: 'rgba(56,189,248,0.12)' }]}
                  onPress={() => handleAddDirectKhataPhoto('gallery')}
                  disabled={uploadingPhoto}
                >
                  <ImageIcon size={16} color="#38bdf8" />
                  <Text style={[styles.directPhotoBtnText, { color: '#7dd3fc' }]}>
                    {uploadingPhoto ? 'Saving...' : 'Gallery Pic'}
                  </Text>
                </TouchableOpacity>
              </View>

              {khataPhotos.length > 0 ? (
                <View style={{ gap: 12 }}>
                  {khataPhotos.map((photo: any) => (
                    <View key={photo.id} style={styles.photoCard}>
                      <TouchableOpacity onPress={() => setZoomPhoto(photo)}>
                        <ExpoImage
                          source={
                            photo.imageData
                              ? { uri: photo.imageData }
                              : {
                                  uri: `${API_URL}/customers/khata-photos/${photo.id}/image`,
                                  headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
                                }
                          }
                          cachePolicy="disk"
                          contentFit="cover"
                          style={styles.photoThumb}
                        />
                      </TouchableOpacity>
                      <View style={styles.photoFooter}>
                        <View>
                          <Text style={styles.photoTitle}>{photo.pageLabel || 'Khata Book Page'}</Text>
                          <Text style={styles.photoMeta}>
                            {new Date(photo.createdAt).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}
                            {' • '}{photo._count?.transactions || 0} entries
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => handleDeleteKhataPhoto(photo.id)} style={{ padding: 6 }}>
                          <Trash2 size={18} color={Colors.dark.rose} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyContainer}>
                  <ImageIcon size={40} color="rgba(255,255,255,0.08)" />
                  <Text style={styles.emptyText}>No scanned Khata photos yet</Text>
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Payment Modal */}
      <Modal
        visible={payModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setPayModalVisible(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Record Payment</Text>
                <Text style={styles.modalSubTitle}>For {customer?.name || '---'}</Text>
              </View>
              <TouchableOpacity onPress={() => setPayModalVisible(false)}>
                <X size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            <View style={styles.outstandingSummary}>
              <Text style={styles.summaryLabel}>Outstanding Balance</Text>
              <Text style={styles.summaryValue}>₨{(customer?.currentBalance || 0).toLocaleString()}</Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Amount Paid (₨) *</Text>
              <TextInput
                style={styles.modalInput}
                value={payAmount}
                onChangeText={setPayAmount}
                placeholder="0.00"
                placeholderTextColor="rgba(255,255,255,0.2)"
                keyboardType="numeric"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Note (Optional)</Text>
              <TextInput
                style={styles.modalInput}
                value={payNote}
                onChangeText={setPayNote}
                placeholder="e.g. Received cash"
                placeholderTextColor="rgba(255,255,255,0.2)"
              />
            </View>

            <TouchableOpacity 
              style={styles.confirmBtn}
              onPress={handlePayment}
              disabled={submitting}
            >
              <LinearGradient colors={['#10b981', '#059669']} style={styles.confirmGradient}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>Confirm Payment</Text>}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add Udhar Modal */}
      <Modal
        visible={udharModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          if (udharModalView === 'picker') {
            setUdharModalView('form');
          } else {
            setUdharModalVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={[styles.modalContent, { maxHeight: '85%' }]}>
            {udharModalView === 'form' ? (
              <>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>Add Udhar Entry</Text>
                    <Text style={styles.modalSubTitle}>New credit purchase</Text>
                  </View>
                  <TouchableOpacity onPress={() => setUdharModalVisible(false)}>
                    <X size={24} color="#fff" />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  <View style={{ marginTop: 20, padding: 15, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.formLabel, { color: Colors.dark.amber }]}>Amount Paid Now (₨)</Text>
                        <TextInput
                          style={[styles.pickerBtn, { marginTop: 5 }]}
                          value={(udharForm.paidAmount ?? 0).toString()}
                          onChangeText={(val) => setUdharForm({...udharForm, paidAmount: parseFloat(val) || 0})}
                          keyboardType="numeric"
                          placeholder="0"
                          placeholderTextColor="rgba(255,255,255,0.2)"
                        />
                      </View>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        <Text style={[styles.formLabel, { textAlign: 'right' }]}>Remaining Udhar</Text>
                        <Text style={{ fontSize: 20, fontWeight: '900', color: '#fff', marginTop: 5 }}>
                          ₨{(udharForm.items.reduce((acc, i) => acc + (i.quantity * i.priceAtTime), 0) - (udharForm.paidAmount || 0)).toFixed(0)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {udharForm.items.map((item, idx) => (
                    <View key={idx} style={styles.udharItemForm}>
                      <View style={styles.formRow}>
                        <View style={{ flex: 2 }}>
                          <Text style={styles.formLabel}>Product</Text>
                          <TouchableOpacity 
                            style={styles.pickerBtn}
                            onPress={() => {
                              setCurrentPickingIndex(idx);
                              setUdharModalView('picker');
                            }}
                          >
                            <Text style={[styles.pickerText, !item.name && { color: 'rgba(255,255,255,0.2)' }]}>
                              {item.name || 'Select Product'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                            <Text style={styles.formLabel}>{item.mode === 'price' ? 'Price (₨)' : 'Qty'}</Text>
                            <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 6, padding: 2 }}>
                              <TouchableOpacity 
                                onPress={() => {
                                  const newItems = [...udharForm.items];
                                  newItems[idx].mode = 'qty';
                                  setUdharForm({...udharForm, items: newItems});
                                }}
                                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: item.mode === 'qty' ? Colors.dark.amber : 'transparent' }}
                              >
                                <Text style={{ fontSize: 8, fontWeight: '800', color: item.mode === 'qty' ? '#000' : 'rgba(255,255,255,0.4)' }}>QTY</Text>
                              </TouchableOpacity>
                              <TouchableOpacity 
                                onPress={() => {
                                  const newItems = [...udharForm.items];
                                  newItems[idx].mode = 'price';
                                  setUdharForm({...udharForm, items: newItems});
                                }}
                                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: item.mode === 'price' ? Colors.dark.amber : 'transparent' }}
                              >
                                <Text style={{ fontSize: 8, fontWeight: '800', color: item.mode === 'price' ? '#000' : 'rgba(255,255,255,0.4)' }}>RS</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                          <TextInput
                            style={styles.pickerBtn}
                            value={item.rawQty ?? String(item.quantity)}
                            onChangeText={(val) => {
                              const newItems = [...udharForm.items];
                              newItems[idx].rawQty = val;

                              if (item.mode === 'price') {
                                const numVal = parseFloat(val);
                                if (!Number.isNaN(numVal) && numVal >= 0) {
                                  newItems[idx].quantity = item.priceAtTime > 0 ? numVal / item.priceAtTime : 0;
                                }
                              } else {
                                const parsed = parseSmartQuantity(val, item.priceAtTime);
                                if (parsed !== null) newItems[idx].quantity = parsed;
                              }
                              setUdharForm({ ...udharForm, items: newItems });
                            }}
                            placeholder={item.mode === 'price' ? 'Rs' : 'half kg, pao, 1.5'}
                            placeholderTextColor="rgba(255,255,255,0.25)"
                            keyboardType={item.mode === 'price' ? 'decimal-pad' : 'default'}
                          />
                          {item.mode === 'qty' && (
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                              {[
                                { label: 'pao', q: 0.25 },
                                { label: 'aadha', q: 0.5 },
                                { label: '1kg', q: 1 },
                              ].map((chip) => (
                                <TouchableOpacity
                                  key={chip.label}
                                  onPress={() => {
                                    const newItems = [...udharForm.items];
                                    newItems[idx].quantity = chip.q;
                                    newItems[idx].rawQty = String(chip.q);
                                    setUdharForm({ ...udharForm, items: newItems });
                                  }}
                                  style={{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 }}
                                >
                                  <Text style={{ fontSize: 9, color: '#fbbf24', fontWeight: '800' }}>{chip.label}</Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                          )}
                          {item.mode === 'price' && (
                            <Text style={{ fontSize: 9, color: Colors.dark.amber, fontWeight: '700', marginTop: 4 }}>
                              = {item.quantity.toFixed(3)} {getUnitDisplay(item.unit, item.name)}
                            </Text>
                          )}
                        </View>
                      </View>
                      {udharForm.items.length > 1 && (
                        <TouchableOpacity 
                          onPress={() => {
                            const newItems = udharForm.items.filter((_, i) => i !== idx);
                            setUdharForm({ ...udharForm, items: newItems });
                          }}
                          style={styles.removeItem}
                        >
                          <Text style={styles.removeItemText}>Remove Item</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}

                  <TouchableOpacity 
                    style={styles.addItemBtn}
                    onPress={() => setUdharForm({ ...udharForm, items: [...udharForm.items, { productId: '', quantity: 1, rawQty: '1', priceAtTime: 0, unit: 'pcs', name: '', mode: 'qty' }] })}
                  >
                    <Plus size={16} color={Colors.dark.amber} />
                    <Text style={styles.addItemText}>Add Another Item</Text>
                  </TouchableOpacity>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Note (Optional)</Text>
                    <TextInput
                      style={styles.modalInput}
                      value={udharForm.description}
                      onChangeText={(val) => setUdharForm({ ...udharForm, description: val })}
                      placeholder="e.g. Monthly groceries"
                      placeholderTextColor="rgba(255,255,255,0.2)"
                    />
                  </View>
                </ScrollView>

                <View style={styles.udharFooter}>
                  <View>
                    <Text style={styles.footerLabel}>Grand Total</Text>
                    <Text style={styles.footerValue}>₨{udharTotal.toLocaleString()}</Text>
                  </View>
                  <TouchableOpacity 
                    style={styles.confirmUdharBtn}
                    onPress={handleAddUdhar}
                    disabled={submitting}
                  >
                    <LinearGradient colors={['#f43f5e', '#e11d48']} style={styles.confirmGradient}>
                      {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>Confirm Entry</Text>}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Select Product</Text>
                  <TouchableOpacity onPress={() => setUdharModalView('form')}>
                    <X size={24} color="rgba(255,255,255,0.5)" />
                  </TouchableOpacity>
                </View>

                <View style={styles.pickerSearchBar}>
                  <Search size={16} color="rgba(255,255,255,0.3)" style={{ marginRight: 8 }} />
                  <TextInput
                    style={styles.pickerSearchInput}
                    placeholder="Search products..."
                    placeholderTextColor="rgba(255,255,255,0.3)"
                    value={productSearch}
                    onChangeText={setProductSearch}
                    autoFocus
                    blurOnSubmit={false}
                  />
                </View>

                <FlatList
                  data={rankSearchMatches(products, productSearch, (p) => [p.name, p.sku])}
                  keyExtractor={(item) => item.id}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ paddingBottom: 30 }}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={styles.productPickerItem}
                      onPress={() => {
                        if (currentPickingIndex !== null) {
                          updateUdharItem(currentPickingIndex, 'productId', item.id);
                        }
                        setUdharModalView('form');
                        setProductSearch('');
                      }}
                    >
                      <View style={styles.productPickerIcon}>
                        <Package size={20} color={Colors.dark.amber} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.productPickerName}>{item.name}</Text>
                        <Text style={styles.productPickerPrice}>₨{item.salePrice} / {getUnitDisplay(item.unit, item.name)}</Text>
                      </View>
                      <Text style={[styles.productPickerStock, item.stock <= (item.minStockLevel || 5) && { color: Colors.dark.rose }]}>
                        {item.stock.toFixed(0)} {getUnitDisplay(item.unit, item.name)}
                      </Text>
                    </TouchableOpacity>
                  )}
                  ListEmptyComponent={
                    <View style={{ alignItems: 'center', paddingTop: 40 }}>
                      <Text style={{ color: 'rgba(255,255,255,0.2)', fontWeight: '700' }}>No products found</Text>
                    </View>
                  }
                />
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        visible={deleteModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setDeleteModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: Colors.dark.rose }]}>Delete Customer?</Text>
                <Text style={styles.modalSubTitle}>This action is irreversible</Text>
              </View>
              <TouchableOpacity onPress={() => { setDeleteModalVisible(false); setDeleteConfirmName(''); }}>
                <X size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            <View style={styles.deleteGuardBox}>
              <Text style={styles.deleteGuardText}>
                To confirm deletion, please type the customer name:
              </Text>
              <Text style={styles.deleteTargetName}>{customer?.name || '---'}</Text>
            </View>

            <View style={styles.inputGroup}>
              <TextInput
                style={styles.modalInput}
                value={deleteConfirmName}
                onChangeText={setDeleteConfirmName}
                placeholder="Enter customer name..."
                placeholderTextColor="rgba(255,255,255,0.2)"
                autoCapitalize="none"
              />
            </View>

            <TouchableOpacity 
              style={[styles.confirmBtn, { marginTop: 20 }]}
              onPress={handleDeleteCustomer}
              disabled={submitting || deleteConfirmName !== customer?.name}
            >
              <LinearGradient colors={['#f43f5e', '#e11d48']} style={styles.confirmGradient}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>Permanently Delete</Text>}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal
        visible={editModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setEditModalVisible(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Edit Profile</Text>
                <Text style={styles.modalSubTitle}>Update customer details</Text>
              </View>
              <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                <X size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Customer Name *</Text>
                <TextInput
                  style={styles.modalInput}
                  value={editForm.name}
                  onChangeText={(val) => setEditForm({ ...editForm, name: val })}
                  placeholder="Full Name"
                  placeholderTextColor="rgba(255,255,255,0.2)"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Phone (WhatsApp) *</Text>
                <TextInput
                  style={styles.modalInput}
                  value={editForm.phone}
                  onChangeText={(val) => setEditForm({ ...editForm, phone: val })}
                  placeholder="+92..."
                  placeholderTextColor="rgba(255,255,255,0.2)"
                  keyboardType="phone-pad"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Address (Optional)</Text>
                <TextInput
                  style={[styles.modalInput, { height: 80, textAlignVertical: 'top', paddingTop: 12 }]}
                  value={editForm.address}
                  onChangeText={(val) => setEditForm({ ...editForm, address: val })}
                  placeholder="Street address, city..."
                  placeholderTextColor="rgba(255,255,255,0.2)"
                  multiline
                />
              </View>

              <TouchableOpacity 
                style={styles.confirmBtn}
                onPress={handleUpdateCustomer}
                disabled={submitting}
              >
                <LinearGradient colors={['#3b82f6', '#2563eb']} style={styles.confirmGradient}>
                  {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>Update Profile</Text>}
                </LinearGradient>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Fill Missing Price Modal */}
      <Modal
        visible={priceEditItem !== null}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setPriceEditItem(null)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Add Missing Price</Text>
                <Text style={styles.modalSubTitle}>
                  {priceEditItem?.product?.name || priceEditItem?.itemName || 'Manual Item'} ({priceEditItem?.quantity} {priceEditItem?.product?.unit || priceEditItem?.unit || 'pcs'})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setPriceEditItem(null)}>
                <X size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            {priceEditItem?.product?.salePrice > 0 && (
              <TouchableOpacity
                style={styles.catalogHintBox}
                onPress={() => handleSaveMissingPrice(Number((priceEditItem.quantity * priceEditItem.product.salePrice).toFixed(0)))}
              >
                <Package size={16} color="#fbbf24" />
                <Text style={{ color: '#fbbf24', fontWeight: '800', fontSize: 13 }}>
                  Use Catalog Rate: ₨{Number((priceEditItem.quantity * priceEditItem.product.salePrice).toFixed(0))}
                </Text>
              </TouchableOpacity>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Total Price (₨) *</Text>
              <TextInput
                style={[styles.modalInput, { borderColor: '#fbbf24' }]}
                value={priceInput}
                onChangeText={setPriceInput}
                placeholder="Enter amount in Rs."
                placeholderTextColor="rgba(255,255,255,0.25)"
                keyboardType="numeric"
                autoFocus
              />
            </View>

            <TouchableOpacity
              style={styles.confirmBtn}
              onPress={() => handleSaveMissingPrice()}
              disabled={savingPrice}
            >
              <LinearGradient colors={['#f59e0b', '#d97706']} style={styles.confirmGradient}>
                {savingPrice ? <ActivityIndicator color="#000" /> : <Text style={[styles.confirmText, { color: '#000' }]}>Save Price & Update Khata</Text>}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Full-Screen Khata Photo Zoom Modal */}
      <Modal
        visible={zoomPhoto !== null}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setZoomPhoto(null)}
      >
        <View style={styles.zoomOverlay}>
          <View style={styles.zoomHeader}>
            <View>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '900' }}>{zoomPhoto?.pageLabel || 'Khata Photo'}</Text>
              {!!zoomPhoto?.createdAt && (
                <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>
                  {new Date(zoomPhoto.createdAt).toLocaleString('en-PK')}
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={() => setZoomPhoto(null)} style={styles.zoomCloseBtn}>
              <X size={24} color="#fff" />
            </TouchableOpacity>
          </View>
          {(!!zoomPhoto?.imageData || !!zoomPhoto?.id) && (
            <ExpoImage
              source={
                zoomPhoto?.imageData
                  ? { uri: zoomPhoto.imageData }
                  : {
                      uri: `${API_URL}/customers/khata-photos/${zoomPhoto.id}/image`,
                      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
                    }
              }
              cachePolicy="disk"
              contentFit="contain"
              style={styles.zoomImage}
            />
          )}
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
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0c0c14',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    backgroundColor: '#151718',
  },
  backButton: {
    marginRight: 15,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#fff',
  },
  content: {
    flex: 1,
  },
  profileCard: {
    margin: 20,
    padding: 25,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 25,
  },
  avatarLarge: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(99,102,241,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.2)',
  },
  avatarTextLarge: {
    fontSize: 28,
    fontWeight: '900',
    color: '#6366f1',
  },
  profileInfo: {
    marginLeft: 20,
    flex: 1,
  },
  customerNameLarge: {
    fontSize: 22,
    fontWeight: '900',
    color: '#fff',
    marginBottom: 6,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  infoTextLarge: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
    fontWeight: '600',
  },
  balanceSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  balanceLabelLarge: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  balanceValueLarge: {
    fontSize: 28,
    fontWeight: '900',
    color: '#10b981',
  },
  actionGridRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 25,
  },
  actionBtnExtended: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#fff',
  },
  udharItemForm: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  formRow: {
    flexDirection: 'row',
  },
  formLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  pickerBtn: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    color: '#fff',
  },
  pickerText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  removeItem: {
    marginTop: 10,
    alignSelf: 'flex-end',
  },
  removeItemText: {
    fontSize: 11,
    color: Colors.dark.rose,
    fontWeight: '700',
  },
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(245,158,11,0.3)',
    borderRadius: 16,
    marginBottom: 20,
  },
  addItemText: {
    fontSize: 13,
    color: Colors.dark.amber,
    fontWeight: '800',
  },
  udharFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  footerLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  footerValue: {
    fontSize: 24,
    fontWeight: '900',
    color: Colors.dark.rose,
  },
  confirmUdharBtn: {
    width: 160,
    borderRadius: 14,
    overflow: 'hidden',
  },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 20,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 14,
    padding: 4,
  },
  tab: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  activeTab: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  tabText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '700',
  },
  activeTabText: {
    color: '#fff',
  },
  listSection: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  historyCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  historyTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  historyTypeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  itemsList: {
    marginTop: 4,
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.04)',
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    fontSize: 13,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.8)',
    flex: 1,
  },
  itemDetails: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '600',
  },
  payTxBtn: {
    marginTop: 15,
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  payTxBtnText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  historyIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(244,63,94,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 15,
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 4,
  },
  historyDate: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
    fontWeight: '600',
  },
  historyAmount: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 60,
  },
  emptyText: {
    color: 'rgba(255,255,255,0.2)',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 15,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#151718',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 25,
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 25,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#fff',
  },
  modalSubTitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '600',
    marginTop: 2,
  },
  outstandingSummary: {
    backgroundColor: 'rgba(244,63,94,0.05)',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.1)',
    marginBottom: 25,
  },
  summaryLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.4)',
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  summaryValue: {
    fontSize: 24,
    fontWeight: '900',
    color: Colors.dark.rose,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
    fontWeight: '600',
    marginBottom: 8,
    marginLeft: 4,
  },
  modalInput: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    height: 54,
    paddingHorizontal: 16,
    color: '#fff',
    fontSize: 16,
  },
  confirmBtn: {
    borderRadius: 18,
    overflow: 'hidden',
    marginTop: 10,
  },
  confirmGradient: {
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  pickerSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    paddingHorizontal: 15,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  pickerSearchInput: {
    flex: 1,
    height: 46,
    color: '#fff',
    fontSize: 14,
  },
  productPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  productPickerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(245,158,11,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  productPickerName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 2,
  },
  miniActionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniActionBtnText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  productPickerPrice: {
    fontSize: 12,
    color: Colors.dark.amber,
    fontWeight: '600',
  },
  productPickerStock: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'absolute',
    right: 20,
    top: Platform.OS === 'ios' ? 52 : 42,
  },
  headerBtn: {
    padding: 10,
  },
  deleteGuardBox: {
    backgroundColor: 'rgba(244,63,94,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.2)',
    padding: 15,
    borderRadius: 15,
    marginBottom: 20,
  },
  deleteGuardText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
  },
  deleteTargetName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(99,102,241,0.15)',
  },
  datePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#a5b4fc',
  },
  takenByBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  takenByText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#38bdf8',
  },
  itemRowMissing: {
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderWidth: 1,
    borderColor: '#fbbf24',
    borderRadius: 10,
    padding: 8,
  },
  addPricePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fbbf24',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addPricePillText: {
    color: '#000',
    fontSize: 10,
    fontWeight: '900',
  },
  historyFilterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  historyFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  historyFilterChipActive: {
    backgroundColor: '#fff',
  },
  historyFilterChipAmber: {
    backgroundColor: '#fbbf24',
  },
  historyFilterText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontWeight: '800',
  },
  catalogHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  photoCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  photoThumb: {
    width: '100%',
    height: 190,
    backgroundColor: '#000',
  },
  photoFooter: {
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  photoTitle: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
  },
  photoMeta: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 11,
    marginTop: 2,
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    paddingTop: Platform.OS === 'ios' ? 54 : 30,
  },
  zoomHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  zoomCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomImage: {
    flex: 1,
    width: '100%',
  },
  directPhotoActions: {
    flexDirection: 'row',
    gap: 10,
  },
  directPhotoBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  directPhotoBtnText: {
    color: Colors.dark.amber,
    fontSize: 12,
    fontWeight: '800',
  },
});
