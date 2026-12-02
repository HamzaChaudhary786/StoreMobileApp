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
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  Search,
  UserPlus,
  ChevronRight,
  Phone,
  MapPin,
  X,
  ScanLine,
  AlertTriangle,
  MessageCircle,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import { Colors } from '../../constants/theme';
import { MOBILE_QUERY_KEYS } from '../../lib/queryClient';
import { rankSearchMatches } from '../../lib/searchRank';
import { formatPkr, buildWhatsAppUrl } from '../../lib/formatters';

export default function CustomersScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [customerFilter, setCustomerFilter] = useState<'all' | 'debtors' | 'missing_price'>('all');
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', address: '' });

  const customersQuery = useQuery<any[]>({
    queryKey: MOBILE_QUERY_KEYS.customers,
    queryFn: async () => {
      const response = await api.get('/customers');
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 60 * 1000,
  });

  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data]);

  const handleCreateCustomer = async () => {
    if (!newCustomer.name.trim() || !newCustomer.phone.trim()) {
      Alert.alert('Missing Details', 'Name and phone number are required.');
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      await api.post('/customers', newCustomer);
      setModalVisible(false);
      setNewCustomer({ name: '', phone: '', address: '' });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.customers });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });
      Alert.alert('Success', 'Customer added successfully');
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.message || 'Failed to add customer');
    } finally {
      setSubmitting(false);
    }
  };

  const sendWhatsAppReminder = async (customer: any) => {
    const msg = [
      `Assalam-o-Alaikum ${customer.name},`,
      `Aap ka baqaya Udhar hisab ${formatPkr(customer.currentBalance || 0)} hai.`,
      `Meharbani farma kar apna hisab clear kar dein. Shukriya!`,
    ].join('\n');
    const url = buildWhatsAppUrl(customer.phone || '', msg);
    if (!url) {
      Alert.alert('Invalid Phone', 'Customer phone number cannot be opened in WhatsApp.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Error', 'Unable to open WhatsApp on this device.');
    }
  };

  const totalOutstanding = customers.reduce((sum, c) => sum + (c.currentBalance || 0), 0);
  const debtorsCount = customers.filter((c) => (c.currentBalance || 0) > 0).length;
  const missingPriceCustomersCount = customers.filter((c) => (c.missingPriceCount || 0) > 0).length;

  const filteredCustomers = useMemo(() => {
    const scoped = customers.filter((c) => {
      if (customerFilter === 'debtors' && (c.currentBalance || 0) <= 0) return false;
      if (customerFilter === 'missing_price' && (c.missingPriceCount || 0) <= 0) return false;
      return true;
    });
    return rankSearchMatches(scoped, search, (c) => [c.name, c.phone]);
  }, [customers, customerFilter, search]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.summaryRow}>
          <View>
            <Text style={styles.summaryLabel}>Total Udhar</Text>
            <Text style={styles.summaryValue}>{formatPkr(totalOutstanding)}</Text>
          </View>
          <View style={styles.headerActionGroup}>
            <TouchableOpacity
              style={styles.scannerBtn}
              onPress={() => router.push('/udhar-scanner' as any)}
            >
              <ScanLine size={16} color="#0a0a0f" />
              <Text style={styles.scannerBtnText}>Scan</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
              <UserPlus size={19} color="#0a0a0f" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.searchContainer}>
          <Search size={18} color="rgba(255,255,255,0.4)" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search customers by name or phone..."
            placeholderTextColor="rgba(255,255,255,0.35)"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <X size={16} color="rgba(255,255,255,0.5)" />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterRow}>
          {[
            { id: 'all' as const, label: `All (${customers.length})` },
            { id: 'debtors' as const, label: `Debtors (${debtorsCount})` },
            { id: 'missing_price' as const, label: `Missing (${missingPriceCustomersCount})` },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.id}
              style={[
                styles.filterTab,
                customerFilter === tab.id &&
                  (tab.id === 'missing_price' ? styles.filterTabAmber : styles.filterTabActive),
              ]}
              onPress={() => setCustomerFilter(tab.id)}
            >
              <Text
                style={[
                  styles.filterTabText,
                  customerFilter === tab.id && styles.filterTabTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        data={filteredCustomers}
        keyExtractor={(item) => item.id}
        initialNumToRender={12}
        maxToRenderPerBatch={15}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={customersQuery.isRefetching}
            onRefresh={() => customersQuery.refetch()}
            tintColor="#fbbf24"
          />
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.customerCard}
            onPress={() => router.push({ pathname: '/customer/[id]', params: { id: item.id } })}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(item.name || '?').charAt(0).toUpperCase()}</Text>
            </View>

            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{item.name}</Text>
                {(item.missingPriceCount || 0) > 0 && (
                  <View style={styles.missingBadge}>
                    <AlertTriangle size={10} color="#fbbf24" />
                    <Text style={styles.missingBadgeText}>{item.missingPriceCount}</Text>
                  </View>
                )}
              </View>
              <View style={styles.metaRow}>
                <Phone size={12} color="rgba(255,255,255,0.45)" />
                <Text style={styles.metaText}>{item.phone}</Text>
              </View>
              {!!item.address && (
                <View style={styles.metaRow}>
                  <MapPin size={12} color="rgba(255,255,255,0.45)" />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {item.address}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.rightCol}>
              <Text style={[styles.balance, (item.currentBalance || 0) > 0 && { color: Colors.dark.rose }]}>
                {formatPkr(item.currentBalance || 0)}
              </Text>
              {(item.currentBalance || 0) > 0 && (
                <TouchableOpacity
                  style={styles.waBtn}
                  onPress={(e) => {
                    e.stopPropagation();
                    sendWhatsAppReminder(item);
                  }}
                >
                  <MessageCircle size={13} color="#10b981" />
                  <Text style={styles.waText}>Remind</Text>
                </TouchableOpacity>
              )}
            </View>
            <ChevronRight size={18} color="rgba(255,255,255,0.25)" style={{ marginLeft: 4 }} />
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>No customers found.</Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
      />

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>New Customer</Text>
                <TouchableOpacity onPress={() => setModalVisible(false)}>
                  <X size={22} color="rgba(255,255,255,0.6)" />
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>Full Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Tariq Mahmood"
                placeholderTextColor="rgba(255,255,255,0.3)"
                value={newCustomer.name}
                onChangeText={(name) => setNewCustomer({ ...newCustomer, name })}
              />

              <Text style={styles.inputLabel}>WhatsApp / Phone *</Text>
              <TextInput
                style={styles.input}
                placeholder="0300 1234567"
                placeholderTextColor="rgba(255,255,255,0.3)"
                keyboardType="phone-pad"
                value={newCustomer.phone}
                onChangeText={(phone) => setNewCustomer({ ...newCustomer, phone })}
              />

              <Text style={styles.inputLabel}>Address (Optional)</Text>
              <TextInput
                style={[styles.input, { height: 74, textAlignVertical: 'top', paddingTop: 12 }]}
                placeholder="Mohalla / Street address..."
                placeholderTextColor="rgba(255,255,255,0.3)"
                multiline
                value={newCustomer.address}
                onChangeText={(address) => setNewCustomer({ ...newCustomer, address })}
              />

              <TouchableOpacity
                style={[styles.saveBtn, submitting && { opacity: 0.6 }]}
                onPress={handleCreateCustomer}
                disabled={submitting}
              >
                <Text style={styles.saveBtnText}>{submitting ? 'Saving...' : 'Create Customer'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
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
    paddingBottom: 12,
    gap: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
    fontWeight: '700',
  },
  summaryValue: {
    color: '#fb7185',
    fontSize: 24,
    fontWeight: '900',
    marginTop: 2,
  },
  headerActionGroup: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  scannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f59e0b',
    paddingHorizontal: 14,
    height: 42,
    borderRadius: 13,
  },
  scannerBtnText: {
    color: '#0a0a0f',
    fontWeight: '900',
    fontSize: 13,
  },
  addBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#fbbf24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    paddingHorizontal: 14,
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
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
  },
  filterTabActive: {
    backgroundColor: '#f59e0b',
  },
  filterTabAmber: {
    backgroundColor: '#fbbf24',
  },
  filterTabText: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 11,
    fontWeight: '800',
  },
  filterTabTextActive: {
    color: '#0a0a0f',
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 30,
  },
  customerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(99,102,241,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: '#a5b4fc',
    fontSize: 18,
    fontWeight: '900',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '800',
  },
  missingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(245,158,11,0.18)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  missingBadgeText: {
    color: '#fbbf24',
    fontSize: 10,
    fontWeight: '900',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  metaText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
    marginLeft: 8,
  },
  balance: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '900',
  },
  waBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  waText: {
    color: '#34d399',
    fontSize: 10,
    fontWeight: '800',
  },
  emptyBox: {
    paddingVertical: 60,
    alignItems: 'center',
  },
  emptyText: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
  },
  modalScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#131420',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '900',
  },
  inputLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    color: '#fff',
    fontSize: 15,
  },
  saveBtn: {
    backgroundColor: '#f59e0b',
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveBtnText: {
    color: '#0a0a0f',
    fontSize: 15,
    fontWeight: '900',
  },
});
