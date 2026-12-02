export function formatPkr(amount: number | null | undefined): string {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return '₨0';
  return `₨${Math.round(n).toLocaleString('en-PK')}`;
}

export function parseSmartQuantity(input: string, unitPrice: number): number | null {
  const str = String(input || '').toLowerCase().trim();
  if (!str) return null;

  const priceMatch =
    str.match(/^(\d+(?:\.\d+)?)\s*(?:rs|rupees|rp|rupaye)$/i) ||
    str.match(/^(?:rs|rupees)\s*(\d+(?:\.\d+)?)$/i);
  if (priceMatch) {
    const amount = parseFloat(priceMatch[1] || '0');
    return unitPrice > 0 ? Number((amount / unitPrice).toFixed(4)) : 0;
  }

  if (['half kg', 'half kilo', 'aadha kilo', 'aadha', 'half', '1/2'].includes(str)) return 0.5;
  if (['quarter', 'quarter kg', 'pao', 'paa', '1/4'].includes(str)) return 0.25;
  if (['three quarter', 'pauna', 'pona', '3/4'].includes(str)) return 0.75;
  if (['sawa kg', 'sawa'].includes(str)) return 1.25;
  if (['dedh kg', 'dedh'].includes(str)) return 1.5;
  if (['dhayi kg', 'dhayi', 'dhai', 'adhai'].includes(str)) return 2.5;

  const gramMatch = str.match(/^(\d+(?:\.\d+)?)\s*(?:g|gram|grams|ml)$/i);
  if (gramMatch) return Number((parseFloat(gramMatch[1]!) / 1000).toFixed(4));

  const kgMatch = str.match(/^(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilos|kgm|ltr|l|liter|litre)$/i);
  if (kgMatch) return parseFloat(kgMatch[1]!);

  const num = parseFloat(str);
  return Number.isNaN(num) ? null : num;
}

export function normalizePhoneForWhatsApp(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('03') && digits.length === 11) return `92${digits.slice(1)}`;
  if (digits.startsWith('3') && digits.length === 10) return `92${digits}`;
  if (digits.startsWith('00')) return digits.slice(2);
  return digits;
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const num = normalizePhoneForWhatsApp(phone);
  const encoded = encodeURIComponent(text);
  return num ? `https://wa.me/${num}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildLocalDayBounds(dateObj: Date): { startDate: string; endDate: string } {
  const start = new Date(dateObj);
  start.setHours(0, 0, 0, 0);
  const end = new Date(dateObj);
  end.setHours(23, 59, 59, 999);
  return {
    startDate: start.toISOString(),
    endDate: end.toISOString(),
  };
}
