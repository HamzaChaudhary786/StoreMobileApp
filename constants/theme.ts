import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#11181C',
    background: '#f8fafc',
    tint: '#f59e0b',
    icon: '#687076',
    tabIconDefault: '#687076',
    tabIconSelected: '#f59e0b',
    amber: '#f59e0b',
    rose: '#f43f5e',
    indigo: '#6366f1',
    emerald: '#10b981',
    surface: '#ffffff',
    border: 'rgba(15,23,42,0.1)',
  },
  dark: {
    text: '#ECEDEE',
    background: '#0c0c14',
    tint: '#f59e0b',
    icon: '#9BA1A6',
    tabIconDefault: '#9BA1A6',
    tabIconSelected: '#f59e0b',
    amber: '#f59e0b',
    rose: '#f43f5e',
    indigo: '#6366f1',
    emerald: '#10b981',
    surface: '#151722',
    border: 'rgba(255,255,255,0.08)',
  },
  gradients: {
    primary: ['#f59e0b', '#d97706'],
    rose: ['#f43f5e', '#e11d48'],
    indigo: ['#6366f1', '#4f46e5'],
    emerald: ['#10b981', '#059669'],
    surface: ['#1c1c24', '#0c0c14'],
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
