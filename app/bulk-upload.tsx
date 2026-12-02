import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronLeft, Upload, FileSpreadsheet, Info, Download } from 'lucide-react-native';
import { api } from '../lib/api';
import { MOBILE_QUERY_KEYS } from '../lib/queryClient';

const SAMPLE_CSV =
  'name,sku,buyPrice,salePrice,stock,unit,minStockLevel,categoryName\n' +
  'Tapal Danedar 900g,TAPAL900,1450,1580,25,pcs,5,Beverages\n' +
  'Basmati Rice Super,RICE01,320,360,100,kg,15,Grains\n' +
  'Dalda Cooking Oil 1L,DALDA1L,520,560,40,liter,8,Grocery\n';

export default function BulkUploadScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploading, setUploading] = useState(false);

  const pickCsvFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'text/csv',
          'text/comma-separated-values',
          'application/csv',
          'application/vnd.ms-excel',
          'text/plain',
          '*/*',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (!asset.name?.toLowerCase().endsWith('.csv') && !asset.mimeType?.includes('csv')) {
        Alert.alert('Check File', 'Please make sure the selected file is a valid .csv spreadsheet.');
      }
      setSelectedFile(asset);
    } catch {
      Alert.alert('Error', 'Unable to open file picker');
    }
  };

  const handleShareSampleCsv = async () => {
    try {
      const targetUri = `${FileSystem.cacheDirectory}store_sample_products.csv`;
      await FileSystem.writeAsStringAsync(targetUri, SAMPLE_CSV, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(targetUri, {
          mimeType: 'text/csv',
          dialogTitle: 'Sample Products CSV Template',
        });
      } else {
        Alert.alert('Saved', `Sample template created at ${targetUri}`);
      }
    } catch {
      Alert.alert('Error', 'Failed to create sample CSV template');
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', {
        uri: selectedFile.uri,
        name: selectedFile.name || 'products.csv',
        type: selectedFile.mimeType || 'text/csv',
      } as any);

      const res = await api.post('/products/bulk-upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.categories });
      queryClient.invalidateQueries({ queryKey: MOBILE_QUERY_KEYS.stats });

      Alert.alert('Import Complete', res.data?.message || 'Products imported successfully!');
      setSelectedFile(null);
      router.back();
    } catch (error: any) {
      Alert.alert('Upload Failed', error?.response?.data?.message || 'Could not parse CSV file');
    } finally {
      setUploading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>Bulk CSV Import</Text>
          <Text style={styles.headerSubtitle}>Fast catalog onboarding</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <TouchableOpacity style={styles.uploadArea} onPress={pickCsvFile} activeOpacity={0.8}>
            <View style={styles.iconCircle}>
              <FileSpreadsheet size={34} color="#f59e0b" />
            </View>
            <Text style={styles.uploadTitle}>
              {selectedFile ? selectedFile.name : 'Tap to Choose CSV File'}
            </Text>
            <Text style={styles.uploadSubtitle}>
              {selectedFile?.size
                ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB ready to upload`
                : 'Supports .csv exported from Excel or Google Sheets'}
            </Text>
            <View style={styles.selectBtn}>
              <Text style={styles.selectBtnText}>{selectedFile ? 'Change File' : 'Browse Files'}</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.guideBox}>
            <View style={styles.guideHeader}>
              <Text style={styles.guideTitle}>Required CSV Columns</Text>
              <TouchableOpacity style={styles.sampleBtn} onPress={handleShareSampleCsv}>
                <Download size={13} color="#fbbf24" />
                <Text style={styles.sampleBtnText}>Sample CSV</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.guideText}>
              name, sku, buyPrice, salePrice, stock, unit, minStockLevel, categoryName
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.uploadBtn, (!selectedFile || uploading) && styles.disabledBtn]}
            disabled={!selectedFile || uploading}
            onPress={handleUpload}
          >
            {uploading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Upload size={19} color="#fff" />
                <Text style={styles.uploadBtnText}>Upload & Import</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.infoCard}>
          <Info size={18} color="#fbbf24" />
          <Text style={styles.infoText}>
            Missing categories in the CSV are created automatically, and existing SKUs update without duplicating items.
          </Text>
        </View>
      </ScrollView>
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
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  headerTitleContainer: { flex: 1 },
  headerTitle: { fontSize: 21, fontWeight: '900', color: '#fff' },
  headerSubtitle: { fontSize: 11, color: 'rgba(255,255,255,0.5)', fontWeight: '700', marginTop: 2 },
  content: { padding: 18, paddingBottom: 40 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  uploadArea: {
    alignItems: 'center',
    width: '100%',
    paddingVertical: 24,
    paddingHorizontal: 14,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.1)',
    borderStyle: 'dashed',
    borderRadius: 20,
    marginBottom: 20,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(245,158,11,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  uploadTitle: { fontSize: 16, fontWeight: '800', color: '#fff', textAlign: 'center' },
  uploadSubtitle: { fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 4, marginBottom: 16, textAlign: 'center' },
  selectBtn: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  selectBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  guideBox: {
    width: '100%',
    backgroundColor: 'rgba(99,102,241,0.08)',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.2)',
    marginBottom: 20,
  },
  guideHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  guideTitle: { fontSize: 11, fontWeight: '900', color: '#818cf8', textTransform: 'uppercase' },
  sampleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245,158,11,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  sampleBtnText: { color: '#fbbf24', fontSize: 11, fontWeight: '800' },
  guideText: { fontSize: 12, color: 'rgba(255,255,255,0.75)', lineHeight: 19, fontWeight: '600' },
  uploadBtn: {
    width: '100%',
    height: 54,
    borderRadius: 16,
    backgroundColor: '#6366f1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  disabledBtn: { opacity: 0.45 },
  uploadBtnText: { color: '#fff', fontSize: 15, fontWeight: '900', textTransform: 'uppercase' },
  infoCard: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    padding: 14,
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.18)',
  },
  infoText: { flex: 1, fontSize: 12, color: 'rgba(255,255,255,0.75)', lineHeight: 18 },
});
