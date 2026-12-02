import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  FlatList,
  Image,
  Switch,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as SecureStore from 'expo-secure-store';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ChevronLeft,
  Camera,
  Image as ImageIcon,
  X,
  Zap,
  ZapOff,
  Trash2,
  Plus,
  AlertTriangle,
  CheckCircle2,
  UserCheck,
  UserPlus,
  Sparkles,
  KeyRound,
  Package,
  Search,
} from 'lucide-react-native';
import { api } from '../lib/api';
import { Colors } from '../constants/theme';
import { rankSearchMatches } from '../lib/searchRank';
import { enqueueOfflineAction, isNetworkOfflineError } from '../lib/offlineOutbox';

type LangMode = 'en' | 'roman' | 'urdu';

const LABELS: Record<LangMode, Record<string, string>> = {
  en: {
    title: 'Udhar Book Scanner',
    sub: 'Urdu · Roman English · English',
    cameraBtn: 'Take Photo',
    galleryBtn: 'Upload Gallery',
    targetCust: 'Customer Mode',
    autoDetect: 'Auto-Detect All Customers',
    defaultDate: 'Fallback Date (YYYY-MM-DD)',
    deductStock: 'Deduct Inventory Stock',
    deductHint: 'Keep OFF for old book entries; ON only for live sales',
    scanBtn: 'Scan & Extract Entries',
    scanning: 'Reading Handwriting...',
    saveBtn: 'Add Selected to Khata',
    dateLabel: 'Date',
    custLabel: 'Customer Khata',
    takenByLabel: 'Taken By (Kis ne liya)',
    takenByPh: 'e.g. Beta Ali, Driver, Khud...',
    priceMissing: 'PRICE MISSING',
    enterPricePh: 'Blank (Tap to fill or save highlighted)',
    useCatalog: 'Use Catalog',
    newCust: 'New Customer',
    modeExisting: 'Existing',
    modeNew: '1 New Cust',
    modeAuto: 'Auto-Detect',
    newCustPh: 'Enter name ONCE (applies to all pages)...',
    newPhonePh: 'Phone (optional)',
    applyAllLabel: 'All Entries = 1 Customer',
    applyAllBtn: 'Apply to All',
  },
  roman: {
    title: 'Udhar Book Scanner',
    sub: 'Urdu · Roman English · English',
    cameraBtn: 'Photo Khinchein',
    galleryBtn: 'Gallery se Chunein',
    targetCust: 'Customer Mode',
    autoDetect: 'Sab Customers Khud Pehchano',
    defaultDate: 'Default Tareekh (YYYY-MM-DD)',
    deductStock: 'Stock Minus Karein?',
    deductHint: 'Purani copy ke liye OFF rakhein; sirf nayi sale par ON karein',
    scanBtn: 'Scan Karein & Data Nikalein',
    scanning: 'Likhai parhi ja rahi hai...',
    saveBtn: 'Sab Khata Mein Save Karein',
    dateLabel: 'Tareekh (Date)',
    custLabel: 'Client ka Khata',
    takenByLabel: 'Kiss ne liya',
    takenByPh: 'Maslan: Beta Ali, Driver, Khud...',
    priceMissing: 'QEEMAT NAHI LIKHI',
    enterPricePh: 'Khali — baad mein bhi daal sakte hain',
    useCatalog: 'Catalog Rate',
    newCust: 'Naya Customer',
    modeExisting: 'Purana',
    modeNew: '1 Naya Cust',
    modeAuto: 'Khud Pehchano',
    newCustPh: 'Naam EK BAAR likhein (sab pages par lagega)...',
    newPhonePh: 'Phone (optional)',
    applyAllLabel: 'Sab Entries = 1 Customer',
    applyAllBtn: 'Sab Par Lagayen',
  },
  urdu: {
    title: 'ادھار بک سکینر',
    sub: 'اردو · رومن انگلش · انگلش',
    cameraBtn: 'تصویر کھینچیں',
    galleryBtn: 'گیلری سے منتخب کریں',
    targetCust: 'گاہک کا انتخاب',
    autoDetect: 'تمام گاہک خود پہچانیں',
    defaultDate: 'بنیادی تاریخ (YYYY-MM-DD)',
    deductStock: 'سٹاک کم کریں؟',
    deductHint: 'پرانی کاپی کے لیے بند رکھیں؛ صرف نئی سیل کے لیے آن کریں',
    scanBtn: 'سکین کریں اور ڈیٹا نکالیں',
    scanning: 'تحریر پڑھی جا رہی ہے...',
    saveBtn: 'سب کھاتہ میں محفوظ کریں',
    dateLabel: 'تاریخ',
    custLabel: 'کلائنٹ کھاتہ',
    takenByLabel: 'کس نے لیا',
    takenByPh: 'مثلاً: بیٹا علی، ڈرائیور، خود...',
    priceMissing: 'قیمت درج نہیں',
    enterPricePh: 'خالی — بعد میں بھی لکھ سکتے ہیں',
    useCatalog: 'کیٹلاگ ریٹ',
    newCust: 'نیا گاہک',
    modeExisting: 'موجودہ',
    modeNew: '1 نیا گاہک',
    modeAuto: 'خود پہچانیں',
    newCustPh: 'نام ایک بار لکھیں (تمام صفحات پر لاگو ہوگا)...',
    newPhonePh: 'فون (اختیاری)',
    applyAllLabel: 'تمام اندراجات = 1 گاہک',
    applyAllBtn: 'سب پر لگائیں',
  },
};

interface MobileCapturedImage {
  id: string;
  uri: string;
  base64: string;
  mimeType: string;
}

