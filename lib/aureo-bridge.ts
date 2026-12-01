/**
 * Puente oficial APCR CRM -> Aureo Contable CR (https://aureo.gazestudio.dev/facturar).
 * Centraliza los datos del emisor fiscal vigente (desde 1 dic 2026: José Rolando Fallas Elizondo)
 * y codifica proformas completas en formato crmDraft Base64URL para facturación v4.4 en 1 clic.
 */

export const APCR_EMISOR = {
  name: 'JOSE ROLANDO FALLAS ELIZONDO',
  businessName: 'ALFOMBRAS PERSONALIZADAS DE COSTA RICA',
  id: '1-1145-0993',
  activity: '1393.0',
  email: 'ventas@apcr.online',
  phone: '6063-8062',
  address: '',
} as const;

export const AUREO_APP_BASE_URL = 'https://aureo.gazestudio.dev';
export const APCR_DEFAULT_CABYS = '2729000000000';

export interface ApcrBridgeItem {
  productCode?: string;
  productName?: string;
  width?: number;
  height?: number;
  quantity?: number;
  description?: string;
  unitPrice?: number;
  total?: number;
  hasRubberBorder?: boolean;
  backgroundColor?: string;
}

export interface ApcrBridgeClient {
  company_name?: string;
  contact_name?: string;
  name?: string;
  cedula?: string;
  idNumber?: string;
  email?: string;
  phone?: string;
  activity_code?: string;
  activityCode?: string;
  province?: string;
  canton?: string;
  district?: string;
  neighborhood?: string;
}

export interface ApcrBridgeProformaInput {
  proformaNumber?: string;
  paymentMethodLabel?: string;
  taxRatePct?: number;
  client?: ApcrBridgeClient | null;
  items?: ApcrBridgeItem[];
}

function mapPaymentMethodCode(label?: string): '01' | '02' | '04' | '06' {
  const norm = String(label ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (norm.includes('sinpe')) return '06';
  if (norm.includes('tarjeta')) return '02';
  if (norm.includes('efectivo')) return '01';
  if (norm.includes('transfer') || norm.includes('deposito')) return '04';
  return '06';
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function buildLineDescription(item: ApcrBridgeItem): string {
  const base = (item.description || item.productName || 'Alfombra personalizada APCR').trim();
  const dims = item.width && item.height ? ` (${item.width}x${item.height}cm)` : '';
  const color = item.backgroundColor ? ` · Color ${item.backgroundColor}` : '';
  const border = item.hasRubberBorder === true ? ' · Con borde hule' : item.hasRubberBorder === false ? ' · Sin borde' : '';
  const full = `${base}${base.toLowerCase().includes('cm') ? '' : dims}${color}${border}`;
  return full.slice(0, 195);
}

export function buildAureoFacturarUrl(input: ApcrBridgeProformaInput): string {
  const c = input.client ?? {};
  const address = [c.province, c.canton, c.district, c.neighborhood]
    .map((x) => String(x ?? '').trim())
    .filter(Boolean)
    .join(', ');

  const taxRate = typeof input.taxRatePct === 'number' && Number.isFinite(input.taxRatePct) ? input.taxRatePct : 13;
  const rawItems = Array.isArray(input.items) ? input.items : [];
  const lines = rawItems
    .map((item) => {
      const qty = Math.max(0.001, Number(item.quantity) || 1);
      const unitPrice = Number.isFinite(Number(item.unitPrice)) && Number(item.unitPrice) > 0
        ? Number(item.unitPrice)
        : Number(item.total) > 0
          ? Number(item.total) / qty
          : 0;
      const sku = item.productCode
        ? `${item.productCode}${item.width && item.height ? `-${item.width}X${item.height}` : ''}`
        : undefined;
      return {
        sku,
        cabysCode: APCR_DEFAULT_CABYS,
        description: buildLineDescription(item),
        quantity: qty,
        unitMeasure: 'Unid',
        unitPrice: Math.round(unitPrice * 100) / 100,
        taxRate,
      };
    })
    .filter((l) => l.description.length > 0);

  const payload = {
    version: 1 as const,
    source: 'apcr-crm',
    proformaNumber: String(input.proformaNumber ?? '').trim(),
    emitterTaxId: APCR_EMISOR.id.replace(/\D/g, ''),
    activityCode: APCR_EMISOR.activity,
    currencyCode: 'CRC' as const,
    conditionSale: '01',
    paymentMethod: mapPaymentMethodCode(input.paymentMethodLabel),
    receiver: {
      taxId: String(c.cedula || c.idNumber || '').replace(/[^0-9A-Za-z]/g, ''),
      name: String(c.company_name || c.contact_name || c.name || '').trim(),
      email: String(c.email || '').trim(),
      phone: String(c.phone || '').trim(),
      activityCode: String(c.activity_code || c.activityCode || '').trim(),
      address,
    },
    lines,
  };

  const encoded = toBase64Url(JSON.stringify(payload));
  return `${AUREO_APP_BASE_URL}/facturar?crmSource=apcr&crmDraft=${encodeURIComponent(encoded)}`;
}

export function openProformaInAureo(input: ApcrBridgeProformaInput): void {
  if (!input.items || input.items.length === 0) {
    alert('Agregá al menos un producto a la cotización antes de enviarla a Aureo.');
    return;
  }
  const url = buildAureoFacturarUrl(input);
  window.open(url, '_blank', 'noopener,noreferrer');
}
