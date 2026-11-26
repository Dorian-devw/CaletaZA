import type {
  Caleta,
  Embarcacion,
  EspecieNormativa,
  LoteCaptura,
  OrdenB2B,
  CulqiWebhookLog,
  PasaporteQRData
} from '../types';

const BASE = '/api/v1';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Error ${res.status}`);
  }
  return data;
}

export const api = {
  login: (email: string, password: string) =>
    request<{
      ok: boolean;
      token: string;
      user: { id: string; email: string; nombre: string; rol: string; etiqueta: string; ruc?: string | null };
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),

  register: (body: { email: string; password: string; nombre: string; rol: string; ruc?: string }) =>
    request<{
      ok: boolean;
      token: string;
      user: { id: string; email: string; nombre: string; rol: string; etiqueta: string; ruc?: string | null };
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body)
    }),

  getMetadata: () =>
    request<{ caletas: Caleta[]; embarcaciones: Embarcacion[]; especies: EspecieNormativa[] }>('/catalog/metadata'),

  updateEspecieNormativa: (id: number, body: { en_veda?: boolean; talla_minima_cm?: number; resolucion_ministerial?: string }) =>
    request<{ ok: boolean; especie: EspecieNormativa }>(`/normativa/especies/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    }),

  getLotes: (estado?: string) =>
    request<{ lotes: LoteCaptura[] }>(estado ? `/lotes?estado=${encodeURIComponent(estado)}` : '/lotes'),

  syncLotes: (operador_id: string, lotes: any[]) =>
    request<{ ok: boolean; synced_count: number; results: any[] }>('/lotes/sync', {
      method: 'POST',
      body: JSON.stringify({ operador_id, lotes })
    }),

  createOrden: (body: {
    lote_id: string;
    cantidad_kg: number;
    restaurante_ruc: string;
    restaurante_nombre: string;
    restaurante_correo: string;
    metodo_pago: string;
    pago_inmediato: boolean;
  }) =>
    request<{ ok: boolean; orden: OrdenB2B }>('/ordenes', {
      method: 'POST',
      body: JSON.stringify(body)
    }),

  getOrdenes: () => request<{ ordenes: OrdenB2B[] }>('/ordenes'),

  scanLogistica: (body: {
    orden_id: string;
    hash_lote?: string;
    tipo_evento: 'RECOGIDO_FRIO' | 'ENTREGADO_CHEF';
    temperatura_recepcion_c?: number;
  }) =>
    request<any>('/logistica/escanear', {
      method: 'POST',
      body: JSON.stringify(body)
    }),

  getPasaporte: (hash: string) => request<PasaporteQRData>(`/public/pasaporte/${encodeURIComponent(hash)}`),

  getIzipayStatus: () =>
    request<{ configured: boolean; mode: 'TEST' | 'PROD'; ipn_path: string }>('/izipay/status'),

  getIzipayWebhookLogs: () => request<{ logs: CulqiWebhookLog[] }>('/webhooks/izipay/logs'),

  createIzipayPayment: (orden_id: string) =>
    request<{ ok: boolean; formToken: string; publicKey: string; codigo_orden: string }>('/izipay/create-payment', {
      method: 'POST',
      body: JSON.stringify({ orden_id })
    }),

  validateIzipayPayment: (body: { krAnswer: string; krHash: string }) =>
    request<any>('/izipay/validate-payment', {
      method: 'POST',
      body: JSON.stringify(body)
    })
};