export default function UdharScannerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ customerId?: string; customerName?: string }>();
  const initialCustomerId = Array.isArray(params.customerId) ? params.customerId[0] : params.customerId || '';

  const [lang, setLang] = useState<LangMode>('roman');
  const t = LABELS[lang];

  const [customers, setCustomers] = useState<any[]>([]);
  const [serverConfigured, setServerConfigured] = useState(true);
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [keySource, setKeySource] = useState<'env' | 'database' | null>(null);
  const [showApiKeyBox, setShowApiKeyBox] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [customApiKey, setCustomApiKey] = useState('');

  const [images, setImages] = useState<MobileCapturedImage[]>([]);
  const [aiSnapshot, setAiSnapshot] = useState<any>(null);
  const [customerLockMode, setCustomerLockMode] = useState<'auto' | 'existing' | 'new'>(() =>
    initialCustomerId ? 'existing' : 'auto'
  );
  const [targetCustomerId, setTargetCustomerId] = useState<string>(initialCustomerId);
  const [customCustomerName, setCustomCustomerName] = useState('');
  const [customCustomerPhone, setCustomCustomerPhone] = useState('');
  const [bulkTargetId, setBulkTargetId] = useState<string>(initialCustomerId || '__NEW__');
  const [bulkNewName, setBulkNewName] = useState('');
  const [bulkNewPhone, setBulkNewPhone] = useState('');
  const [defaultDate, setDefaultDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [languageHint, setLanguageHint] = useState<'auto' | 'urdu' | 'roman' | 'english'>('auto');
  const [deductStock, setDeductStock] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [savingPhotosOnly, setSavingPhotosOnly] = useState(false);
  const [pendingPhotoSavePick, setPendingPhotoSavePick] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [entries, setEntries] = useState<any[]>([]);
  const [summaryLines, setSummaryLines] = useState<any[]>([]);
  const [imageAnalyses, setImageAnalyses] = useState<any[]>([]);
  const [hasScanned, setHasScanned] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'missing' | 'new_cust'>('all');
  const [fallbackNotice, setFallbackNotice] = useState<{
    type: 'saved' | 'duplicate' | 'needs_customer';
    message: string;
    scanError?: string;
  } | null>(null);

  // Camera Modal
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraModalVisible, setCameraModalVisible] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [takingPhoto, setTakingPhoto] = useState(false);
  const cameraRef = useRef<CameraView | null>(null);

  // Customer Picker Modal (either for targetCustomer, bulk apply_all, or specific entry)
  const [custPickerTarget, setCustPickerTarget] = useState<'global' | 'apply_all' | string | null>(null);
  const [custSearch, setCustSearch] = useState('');

  const applyServerStatus = async (statusData: any) => {
    const configured = Boolean(statusData?.configured);
    setServerConfigured(configured);
    setMaskedKey(statusData?.maskedKey || null);
    setKeySource(statusData?.source || null);
    if (configured) {
      setShowApiKeyBox(false);
      setCustomApiKey('');
      await SecureStore.deleteItemAsync('geminiApiKey').catch(() => {});
    } else {
      setShowApiKeyBox(true);
      const storedKey = await SecureStore.getItemAsync('geminiApiKey').catch(() => null);
      if (storedKey) setCustomApiKey(storedKey);
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        const [statusRes, cRes] = await Promise.all([
          api.get('/customers/scanner/status').catch(() => ({ data: { configured: true } })),
          api.get('/customers'),
        ]);
        await applyServerStatus(statusRes.data);
        setCustomers(cRes.data || []);
      } catch (err) {
        console.error('Failed to init scanner data', err);
      }
    };
    load();
  }, []);

  const handleSaveApiKey = async () => {
    const key = customApiKey.trim();
    if (!key) {
      Alert.alert('API Key Needed', 'Please paste your Gemini API key first.');
      return;
    }
    setSavingKey(true);
    try {
      const res = await api.post('/customers/scanner/config', { apiKey: key });
      await applyServerStatus(res.data);
      Alert.alert('Saved Permanently', 'Gemini API Key saved on server! Ab Mobile aur Website dono pe bar bar nahi daalni paregi.');
    } catch (err: any) {
      Alert.alert('Save Failed', err?.response?.data?.message || 'Could not save Gemini API key');
    } finally {
      setSavingKey(false);
    }
  };

  const handleRemoveSavedKey = async () => {
    setSavingKey(true);
    try {
      const res = await api.delete('/customers/scanner/config');
      await applyServerStatus(res.data);
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not remove saved key');
    } finally {
      setSavingKey(false);
    }
  };

  const openCameraModal = async () => {
    if (images.length >= 5) {
      Alert.alert('Limit Reached', 'Maximum 5 pages can be scanned at once.');
      return;
    }
    if (!permission?.granted) {
      const { granted } = await requestPermission();
      if (!granted) {
        Alert.alert('Permission Required', 'Camera permission is needed to scan Udhar book pages.');
        return;
      }
    }
    setCameraModalVisible(true);
  };

  const captureFromCamera = async () => {
    if (!cameraRef.current || takingPhoto) return;
    if (images.length >= 5) {
      Alert.alert('Limit Reached', 'Maximum 5 pages allowed.');
      return;
    }
    setTakingPhoto(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.65,
        base64: true,
      });
      if (photo?.uri) {
        const resized = await ImageManipulator.manipulateAsync(
          photo.uri,
          [{ resize: { width: 1280 } }],
          { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG, base64: true }
        );
        const b64 = resized.base64 || photo.base64;
        if (b64) {
          setImages((prev) => [
            ...prev,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              uri: resized.uri || photo.uri,
              base64: b64,
              mimeType: 'image/jpeg',
            },
          ]);
        }
      }
    } catch {
      Alert.alert('Error', 'Could not capture photo. Try again.');
    } finally {
      setTakingPhoto(false);
    }
  };

  const pickFromGallery = async () => {
    const remaining = 5 - images.length;
    if (remaining <= 0) {
      Alert.alert('Limit Reached', 'Maximum 5 pages can be scanned at once.');
      return;
    }

    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.65,
        base64: true,
      });

      if (!res.canceled && res.assets?.length) {
        const sliced = res.assets.filter((a) => Boolean(a.uri)).slice(0, remaining);
        const picked: MobileCapturedImage[] = (
          await Promise.all(
            sliced.map(async (a, i) => {
              const manip = await ImageManipulator.manipulateAsync(
                a.uri,
                [{ resize: { width: 1280 } }],
                { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG, base64: true }
              );
              const b64 = manip.base64 || a.base64 || '';
              if (!b64) return null;
              return {
                id: `${Date.now()}-${i}`,
                uri: manip.uri || a.uri,
                base64: b64,
                mimeType: 'image/jpeg',
              };
            })
          )
        ).filter((x): x is MobileCapturedImage => Boolean(x));

        if (picked.length === 0) {
          Alert.alert('Error', 'Could not read image data from selected photo.');
          return;
        }
        setImages((prev) => [...prev, ...picked]);
      }
    } catch {
      Alert.alert('Error', 'Failed to open gallery');
    }
  };

  const savePhotosOnlyToCustomer = async (
    custId: string,
    note?: string
  ): Promise<{ savedPhotosCount: number; reusedExistingPhotosCount: number } | null> => {
    if (!custId || images.length === 0) return null;
    try {
      const res = await api.post(
        `/customers/${custId}/khata-photos`,
        {
          images: images.map((img, idx) => ({
            base64: img.base64,
            mimeType: img.mimeType,
            pageLabel: `Khata Page ${idx + 1}`,
            note,
          })),
        },
        { timeout: 60000 }
      );
      return {
        savedPhotosCount: Number(res.data?.savedPhotosCount || 0),
        reusedExistingPhotosCount: Number(res.data?.reusedExistingPhotosCount || 0),
      };
    } catch {
      return null;
    }
  };

  const runPhotoOnlySaveForCustomer = async (custId: string, custName?: string) => {
    const resolvedName = custName || customers.find((c) => c.id === custId)?.name || 'Customer';
    setSavingPhotosOnly(true);
    try {
      const res = await savePhotosOnlyToCustomer(custId, 'Saved directly without AI scan');
      if (!res) {
        Alert.alert('Save Failed', 'Could not save Khata photo(s).');
        return;
      }
      if (res.savedPhotosCount > 0) {
        const msg = `${res.savedPhotosCount} page pic(s) ${resolvedName} ke Khata mein save ho gayi hain!`;
        setFallbackNotice({ type: 'saved', message: msg });
        Alert.alert('Photo Saved', msg);
      } else {
        const msg = `Yeh page pic pehle se ${resolvedName} ke Khata mein mojood hai (duplicate skip kiya gaya).`;
        setFallbackNotice({ type: 'duplicate', message: msg });
        Alert.alert('Already Saved', msg);
      }
    } finally {
      setSavingPhotosOnly(false);
    }
  };

  const handleSavePhotosOnlyPress = async () => {
    if (images.length === 0) {
      Alert.alert('No Photo', 'Please capture or upload at least one photo first.');
      return;
    }
    if (!targetCustomerId) {
      setPendingPhotoSavePick(true);
      setCustPickerTarget('global');
      return;
    }
    await runPhotoOnlySaveForCustomer(targetCustomerId);
  };

  const handleAnalyze = async () => {
    if (images.length === 0) {
      Alert.alert('No Photo', 'Please capture or upload at least one photo first.');
      return;
    }
    if (customerLockMode === 'new' && !customCustomerName.trim()) {
      Alert.alert('Customer Name Needed', 'Please enter customer name once at the top.');
      return;
    }
    if (customerLockMode === 'existing' && !targetCustomerId) {
      Alert.alert('Select Customer', 'Please select an existing customer or switch Customer Mode.');
      return;
    }

    const effectiveTargetId = customerLockMode === 'existing' ? targetCustomerId : '';
    const effectiveNewName = customerLockMode === 'new' ? customCustomerName.trim() : '';
    const effectiveNewPhone = customerLockMode === 'new' ? customCustomerPhone.trim() : '';

    setFallbackNotice(null);
    setScanning(true);

    if (!serverConfigured && !customApiKey.trim()) {
      setShowApiKeyBox(true);
      if (effectiveTargetId) {
        const custName = customers.find((c) => c.id === effectiveTargetId)?.name || 'Customer';
        const saved = await savePhotosOnlyToCustomer(effectiveTargetId, 'Saved automatically (Gemini API key missing)');
        if (saved) {
          const msg =
            saved.savedPhotosCount > 0
              ? `AI scan nahi chal saka, lekin ${saved.savedPhotosCount} page pic ${custName} ke Khata mein save ho gayi hai!`
              : `AI scan nahi chal saka — yeh page pic pehle se ${custName} ke Khata mein save hai.`;
          setFallbackNotice({ type: saved.savedPhotosCount > 0 ? 'saved' : 'duplicate', message: msg });
          Alert.alert('Photo Saved to Khata', msg);
          setScanning(false);
          return;
        }
      }
      setScanning(false);
      Alert.alert('API Key Needed', 'Please add GEMINI_API_KEY on backend or enter one above.');
      return;
    }

    try {
      const res = await api.post(
        '/customers/scanner/analyze',
        {
          images: images.map((img) => ({ base64: img.base64, mimeType: img.mimeType })),
          targetCustomerId: effectiveTargetId || undefined,
          customCustomerName: effectiveNewName || undefined,
          customCustomerPhone: effectiveNewPhone || undefined,
          defaultDate,
          languageHint,
          apiKey: customApiKey.trim() || undefined,
        },
        { timeout: 60000 }
      );

      const returnedEntries: any[] = res.data.entries || [];
      setEntries(returnedEntries);
      setSummaryLines(res.data.summaryLines || []);
      setImageAnalyses(res.data.imageAnalyses || []);
      setAiSnapshot(res.data.aiSnapshot || null);
      setHasScanned(true);
      setReviewFilter('all');

      if (effectiveTargetId) {
        setBulkTargetId(effectiveTargetId);
        setBulkNewName('');
        setBulkNewPhone('');
      } else if (effectiveNewName) {
        setBulkTargetId('__NEW__');
        setBulkNewName(effectiveNewName);
        setBulkNewPhone(effectiveNewPhone);
      } else if (res.data.pageHeaderCustomer?.matchedCustomerId) {
        setBulkTargetId(res.data.pageHeaderCustomer.matchedCustomerId);
        setBulkNewName('');
        setBulkNewPhone('');
      } else if (res.data.pageHeaderCustomer?.customerName) {
        setBulkTargetId('__NEW__');
        setBulkNewName(res.data.pageHeaderCustomer.customerName);
        setBulkNewPhone(res.data.pageHeaderCustomer.customerPhone || '');
      } else {
        const first = returnedEntries[0];
        if (first?.matchedCustomerId) {
          setBulkTargetId(first.matchedCustomerId);
          setBulkNewName('');
          setBulkNewPhone('');
        } else {
          setBulkTargetId('__NEW__');
          setBulkNewName(first?.customerName || '');
          setBulkNewPhone(first?.customerPhone || '');
        }
      }

      if (res.data.savedToServer) {
        const st = await api.get('/customers/scanner/status').catch(() => null);
        if (st?.data) await applyServerStatus(st.data);
      }

      const dupPhotos = (res.data.imageAnalyses || []).filter(
        (a: any) => a.isExactDuplicatePhoto || a.isContentDuplicatePhoto || a.isDuplicateInBatch
      );
      if (dupPhotos.length > 0 && !res.data.entries?.length) {
        Alert.alert('Duplicate Photo Detected', dupPhotos[0]?.duplicateReason || 'This photo was already uploaded to Khata.');
      } else if (!res.data.entries?.length) {
        const fallbackCustId = targetCustomerId || res.data.pageHeaderCustomer?.matchedCustomerId || '';
        const custName =
          customers.find((c) => c.id === fallbackCustId)?.name ||
          res.data.pageHeaderCustomer?.customerName ||
          'Customer';
        if (fallbackCustId) {
          const saved = await savePhotosOnlyToCustomer(fallbackCustId, 'Saved automatically (0 entries detected)');
          if (saved && saved.savedPhotosCount > 0) {
            const msg = `Scan se entries nahi niklein, lekin page pic ${custName} ke Khata mein save ho gayi hai!`;
            setFallbackNotice({ type: 'saved', message: msg });
            Alert.alert('Page Pic Saved', msg);
          } else if (saved && saved.reusedExistingPhotosCount > 0) {
            const msg = `Entries nahi niklein — aur yeh page pic pehle se ${custName} ke Khata mein save hai.`;
            setFallbackNotice({ type: 'duplicate', message: msg });
            Alert.alert('Already Saved', msg);
          }
        } else {
          setFallbackNotice({
            type: 'needs_customer',
            message: 'Koi entry detect nahi hui — customer select karke "Save Photo(s) Only" dabayein taake pic save ho jaye.',
          });
          Alert.alert('No Entries Detected', 'Could not find readable entries. Select a customer to save photo or add a line manually.');
        }
      }
    } catch (error: any) {
      const code = error?.response?.data?.code;
      const errMsg = String(error?.response?.data?.message || 'Failed to analyze Udhar book photo');
      if (code === 'GEMINI_API_KEY_MISSING' || errMsg.toLowerCase().includes('invalid gemini api key')) {
        setServerConfigured(false);
        setShowApiKeyBox(true);
      }

      if (targetCustomerId) {
        const custName = customers.find((c) => c.id === targetCustomerId)?.name || 'Customer';
        const saved = await savePhotosOnlyToCustomer(targetCustomerId, `Saved after scan failure: ${errMsg.slice(0, 120)}`);
        if (saved) {
          const msg =
            saved.savedPhotosCount > 0
              ? `Scan nahi ho saka, lekin ${saved.savedPhotosCount} page pic ${custName} ke Khata mein save ho gayi hai!`
              : `Scan nahi ho saka — yeh page pic pehle se ${custName} ke Khata mein save hai.`;
          setFallbackNotice({
            type: saved.savedPhotosCount > 0 ? 'saved' : 'duplicate',
            scanError: errMsg,
            message: msg,
          });
          Alert.alert('Scan Failed — Photo Saved', msg);
          return;
        }
      } else {
        setFallbackNotice({
          type: 'needs_customer',
          scanError: errMsg,
          message: 'Scan nahi ho saka — Customer chunein aur "Save Photo(s) Only" dabayein taake pic save ho jaye.',
        });
      }

      Alert.alert('Scan Failed', errMsg);
    } finally {
      setScanning(false);
    }
  };

  const updateEntry = (tempId: string, patch: any) => {
    setEntries((prev) => prev.map((e) => (e.tempId === tempId ? { ...e, ...patch } : e)));
  };

  const updateItem = (entryId: string, itemId: string, patch: any) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.tempId !== entryId) return e;
        return {
          ...e,
          items: e.items.map((it: any) => (it.tempId === itemId ? { ...it, ...patch } : it)),
        };
      })
    );
  };

  const addItemToEntry = (entryId: string) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.tempId !== entryId) return e;
        return {
          ...e,
          items: [
            ...e.items,
            {
              tempId: `mob-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              itemName: '',
              itemNameEnglish: '',
              matchedProductId: null,
              suggestedPrice: null,
              quantity: 1,
              unit: 'pcs',
              totalPrice: 0,
              isPriceMissing: true,
              isBundledInGroup: false,
              takenBy: '',
              confidence: 'high',
              rawText: '',
            },
          ],
        };
      })
    );
  };

  const applyCustomerToAllEntries = (opts: {
    existingCustomerId?: string | null;
    newName?: string;
    newPhone?: string;
  }) => {
    if (entries.length === 0) return;
    if (opts.existingCustomerId) {
      const found = customers.find((c) => c.id === opts.existingCustomerId);
      if (!found) {
        Alert.alert('Not Found', 'Selected customer could not be found.');
        return;
      }
      setEntries((prev) =>
        prev.map((e) => ({
          ...e,
          matchedCustomerId: found.id,
          matchedCustomerName: found.name,
          customerName: found.name,
          customerNameRoman: found.name,
          customerPhone: found.phone || '',
          createNewCustomer: false,
          customerMatchReason: 'Applied to All',
        }))
      );
      setBulkTargetId(found.id);
      setBulkNewName('');
      setBulkNewPhone('');
      return;
    }

    const cleanName = String(opts.newName || '').trim();
    const cleanPhone = String(opts.newPhone || '').trim();
    if (!cleanName) {
      Alert.alert('Name Needed', 'Enter customer name to apply across all entries.');
      return;
    }
    setEntries((prev) =>
      prev.map((e) => ({
        ...e,
        matchedCustomerId: null,
        matchedCustomerName: null,
        customerName: cleanName,
        customerNameRoman: cleanName,
        customerPhone: cleanPhone,
        createNewCustomer: true,
        customerMatchReason: 'New Customer (All)',
      }))
    );
    setBulkTargetId('__NEW__');
    setBulkNewName(cleanName);
    setBulkNewPhone(cleanPhone);
  };

  const addManualEntry = () => {
    const cust =
      customerLockMode === 'existing' && targetCustomerId
        ? customers.find((c) => c.id === targetCustomerId) || null
        : null;
    const lockedNewName = customerLockMode === 'new' ? customCustomerName.trim() : '';
    const lockedNewPhone = customerLockMode === 'new' ? customCustomerPhone.trim() : '';
    setEntries((prev) => [
      {
        tempId: `mob-entry-${Date.now()}`,
        included: true,
        imageIndex: 0,
        entryType: 'UDHAR',
        date: defaultDate,
        rawDateText: '',
        dateInferred: false,
        customerName: cust?.name || lockedNewName,
        customerNameRoman: cust?.name || lockedNewName,
        customerPhone: cust?.phone || lockedNewPhone,
        matchedCustomerId: cust?.id || null,
        matchedCustomerName: cust?.name || null,
        customerMatchReason: cust ? 'Selected Customer' : lockedNewName ? 'Locked New Customer' : 'New Customer',
        createNewCustomer: !cust,
        takenBy: '',
        paymentAmount: 0,
        paymentNote: '',
        bundleTotalPrice: null,
        isStruckThrough: false,
        possibleDuplicate: false,
        duplicateReason: null,
        confidence: 'high',
        rawLineText: 'Manual entry',
        items: [
          {
            tempId: `mob-item-${Date.now()}`,
            itemName: '',
            itemNameEnglish: '',
            matchedProductId: null,
            suggestedPrice: null,
            quantity: 1,
            unit: 'pcs',
            totalPrice: 0,
            isPriceMissing: true,
            isBundledInGroup: false,
            takenBy: '',
            confidence: 'high',
            rawText: '',
          },
        ],
      },
      ...prev,
    ]);
    setHasScanned(true);
  };

  const handleCommit = async () => {
    const selected = entries.filter((e) => e.included);
    if (selected.length === 0) {
      Alert.alert('Nothing Selected', 'Select at least one entry to save.');
      return;
    }

    for (const e of selected) {
      if (!e.matchedCustomerId && !String(e.customerName || '').trim()) {
        Alert.alert('Missing Name', 'Please enter customer name for new customer entries.');
        return;
      }
      if (e.entryType === 'UDHAR' && e.items.some((i: any) => !String(i.itemName || '').trim())) {
        Alert.alert('Missing Item', 'Please enter an item name for every selected row.');
        return;
      }
      if (e.entryType === 'PAYMENT' && !(Number(e.paymentAmount) > 0)) {
        Alert.alert('Invalid Payment', `Payment entry for ${e.customerName || 'customer'} needs an amount > 0.`);
        return;
      }
    }

    setCommitting(true);
    const payload = {
      entries: selected,
      deductStock,
      aiSnapshot: aiSnapshot || undefined,
      scannedImages: images.map((img, idx) => ({
        imageIndex: idx,
        base64: img.base64,
        mimeType: img.mimeType,
      })),
    };
    const idemKey = `mscan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      const res = await api.post('/customers/scanner/commit', payload, {
        timeout: 60000,
        headers: { 'X-Idempotency-Key': idemKey },
      });
      const data = res.data;
      api
        .get('/customers')
        .then((cRes) => setCustomers(cRes.data || []))
        .catch(() => {});
      const touchedIds: string[] = Array.isArray(data?.touchedCustomerIds) ? data.touchedCustomerIds : [];
      if (touchedIds.length === 1 && (customerLockMode === 'new' || customerLockMode === 'existing')) {
        setCustomerLockMode('existing');
        setTargetCustomerId(touchedIds[0]);
        setCustomCustomerName('');
        setCustomCustomerPhone('');
      }
      Alert.alert(
        'Saved to Khata!',
        `Added ${data.createdTransactions} Udhar entries, ${data.createdPayments} payments, ${data.createdCustomersCount} new customers, ${data.savedPhotosCount || 0} Khata photo(s) saved.${
          (data.reusedExistingPhotosCount || 0) > 0 || (data.skippedDuplicateEntriesCount || 0) > 0
            ? `\n\nDuplicate protection skipped ${data.reusedExistingPhotosCount || 0} duplicate photo(s) & ${data.skippedDuplicateEntriesCount || 0} duplicate entry(s).`
            : ''
        }${
          data.missingPriceItemsCount > 0
            ? `\n\n${data.missingPriceItemsCount} items without prices are highlighted in Khata.`
            : ''
        }`,
        [
          {
            text: 'Scan Another',
            onPress: () => {
              setImages([]);
              setEntries([]);
              setSummaryLines([]);
              setImageAnalyses([]);
              setAiSnapshot(null);
              setFallbackNotice(null);
              setHasScanned(false);
            },
          },
          {
            text: 'Done',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (error: any) {
      if (isNetworkOfflineError(error)) {
        await enqueueOfflineAction({
          method: 'POST',
          url: '/customers/scanner/commit',
          body: payload,
          label: `Scanner commit (${selected.length} entries)`,
        });
        Alert.alert(
          'Saved Offline',
          'Network offline — scanned Khata entries and photos are queued and will sync automatically when connected.',
          [
            {
              text: 'OK',
              onPress: () => router.back(),
            },
          ]
        );
      } else {
        Alert.alert('Save Failed', error?.response?.data?.message || 'Could not save entries');
      }
    } finally {
      setCommitting(false);
    }
  };

  const selectedEntries = entries.filter((e) => e.included);
  const missingPriceCount = selectedEntries.reduce(
    (sum, e) => sum + e.items.filter((i: any) => i.isPriceMissing).length,
    0
  );
  const totalKnownUdhar = selectedEntries
    .filter((e) => e.entryType === 'UDHAR')
    .reduce(
      (sum, e) =>
        sum +
        (e.bundleTotalPrice !== null && e.bundleTotalPrice !== undefined
          ? Number(e.bundleTotalPrice) || 0
          : e.items.reduce((s: number, i: any) => s + (i.isPriceMissing ? 0 : Number(i.totalPrice) || 0), 0)),
      0
    );

  const filteredEntries = entries.filter((e) => {
    if (reviewFilter === 'missing') return e.items.some((i: any) => i.isPriceMissing);
    if (reviewFilter === 'new_cust') return !e.matchedCustomerId;
    return true;
  });

  const targetCustomerObj = customers.find((c) => c.id === targetCustomerId);

  const isRtl = lang === 'urdu';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Header */}
      <LinearGradient colors={['#1f172a', '#0c0c14']} style={styles.header}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ChevronLeft size={24} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, isRtl && { writingDirection: 'rtl', textAlign: 'right' }]}>{t.title}</Text>
            <Text style={[styles.headerSub, isRtl && { writingDirection: 'rtl', textAlign: 'right' }]}>{t.sub}</Text>
          </View>
          <TouchableOpacity
            style={[
              styles.keyHeaderBtn,
              serverConfigured ? styles.keyHeaderBtnOk : styles.keyHeaderBtnWarn,
            ]}
            onPress={() => setShowApiKeyBox(!showApiKeyBox)}
          >
            <KeyRound size={14} color={serverConfigured ? '#34d399' : '#fbbf24'} />
          </TouchableOpacity>

          <View style={styles.langSwitch}>
            {(['en', 'roman', 'urdu'] as const).map((l) => (
              <TouchableOpacity
                key={l}
                style={[styles.langBtn, lang === l && styles.langBtnActive]}
                onPress={() => setLang(l)}
              >
                <Text style={[styles.langText, lang === l && styles.langTextActive]}>
                  {l === 'en' ? 'EN' : l === 'roman' ? 'ROM' : 'اردو'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </LinearGradient>

      <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        {/* Persistent One-Time Gemini API Key Setup */}
        {(!serverConfigured || showApiKeyBox) && (
          <View style={styles.apiWarningCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <KeyRound size={16} color={Colors.dark.amber} />
                <Text style={styles.apiWarningTitle}>
                  {serverConfigured ? 'Gemini API Key Connected ✓' : 'One-Time Gemini API Key Setup'}
                </Text>
              </View>
              {serverConfigured && (
                <TouchableOpacity onPress={() => setShowApiKeyBox(false)}>
                  <Text style={{ color: '#fbbf24', fontSize: 12, fontWeight: '700' }}>Hide</Text>
                </TouchableOpacity>
              )}
            </View>
            <Text style={styles.apiWarningDesc}>
              {serverConfigured
                ? `Active key (${maskedKey || 'configured'}) from ${keySource === 'env' ? 'server env' : 'database'}. Only paste below if you want to update it.`
                : 'Gemini API Key ek bar paste kar ke Save dabayein — yeh hamesha ke liye server par save ho jayegi, Mobile aur Website pe dobara nahi maangegi:'}
            </Text>
            <TextInput
              style={styles.input}
              value={customApiKey}
              onChangeText={(val) => {
                setCustomApiKey(val);
                if (val.trim()) SecureStore.setItemAsync('geminiApiKey', val.trim()).catch(() => {});
                else SecureStore.deleteItemAsync('geminiApiKey').catch(() => {});
              }}
              placeholder={serverConfigured ? 'New Gemini key to replace...' : 'AQ... or AIzaSy...'}
              placeholderTextColor="rgba(255,255,255,0.25)"
              secureTextEntry
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                style={[styles.saveKeyBtn, (savingKey || !customApiKey.trim()) && { opacity: 0.45 }]}
                onPress={handleSaveApiKey}
                disabled={savingKey || !customApiKey.trim()}
              >
                {savingKey ? (
                  <ActivityIndicator size="small" color="#000" />
                ) : (
                  <Text style={styles.saveKeyBtnText}>Ek Bar Save Karein (Permanent)</Text>
                )}
              </TouchableOpacity>
              {serverConfigured && keySource === 'database' && (
                <TouchableOpacity
                  style={styles.clearKeyBtn}
                  onPress={handleRemoveSavedKey}
                  disabled={savingKey}
                >
                  <Text style={styles.clearKeyBtnText}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Capture Controls */}
        <View style={styles.card}>
          <View style={styles.captureBtnRow}>
            <TouchableOpacity style={styles.captureBtnPrimary} onPress={openCameraModal}>
              <Camera size={20} color="#000" />
              <Text style={styles.captureBtnPrimaryText}>{t.cameraBtn}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.captureBtnSecondary} onPress={pickFromGallery}>
              <ImageIcon size={20} color="#a5b4fc" />
              <Text style={styles.captureBtnSecondaryText}>{t.galleryBtn}</Text>
            </TouchableOpacity>
          </View>

          {images.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {images.map((img, idx) => (
                  <View key={img.id} style={styles.thumbBox}>
                    <Image source={{ uri: img.uri }} style={styles.thumbImg} />
                    <View style={styles.thumbBadge}>
                      <Text style={styles.thumbBadgeText}>P{idx + 1}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.thumbDelete}
                      onPress={() => {
                        setImages((prev) => prev.filter((x) => x.id !== img.id));
                        setEntries((prev) =>
                          prev.map((entry) => {
                            if (entry.imageIndex === idx) return { ...entry, imageIndex: 0 };
                            if (entry.imageIndex > idx) return { ...entry, imageIndex: entry.imageIndex - 1 };
                            return entry;
                          })
                        );
                      }}
                    >
                      <X size={12} color="#fff" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
        </View>

        {/* Options Card */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>{t.targetCust}</Text>

          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
            {(
              [
                { id: 'existing', label: t.modeExisting },
                { id: 'new', label: t.modeNew },
                { id: 'auto', label: t.modeAuto },
              ] as const
            ).map((mode) => (
              <TouchableOpacity
                key={mode.id}
                style={[styles.hintChip, { flex: 1, alignItems: 'center' }, customerLockMode === mode.id && styles.hintChipActive]}
                onPress={() => {
                  setCustomerLockMode(mode.id);
                  if (mode.id !== 'existing') setTargetCustomerId('');
                }}
              >
                <Text
                  style={[styles.hintChipText, customerLockMode === mode.id && styles.hintChipTextActive]}
                  numberOfLines={1}
                >
                  {mode.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {customerLockMode === 'existing' && (
            <TouchableOpacity style={styles.selectBox} onPress={() => setCustPickerTarget('global')}>
              <Text style={styles.selectBoxText}>
                {targetCustomerObj ? `${targetCustomerObj.name} (${targetCustomerObj.phone})` : 'Tap to select existing customer'}
              </Text>
              <Search size={16} color="rgba(255,255,255,0.4)" />
            </TouchableOpacity>
          )}

          {customerLockMode === 'new' && (
            <View style={{ padding: 10, borderRadius: 12, backgroundColor: 'rgba(245,158,11,0.1)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)', gap: 8 }}>
              <TextInput
                style={styles.input}
                value={customCustomerName}
                onChangeText={setCustomCustomerName}
                placeholder={t.newCustPh}
                placeholderTextColor="rgba(255,255,255,0.3)"
              />
              <TextInput
                style={styles.input}
                value={customCustomerPhone}
                onChangeText={setCustomCustomerPhone}
                placeholder={t.newPhonePh}
                placeholderTextColor="rgba(255,255,255,0.3)"
                keyboardType="phone-pad"
              />
              <Text style={{ fontSize: 11, color: '#fcd34d', fontWeight: '600' }}>
                Sab scanned pages isi ek customer par save hongi — bar bar likhna nahi parega.
              </Text>
            </View>
          )}

          {customerLockMode === 'auto' && (
            <Text style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', paddingVertical: 4 }}>
              {t.autoDetect} — agar page par ek naam top par ho toh sab rows khud us par lagti hain.
            </Text>
          )}

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>{t.defaultDate}</Text>
              <TextInput
                style={styles.input}
                value={defaultDate}
                onChangeText={setDefaultDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="rgba(255,255,255,0.25)"
              />
            </View>
          </View>

          <View style={styles.langPillRow}>
            {([
              { id: 'auto', label: 'All 3 (Auto)' },
              { id: 'urdu', label: 'اردو' },
              { id: 'roman', label: 'Roman' },
              { id: 'english', label: 'English' },
            ] as const).map((h) => (
              <TouchableOpacity
                key={h.id}
                style={[styles.hintChip, languageHint === h.id && styles.hintChipActive]}
                onPress={() => setLanguageHint(h.id)}
              >
                <Text style={[styles.hintChipText, languageHint === h.id && styles.hintChipTextActive]}>
                  {h.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.switchTitle}>{t.deductStock}</Text>
              <Text style={styles.switchSub}>{t.deductHint}</Text>
            </View>
            <Switch
              value={deductStock}
              onValueChange={setDeductStock}
              trackColor={{ false: '#334155', true: '#f59e0b' }}
              thumbColor="#fff"
            />
          </View>

          <TouchableOpacity
            style={[styles.scanButton, (scanning || savingPhotosOnly || images.length === 0) && { opacity: 0.45 }]}
            onPress={handleAnalyze}
            disabled={scanning || savingPhotosOnly || images.length === 0}
          >
            <LinearGradient colors={['#6366f1', '#8b5cf6']} style={styles.scanButtonGrad}>
              {scanning ? (
                <>
                  <ActivityIndicator color="#fff" />
                  <Text style={styles.scanButtonText}>{t.scanning}</Text>
                </>
              ) : (
                <>
                  <Sparkles size={18} color="#fff" />
                  <Text style={styles.scanButtonText}>{t.scanBtn}</Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.photoOnlyBtn, (scanning || savingPhotosOnly || images.length === 0) && { opacity: 0.45 }]}
            onPress={handleSavePhotosOnlyPress}
            disabled={scanning || savingPhotosOnly || images.length === 0}
          >
            {savingPhotosOnly ? (
              <ActivityIndicator size="small" color="#38bdf8" />
            ) : (
              <>
                <ImageIcon size={16} color="#38bdf8" />
                <Text style={styles.photoOnlyBtnText}>
                  {targetCustomerObj
                    ? `Save Photo(s) Only (${targetCustomerObj.name})`
                    : 'Pick Customer & Save Photo(s) Only'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {fallbackNotice && (
          <View
            style={[
              styles.fallbackBanner,
              fallbackNotice.type === 'saved'
                ? styles.fallbackBannerSaved
                : fallbackNotice.type === 'duplicate'
                ? styles.fallbackBannerDup
                : styles.fallbackBannerWarn,
            ]}
          >
            <Text style={styles.fallbackBannerTitle}>{fallbackNotice.message}</Text>
            {fallbackNotice.scanError && (
              <Text style={styles.fallbackBannerSub}>Scan detail: {fallbackNotice.scanError}</Text>
            )}
          </View>
        )}

        {/* Extracted Results */}
        {hasScanned && (
          <View style={{ marginTop: 8 }}>
            {imageAnalyses.some((a) => a.isExactDuplicatePhoto || a.isContentDuplicatePhoto || a.isDuplicateInBatch) && (
              <View style={styles.dupBanner}>
                <Text style={styles.dupBannerTitle}>🛡 Duplicate Photo Protection</Text>
                {imageAnalyses
                  .filter((a) => a.isExactDuplicatePhoto || a.isContentDuplicatePhoto || a.isDuplicateInBatch)
                  .map((a) => (
                    <Text key={a.imageIndex} style={styles.dupBannerText}>
                      • Page {a.imageIndex + 1}: {a.duplicateReason}
                    </Text>
                  ))}
              </View>
            )}

            <View style={styles.reviewHeaderRow}>
              <Text style={styles.sectionHeading}>Extracted Entries ({entries.length})</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {entries.length > 0 && (
                  <TouchableOpacity
                    style={styles.addManualChip}
                    onPress={() => {
                      const allSel = entries.every((e) => e.included);
                      setEntries((prev) => prev.map((e) => ({ ...e, included: !allSel })));
                    }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>
                      {entries.every((e) => e.included) ? 'Deselect' : 'Select All'}
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.addManualChip} onPress={addManualEntry}>
                  <Plus size={14} color={Colors.dark.amber} />
                  <Text style={{ color: Colors.dark.amber, fontSize: 11, fontWeight: '800' }}>Add Line</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Summary KPIs */}
            <View style={styles.kpiRow}>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiLabel}>Selected</Text>
                <Text style={styles.kpiValue}>{selectedEntries.length}/{entries.length}</Text>
              </View>
              <View style={[styles.kpiBox, missingPriceCount > 0 && styles.kpiBoxAmber]}>
                <Text style={[styles.kpiLabel, missingPriceCount > 0 && { color: '#fbbf24' }]}>Missing Price</Text>
                <Text style={[styles.kpiValue, missingPriceCount > 0 && { color: '#fbbf24' }]}>{missingPriceCount}</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiLabel}>Known Udhar</Text>
                <Text style={[styles.kpiValue, { color: Colors.dark.rose }]}>₨{totalKnownUdhar.toFixed(0)}</Text>
              </View>
            </View>

            {summaryLines.length > 0 && (
              <View style={styles.summaryNotice}>
                <Text style={styles.summaryNoticeTitle}>Excluded Page Totals / Previous Balance:</Text>
                {summaryLines.map((s, idx) => (
                  <Text key={idx} style={styles.summaryNoticeLine}>
                    • {s.label}: {s.amount !== null ? `₨${s.amount}` : s.rawText}
                  </Text>
                ))}
              </View>
            )}

            {/* Filter Chips */}
            <View style={styles.filterChipsRow}>
              {[
                { id: 'all', label: `All (${entries.length})` },
                { id: 'missing', label: `⚠ Missing Price (${entries.filter((e) => e.items.some((i: any) => i.isPriceMissing)).length})` },
                { id: 'new_cust', label: `${t.newCust} (${entries.filter((e) => !e.matchedCustomerId).length})` },
              ].map((f) => (
                <TouchableOpacity
                  key={f.id}
                  style={[styles.filterChip, reviewFilter === f.id && styles.filterChipActive]}
                  onPress={() => setReviewFilter(f.id as any)}
                >
                  <Text style={[styles.filterChipText, reviewFilter === f.id && { color: '#000' }]}>{f.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Master Single-Customer Bulk Apply Bar */}
            {entries.length > 0 && (
              <View style={{ backgroundColor: 'rgba(99,102,241,0.1)', borderRadius: 16, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: 'rgba(99,102,241,0.3)', gap: 8 }}>
                <Text style={{ color: '#a5b4fc', fontSize: 11, fontWeight: '900', textTransform: 'uppercase' }}>
                  {t.applyAllLabel} ({entries.length})
                </Text>
                <TouchableOpacity style={styles.selectBox} onPress={() => setCustPickerTarget('apply_all')}>
                  <Text style={styles.selectBoxText} numberOfLines={1}>
                    {bulkTargetId !== '__NEW__'
                      ? customers.find((c) => c.id === bulkTargetId)?.name || 'Existing Customer'
                      : `+ ${t.newCust} (${bulkNewName.trim() || 'Tap or Enter Once Below'})`}
                  </Text>
                  <Text style={{ fontSize: 10, color: '#818cf8', fontWeight: '800' }}>PICK</Text>
                </TouchableOpacity>
                {bulkTargetId === '__NEW__' && (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      style={[styles.input, { flex: 1.3 }]}
                      value={bulkNewName}
                      onChangeText={setBulkNewName}
                      placeholder={t.newCustPh}
                      placeholderTextColor="rgba(255,255,255,0.3)"
                    />
                    <TextInput
                      style={[styles.input, { flex: 0.9 }]}
                      value={bulkNewPhone}
                      onChangeText={setBulkNewPhone}
                      placeholder={t.newPhonePh}
                      placeholderTextColor="rgba(255,255,255,0.3)"
                      keyboardType="phone-pad"
                    />
                  </View>
                )}
                <TouchableOpacity
                  style={{ height: 40, borderRadius: 12, backgroundColor: '#6366f1', alignItems: 'center', justifyContent: 'center' }}
                  onPress={() =>
                    applyCustomerToAllEntries(
                      bulkTargetId === '__NEW__'
                        ? { newName: bulkNewName, newPhone: bulkNewPhone }
                        : { existingCustomerId: bulkTargetId }
                    )
                  }
                >
                  <Text style={{ color: '#fff', fontSize: 12, fontWeight: '900', textTransform: 'uppercase' }}>
                    {t.applyAllBtn}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {filteredEntries.map((entry) => {
              const hasMissing = entry.items.some((i: any) => i.isPriceMissing);
              return (
                <View
                  key={entry.tempId}
                  style={[
                    styles.entryCard,
                    !entry.included && { opacity: 0.45 },
                    hasMissing && entry.included && styles.entryCardHighlight,
                  ]}
                >
                  {/* Top Bar */}
                  <View style={styles.entryTopRow}>
                    <TouchableOpacity
                      style={[styles.checkPill, entry.included && styles.checkPillOn]}
                      onPress={() => updateEntry(entry.tempId, { included: !entry.included })}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '900', color: entry.included ? '#000' : '#fff' }}>
                        {entry.included ? '✓ INCLUDE' : 'SKIP'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.typeBadge,
                        { backgroundColor: entry.entryType === 'PAYMENT' ? 'rgba(16,185,129,0.2)' : 'rgba(244,63,94,0.2)' },
                      ]}
                      onPress={() =>
                        updateEntry(entry.tempId, {
                          entryType: entry.entryType === 'PAYMENT' ? 'UDHAR' : 'PAYMENT',
                        })
                      }
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '900',
                          color: entry.entryType === 'PAYMENT' ? '#10b981' : '#fb7185',
                        }}
                      >
                        {entry.entryType}
                      </Text>
                    </TouchableOpacity>

                    {entry.isStruckThrough && (
                      <View style={styles.warnBadge}>
                        <Text style={styles.warnBadgeText}>CROSSED OUT</Text>
                      </View>
                    )}
                    {entry.possibleDuplicate && (
                      <View style={styles.warnBadge}>
                        <Text style={styles.warnBadgeText}>DUPLICATE?</Text>
                      </View>
                    )}

                    <TouchableOpacity
                      style={{ marginLeft: 'auto', padding: 4 }}
                      onPress={() => setEntries((prev) => prev.filter((x) => x.tempId !== entry.tempId))}
                    >
                      <Trash2 size={16} color="#fb7185" />
                    </TouchableOpacity>
                  </View>

                  {/* 1. DATE FIRST */}
                  <Text style={styles.fieldLabel}>
                    📅 {t.dateLabel} {entry.dateInferred ? '(Inferred)' : ''}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={entry.date}
                    onChangeText={(val) => updateEntry(entry.tempId, { date: val, dateInferred: false })}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="rgba(255,255,255,0.25)"
                  />

                  {/* 2. CUSTOMER */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                    <Text style={styles.fieldLabel}>{t.custLabel}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {entries.length > 1 && (entry.matchedCustomerId || String(entry.customerName || '').trim()) && (
                        <TouchableOpacity
                          style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(99,102,241,0.2)' }}
                          onPress={() =>
                            applyCustomerToAllEntries(
                              entry.matchedCustomerId
                                ? { existingCustomerId: entry.matchedCustomerId }
                                : { newName: entry.customerName, newPhone: entry.customerPhone }
                            )
                          }
                        >
                          <Text style={{ fontSize: 10, fontWeight: '800', color: '#a5b4fc' }}>{t.applyAllBtn}</Text>
                        </TouchableOpacity>
                      )}
                      <Text style={{ fontSize: 10, fontWeight: '800', color: entry.matchedCustomerId ? '#10b981' : Colors.dark.amber }}>
                        {entry.customerMatchReason}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity style={styles.selectBox} onPress={() => setCustPickerTarget(entry.tempId)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      {entry.matchedCustomerId ? (
                        <UserCheck size={15} color="#10b981" />
                      ) : (
                        <UserPlus size={15} color={Colors.dark.amber} />
                      )}
                      <Text style={styles.selectBoxText} numberOfLines={1}>
                        {entry.matchedCustomerId
                          ? entry.matchedCustomerName
                          : `${t.newCust}: ${entry.customerName || 'Tap to select'}`}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 10, color: '#818cf8', fontWeight: '800' }}>CHANGE</Text>
                  </TouchableOpacity>

                  {!entry.matchedCustomerId && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        value={entry.customerName}
                        onChangeText={(v) => updateEntry(entry.tempId, { customerName: v })}
                        placeholder="New Customer Name"
                        placeholderTextColor="rgba(255,255,255,0.25)"
                      />
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        value={entry.customerPhone}
                        onChangeText={(v) => updateEntry(entry.tempId, { customerPhone: v })}
                        placeholder="Phone (Optional)"
                        placeholderTextColor="rgba(255,255,255,0.25)"
                        keyboardType="phone-pad"
                      />
                    </View>
                  )}

                  {/* 3. TAKEN BY (KISS NE LIYA) */}
                  <Text style={[styles.fieldLabel, { marginTop: 10, color: '#38bdf8' }]}>👤 {t.takenByLabel}</Text>
                  <TextInput
                    style={[styles.input, entry.takenBy ? { borderColor: 'rgba(56,189,248,0.45)', backgroundColor: 'rgba(56,189,248,0.08)' } : {}]}
                    value={entry.takenBy}
                    onChangeText={(v) => updateEntry(entry.tempId, { takenBy: v })}
                    placeholder={t.takenByPh}
                    placeholderTextColor="rgba(255,255,255,0.25)"
                  />

                  {!!entry.rawLineText && (
                    <Text style={styles.rawSnippet}>Book: {entry.rawLineText}</Text>
                  )}

                  {/* 4. PAYMENT or UDHAR ITEMS */}
                  {entry.entryType === 'PAYMENT' ? (
                    <View style={styles.paymentBox}>
                      <Text style={[styles.fieldLabel, { color: '#10b981' }]}>Payment Amount (₨)</Text>
                      <TextInput
                        style={styles.input}
                        value={String(entry.paymentAmount || '')}
                        onChangeText={(v) => updateEntry(entry.tempId, { paymentAmount: parseFloat(v) || 0 })}
                        keyboardType="numeric"
                      />
                    </View>
                  ) : (
                    <View style={{ marginTop: 10, gap: 8 }}>
                      {entry.items.map((item: any) => (
                        <View
                          key={item.tempId}
                          style={[
                            styles.itemBox,
                            item.isPriceMissing && styles.itemBoxMissing,
                          ]}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <Text style={styles.fieldLabel}>Item</Text>
                            {item.isPriceMissing && (
                              <View style={styles.missingPill}>
                                <AlertTriangle size={10} color="#000" />
                                <Text style={styles.missingPillText}>{t.priceMissing}</Text>
                              </View>
                            )}
                          </View>
                          <TextInput
                            style={styles.input}
                            value={item.itemName}
                            onChangeText={(v) => updateItem(entry.tempId, item.tempId, { itemName: v })}
                            placeholder="Item name..."
                            placeholderTextColor="rgba(255,255,255,0.25)"
                          />

                          {!!item.matchedProductId && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.12)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' }}>
                              <Text style={{ color: '#6ee7b7', fontSize: 11, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                                📦 Stock Linked: {item.matchedProductName}
                              </Text>
                              <TouchableOpacity
                                onPress={() =>
                                  updateItem(entry.tempId, item.tempId, {
                                    matchedProductId: null,
                                    matchedProductName: null,
                                    matchedProductSalePrice: null,
                                    suggestedPrice: null,
                                  })
                                }
                                style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(244,63,94,0.2)' }}
                              >
                                <Text style={{ color: '#fda4af', fontSize: 10, fontWeight: '900' }}>✕ Unlink</Text>
                              </TouchableOpacity>
                            </View>
                          )}

                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.fieldLabel}>Qty</Text>
                              <TextInput
                                style={styles.input}
                                value={String(item.quantity)}
                                onChangeText={(v) => {
                                  const nextQty = parseFloat(v) || 0;
                                  updateItem(entry.tempId, item.tempId, {
                                    quantity: nextQty,
                                    suggestedPrice: item.matchedProductSalePrice
                                      ? Number((nextQty * item.matchedProductSalePrice).toFixed(2))
                                      : item.suggestedPrice,
                                  });
                                }}
                                keyboardType="decimal-pad"
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.fieldLabel}>Unit</Text>
                              <TextInput
                                style={styles.input}
                                value={item.unit}
                                onChangeText={(v) => updateItem(entry.tempId, item.tempId, { unit: v })}
                              />
                            </View>
                            <View style={{ flex: 1.4 }}>
                              <Text style={[styles.fieldLabel, item.isPriceMissing && { color: '#fbbf24' }]}>
                                Price (₨)
                              </Text>
                              {item.isBundledInGroup && entry.bundleTotalPrice ? (
                                <View style={styles.bundledBox}>
                                  <Text style={{ color: '#a5b4fc', fontSize: 11, fontWeight: '700' }}>
                                    In Bill ₨{entry.bundleTotalPrice}
                                  </Text>
                                </View>
                              ) : (
                                <TextInput
                                  style={[styles.input, item.isPriceMissing && styles.priceInputMissing]}
                                  value={item.isPriceMissing && item.totalPrice === 0 ? '' : String(item.totalPrice)}
                                  onChangeText={(raw) => {
                                    const val = parseFloat(raw);
                                    const missing = raw === '' || Number.isNaN(val) || val <= 0;
                                    updateItem(entry.tempId, item.tempId, {
                                      totalPrice: missing ? 0 : val,
                                      isPriceMissing: missing,
                                    });
                                  }}
                                  placeholder="Missing"
                                  placeholderTextColor="#fbbf24"
                                  keyboardType="numeric"
                                />
                              )}
                            </View>
                          </View>

                          {item.isPriceMissing && item.suggestedPrice > 0 && (
                            <TouchableOpacity
                              style={styles.catalogSuggestBtn}
                              onPress={() =>
                                updateItem(entry.tempId, item.tempId, {
                                  totalPrice: item.suggestedPrice,
                                  isPriceMissing: false,
                                })
                              }
                            >
                              <Package size={12} color="#fbbf24" />
                              <Text style={styles.catalogSuggestText}>
                                {t.useCatalog}: ₨{item.suggestedPrice}
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      ))}

                      <TouchableOpacity onPress={() => addItemToEntry(entry.tempId)} style={styles.addSubItemBtn}>
                        <Plus size={14} color="#818cf8" />
                        <Text style={{ color: '#818cf8', fontSize: 11, fontWeight: '800' }}>Add Item</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Bottom Sticky Save Bar */}
      {hasScanned && entries.length > 0 && (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.commitBtn, (committing || selectedEntries.length === 0) && { opacity: 0.4 }]}
            disabled={committing || selectedEntries.length === 0}
            onPress={handleCommit}
          >
            <LinearGradient colors={['#10b981', '#059669']} style={styles.commitBtnGrad}>
              {committing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <CheckCircle2 size={20} color="#fff" />
                  <Text style={styles.commitBtnText}>
                    {t.saveBtn} ({selectedEntries.length})
                  </Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}

      {/* Live Camera Modal */}
      <Modal visible={cameraModalVisible} animationType="slide" onRequestClose={() => setCameraModalVisible(false)}>
        <View style={styles.cameraContainer}>
          <CameraView
            ref={cameraRef}
            style={{ flex: 1 }}
            facing="back"
            enableTorch={torchOn}
          />
          <View style={styles.cameraTopOverlay}>
            <TouchableOpacity style={styles.camIconBtn} onPress={() => setCameraModalVisible(false)}>
              <X size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>
              Pages: {images.length}/5
            </Text>
            <TouchableOpacity style={styles.camIconBtn} onPress={() => setTorchOn((v) => !v)}>
              {torchOn ? <Zap size={22} color="#fbbf24" /> : <ZapOff size={22} color="#fff" />}
            </TouchableOpacity>
          </View>

          <View style={styles.cameraBottomOverlay}>
            <TouchableOpacity style={styles.shutterBtn} onPress={captureFromCamera} disabled={takingPhoto}>
              {takingPhoto ? <ActivityIndicator color="#000" /> : <View style={styles.shutterInner} />}
            </TouchableOpacity>
            {images.length > 0 && (
              <TouchableOpacity
                style={styles.doneCamBtn}
                onPress={() => setCameraModalVisible(false)}
              >
                <Text style={{ color: '#000', fontWeight: '900', fontSize: 13 }}>Done ({images.length})</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>

      {/* Customer Picker Modal */}
      <Modal
        visible={custPickerTarget !== null}
        animationType="slide"
        transparent
        onRequestClose={() => {
          setCustPickerTarget(null);
          setPendingPhotoSavePick(false);
          setCustSearch('');
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '80%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Customer</Text>
              <TouchableOpacity
                onPress={() => {
                  setCustPickerTarget(null);
                  setPendingPhotoSavePick(false);
                  setCustSearch('');
                }}
              >
                <X size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            <TextInput
              style={[styles.input, { marginBottom: 12 }]}
              value={custSearch}
              onChangeText={setCustSearch}
              placeholder="Search customer..."
              placeholderTextColor="rgba(255,255,255,0.3)"
            />

            <TouchableOpacity
              style={styles.custPickerRow}
              onPress={() => {
                if (custPickerTarget === 'global') {
                  setCustomerLockMode('auto');
                  setTargetCustomerId('');
                } else if (custPickerTarget === 'apply_all') {
                  setBulkTargetId('__NEW__');
                } else if (custPickerTarget) {
                  updateEntry(custPickerTarget, {
                    matchedCustomerId: null,
                    matchedCustomerName: null,
                    createNewCustomer: true,
                    customerMatchReason: 'New Customer',
                  });
                }
                setPendingPhotoSavePick(false);
                setCustPickerTarget(null);
                setCustSearch('');
              }}
            >
              <Text style={{ color: Colors.dark.amber, fontWeight: '800', fontSize: 14 }}>
                {custPickerTarget === 'global' ? `✨ ${t.autoDetect}` : `+ ${t.newCust}`}
              </Text>
            </TouchableOpacity>

            <FlatList
              data={rankSearchMatches(customers, custSearch, (c) => [c.name, c.phone])}
              keyExtractor={(c) => c.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.custPickerRow}
                  onPress={() => {
                    if (custPickerTarget === 'global') {
                      setCustomerLockMode('existing');
                      setTargetCustomerId(item.id);
                      if (pendingPhotoSavePick) {
                        setPendingPhotoSavePick(false);
                        setCustPickerTarget(null);
                        setCustSearch('');
                        runPhotoOnlySaveForCustomer(item.id, item.name);
                        return;
                      }
                    } else if (custPickerTarget === 'apply_all') {
                      applyCustomerToAllEntries({ existingCustomerId: item.id });
                    } else if (custPickerTarget) {
                      updateEntry(custPickerTarget, {
                        matchedCustomerId: item.id,
                        matchedCustomerName: item.name,
                        createNewCustomer: false,
                        customerMatchReason: 'Selected',
                      });
                    }
                    setCustPickerTarget(null);
                    setCustSearch('');
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{item.name}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>{item.phone}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0c0c14' },
  header: {
    paddingTop: 14,
    paddingBottom: 18,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  headerSub: { color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: '700' },
  langSwitch: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 10, padding: 3 },
  langBtn: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7 },
  langBtnActive: { backgroundColor: Colors.dark.amber },
  langText: { color: 'rgba(255,255,255,0.6)', fontSize: 10, fontWeight: '900' },
  langTextActive: { color: '#000' },
  scroll: { flex: 1, paddingHorizontal: 16, paddingTop: 14 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    marginBottom: 14,
  },
  apiWarningCard: {
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    marginBottom: 14,
  },
  apiWarningTitle: { color: '#fbbf24', fontWeight: '900', fontSize: 13 },
  apiWarningDesc: { color: 'rgba(255,255,255,0.75)', fontSize: 11, marginBottom: 8 },
  keyHeaderBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  keyHeaderBtnOk: {
    backgroundColor: 'rgba(16,185,129,0.14)',
    borderColor: 'rgba(16,185,129,0.35)',
  },
  keyHeaderBtnWarn: {
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderColor: 'rgba(245,158,11,0.45)',
  },
  saveKeyBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.dark.amber,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  saveKeyBtnText: { color: '#000', fontSize: 12, fontWeight: '900' },
  clearKeyBtn: {
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(244,63,94,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  clearKeyBtnText: { color: '#fb7185', fontSize: 12, fontWeight: '800' },
  captureBtnRow: { flexDirection: 'row', gap: 10 },
  captureBtnPrimary: {
    flex: 1,
    height: 50,
    borderRadius: 15,
    backgroundColor: Colors.dark.amber,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  captureBtnPrimaryText: { color: '#000', fontWeight: '900', fontSize: 13 },
  captureBtnSecondary: {
    flex: 1,
    height: 50,
    borderRadius: 15,
    backgroundColor: 'rgba(99,102,241,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.3)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  captureBtnSecondaryText: { color: '#a5b4fc', fontWeight: '800', fontSize: 13 },
  thumbBox: { width: 96, height: 110, borderRadius: 14, overflow: 'hidden', position: 'relative' },
  thumbImg: { width: '100%', height: '100%' },
  thumbBadge: { position: 'absolute', top: 5, left: 5, backgroundColor: 'rgba(0,0,0,0.75)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  thumbBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  thumbDelete: { position: 'absolute', top: 5, right: 5, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(244,63,94,0.9)', alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { fontSize: 10, color: 'rgba(255,255,255,0.5)', fontWeight: '800', textTransform: 'uppercase', marginBottom: 5 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    height: 42,
    paddingHorizontal: 12,
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  selectBox: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    height: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectBoxText: { color: '#fff', fontSize: 13, fontWeight: '700', flex: 1 },
  langPillRow: { flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' },
  hintChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)' },
  hintChipActive: { backgroundColor: '#6366f1' },
  hintChipText: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '700' },
  hintChipTextActive: { color: '#fff' },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  switchTitle: { color: '#fff', fontSize: 13, fontWeight: '800' },
  switchSub: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 2 },
  scanButton: { marginTop: 16, borderRadius: 16, overflow: 'hidden' },
  scanButtonGrad: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  scanButtonText: { color: '#fff', fontSize: 14, fontWeight: '900', textTransform: 'uppercase' },
  reviewHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionHeading: { color: '#fff', fontSize: 16, fontWeight: '900' },
  addManualChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(245,158,11,0.12)' },
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  kpiBox: { flex: 1, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  kpiBoxAmber: { backgroundColor: 'rgba(245,158,11,0.14)', borderColor: 'rgba(245,158,11,0.5)' },
  kpiLabel: { fontSize: 9, fontWeight: '800', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase' },
  kpiValue: { fontSize: 16, fontWeight: '900', color: '#fff', marginTop: 2 },
  summaryNotice: { backgroundColor: 'rgba(56,189,248,0.1)', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: 'rgba(56,189,248,0.25)', marginBottom: 12 },
  summaryNoticeTitle: { color: '#38bdf8', fontSize: 11, fontWeight: '800', marginBottom: 4 },
  summaryNoticeLine: { color: 'rgba(255,255,255,0.75)', fontSize: 11 },
  filterChipsRow: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  filterChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)' },
  filterChipActive: { backgroundColor: Colors.dark.amber },
  filterChipText: { color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: '800' },
  entryCard: { backgroundColor: '#15171c', borderRadius: 20, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  entryCardHighlight: { borderColor: '#fbbf24', borderWidth: 1.5 },
  entryTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  checkPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.1)' },
  checkPillOn: { backgroundColor: '#10b981' },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  warnBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(244,63,94,0.2)' },
  warnBadgeText: { color: '#fb7185', fontSize: 9, fontWeight: '900' },
  rawSnippet: { color: 'rgba(255,255,255,0.45)', fontSize: 11, fontStyle: 'italic', marginTop: 8 },
  paymentBox: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: 'rgba(16,185,129,0.1)' },
  itemBox: { padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  itemBoxMissing: { backgroundColor: 'rgba(245,158,11,0.14)', borderColor: '#fbbf24', borderWidth: 1.5 },
  missingPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fbbf24', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  missingPillText: { color: '#000', fontSize: 9, fontWeight: '900' },
  priceInputMissing: { borderColor: '#fbbf24', backgroundColor: 'rgba(245,158,11,0.2)', color: '#fef08a', fontWeight: '900' },
  bundledBox: { height: 42, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 12, backgroundColor: 'rgba(99,102,241,0.15)' },
  catalogSuggestBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(245,158,11,0.18)' },
  catalogSuggestText: { color: '#fbbf24', fontSize: 11, fontWeight: '800' },
  addSubItemBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 4 },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, backgroundColor: 'rgba(12,12,20,0.95)', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' },
  commitBtn: { borderRadius: 16, overflow: 'hidden' },
  commitBtnGrad: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  commitBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  cameraContainer: { flex: 1, backgroundColor: '#000' },
  cameraTopOverlay: { position: 'absolute', top: Platform.OS === 'ios' ? 54 : 30, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  camIconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  cameraBottomOverlay: { position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  shutterBtn: { width: 74, height: 74, borderRadius: 37, backgroundColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#fff' },
  doneCamBtn: { position: 'absolute', right: 24, backgroundColor: '#10b981', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#151718', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 34 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  custPickerRow: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  dupBanner: {
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 1,
    borderColor: '#fbbf24',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  dupBannerTitle: { color: '#fbbf24', fontSize: 12, fontWeight: '900', marginBottom: 4 },
  dupBannerText: { color: 'rgba(255,255,255,0.85)', fontSize: 11, marginTop: 2 },
  photoOnlyBtn: {
    marginTop: 10,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(56,189,248,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  photoOnlyBtnText: { color: '#7dd3fc', fontSize: 12, fontWeight: '800' },
  fallbackBanner: { borderRadius: 16, padding: 14, borderWidth: 1, marginBottom: 14 },
  fallbackBannerSaved: { backgroundColor: 'rgba(16,185,129,0.12)', borderColor: 'rgba(16,185,129,0.45)' },
  fallbackBannerDup: { backgroundColor: 'rgba(56,189,248,0.12)', borderColor: 'rgba(56,189,248,0.45)' },
  fallbackBannerWarn: { backgroundColor: 'rgba(245,158,11,0.14)', borderColor: 'rgba(245,158,11,0.45)' },
  fallbackBannerTitle: { color: '#fff', fontSize: 13, fontWeight: '800' },
  fallbackBannerSub: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 4 },
});
