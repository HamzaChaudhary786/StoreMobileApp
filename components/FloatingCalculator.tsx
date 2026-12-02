import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Calculator, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

const BUTTON_SIZE = 56;

function applyOp(a: number, b: number, op: string): number {
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return b === 0 ? NaN : a / b;
    default:
      return b;
  }
}

function formatNum(n: number): string {
  if (!Number.isFinite(n)) return 'Error';
  const rounded = Math.round(n * 100000) / 100000;
  return String(rounded);
}

export function FloatingCalculator() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [isOpen, setIsOpen] = useState(false);
  const [display, setDisplay] = useState('0');
  const [storedValue, setStoredValue] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<string | null>(null);
  const [overwriteNext, setOverwriteNext] = useState(false);

  const translateX = useSharedValue(Math.max(16, width - BUTTON_SIZE - 18));
  const translateY = useSharedValue(Math.max(80, height - insets.bottom - BUTTON_SIZE - 96));

  useEffect(() => {
    translateX.value = Math.min(Math.max(16, translateX.value), Math.max(16, width - BUTTON_SIZE - 16));
    translateY.value = Math.min(
      Math.max(insets.top + 16, translateY.value),
      Math.max(80, height - insets.bottom - BUTTON_SIZE - 80)
    );
  }, [width, height, insets.top, insets.bottom, translateX, translateY]);

  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      translateX.value = event.absoluteX - BUTTON_SIZE / 2;
      translateY.value = event.absoluteY - BUTTON_SIZE / 2;
    })
    .onEnd((event) => {
      let targetX = event.absoluteX - BUTTON_SIZE / 2;
      let targetY = event.absoluteY - BUTTON_SIZE / 2;

      targetX = Math.max(16, Math.min(targetX, width - BUTTON_SIZE - 16));
      targetY = Math.max(insets.top + 16, Math.min(targetY, height - insets.bottom - BUTTON_SIZE - 16));

      translateX.value = withSpring(targetX, { damping: 16 });
      translateY.value = withSpring(targetY, { damping: 16 });
    })
    .runOnJS(true);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }],
  }));

  const tapFeedback = () => {
    Haptics.selectionAsync().catch(() => {});
  };

  const handleNumber = (char: string) => {
    tapFeedback();
    if (display === 'Error') {
      setDisplay(char === '.' ? '0.' : char);
      setOverwriteNext(false);
      return;
    }
    if (overwriteNext) {
      setDisplay(char === '.' ? '0.' : char);
      setOverwriteNext(false);
      return;
    }
    if (char === '.' && display.includes('.')) return;
    if (display === '0' && char !== '.') {
      setDisplay(char);
    } else {
      setDisplay(display + char);
    }
  };

  const handleOperator = (op: string) => {
    tapFeedback();
    const current = parseFloat(display);
    if (Number.isNaN(current)) return;

    if (storedValue !== null && pendingOp && !overwriteNext) {
      const res = applyOp(storedValue, current, pendingOp);
      if (!Number.isFinite(res)) {
        setDisplay('Error');
        setStoredValue(null);
        setPendingOp(null);
        return;
      }
      setStoredValue(res);
      setDisplay(formatNum(res));
    } else {
      setStoredValue(current);
    }
    setPendingOp(op);
    setOverwriteNext(true);
  };

  const handleEqual = () => {
    tapFeedback();
    if (storedValue === null || !pendingOp) return;
    const current = parseFloat(display);
    if (Number.isNaN(current)) return;
    const res = applyOp(storedValue, current, pendingOp);
    setDisplay(formatNum(res));
    setStoredValue(null);
    setPendingOp(null);
    setOverwriteNext(true);
  };

  const handlePercent = () => {
    tapFeedback();
    const current = parseFloat(display);
    if (Number.isNaN(current)) return;
    const val = storedValue !== null ? (storedValue * current) / 100 : current / 100;
    setDisplay(formatNum(val));
  };

  const handleClear = () => {
    tapFeedback();
    setDisplay('0');
    setStoredValue(null);
    setPendingOp(null);
    setOverwriteNext(false);
  };

  const handleDelete = () => {
    tapFeedback();
    if (overwriteNext || display === 'Error') {
      setDisplay('0');
      setOverwriteNext(false);
      return;
    }
    setDisplay((prev) => (prev.length > 1 ? prev.slice(0, -1) : '0'));
  };

  const opSymbol = pendingOp === '*' ? '×' : pendingOp === '/' ? '÷' : pendingOp || '';

  return (
    <>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={[styles.floatingButtonContainer, animatedStyle]}>
          <TouchableOpacity
            style={styles.floatingButton}
            onPress={() => {
              tapFeedback();
              setIsOpen(true);
            }}
            activeOpacity={0.85}
            accessibilityLabel="Open calculator"
          >
            <Calculator size={25} color="#0a0a0f" />
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>

      <Modal visible={isOpen} transparent animationType="fade" onRequestClose={() => setIsOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.calculatorContainer}>
            <View style={styles.header}>
              <View style={styles.headerTitle}>
                <Calculator size={18} color="#fbbf24" />
                <Text style={styles.headerText}>Quick Calculator</Text>
              </View>
              <TouchableOpacity onPress={() => setIsOpen(false)} style={styles.closeBtn}>
                <X size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <View style={styles.displayContainer}>
              <Text style={styles.equationText} numberOfLines={1}>
                {storedValue !== null ? `${formatNum(storedValue)} ${opSymbol}` : ''}
              </Text>
              <Text style={styles.displayText} numberOfLines={1} adjustsFontSizeToFit>
                {display}
              </Text>
            </View>

            <View style={styles.buttonRow}>
              <TouchableOpacity style={[styles.calcBtn, styles.btnDanger]} onPress={handleClear}>
                <Text style={styles.btnTextDanger}>AC</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.calcBtn, styles.btnMuted]} onPress={handleDelete}>
                <Text style={styles.btnTextLight}>DEL</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.calcBtn, styles.btnMuted]} onPress={handlePercent}>
                <Text style={styles.btnTextLight}>%</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.calcBtn, styles.btnOp]} onPress={() => handleOperator('/')}>
                <Text style={styles.btnTextOp}>÷</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.buttonRow}>
              {['7', '8', '9'].map((d) => (
                <TouchableOpacity key={d} style={[styles.calcBtn, styles.btnDigit]} onPress={() => handleNumber(d)}>
                  <Text style={styles.btnTextLight}>{d}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.calcBtn, styles.btnOp]} onPress={() => handleOperator('*')}>
                <Text style={styles.btnTextOp}>×</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.buttonRow}>
              {['4', '5', '6'].map((d) => (
                <TouchableOpacity key={d} style={[styles.calcBtn, styles.btnDigit]} onPress={() => handleNumber(d)}>
                  <Text style={styles.btnTextLight}>{d}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.calcBtn, styles.btnOp]} onPress={() => handleOperator('-')}>
                <Text style={styles.btnTextOp}>-</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.buttonRow}>
              {['1', '2', '3'].map((d) => (
                <TouchableOpacity key={d} style={[styles.calcBtn, styles.btnDigit]} onPress={() => handleNumber(d)}>
                  <Text style={styles.btnTextLight}>{d}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.calcBtn, styles.btnOp]} onPress={() => handleOperator('+')}>
                <Text style={styles.btnTextOp}>+</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={[styles.calcBtn, styles.btnDigit, { flex: 2, aspectRatio: undefined }]}
                onPress={() => handleNumber('0')}
              >
                <Text style={styles.btnTextLight}>0</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.calcBtn, styles.btnDigit]} onPress={() => handleNumber('.')}>
                <Text style={styles.btnTextLight}>.</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.calcBtn, styles.btnPrimary]} onPress={handleEqual}>
                <Text style={styles.btnTextDark}>=</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  floatingButtonContainer: {
    position: 'absolute',
    zIndex: 9999,
  },
  floatingButton: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    backgroundColor: '#f59e0b',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#f59e0b',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  calculatorContainer: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#131420',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  headerTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#fff',
  },
  closeBtn: {
    padding: 4,
  },
  displayContainer: {
    backgroundColor: '#0c0c14',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    alignItems: 'flex-end',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  equationText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.45)',
    marginBottom: 4,
    height: 18,
  },
  displayText: {
    fontSize: 38,
    fontWeight: '900',
    color: '#fff',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  calcBtn: {
    flex: 1,
    aspectRatio: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
  },
  btnDigit: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  btnMuted: {
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  btnDanger: {
    backgroundColor: 'rgba(244,63,94,0.16)',
  },
  btnOp: {
    backgroundColor: 'rgba(245,158,11,0.16)',
  },
  btnPrimary: {
    backgroundColor: '#f59e0b',
  },
  btnTextDark: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0a0a0f',
  },
  btnTextLight: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  btnTextDanger: {
    fontSize: 17,
    fontWeight: '800',
    color: '#fb7185',
  },
  btnTextOp: {
    fontSize: 22,
    fontWeight: '800',
    color: '#fbbf24',
  },
});
