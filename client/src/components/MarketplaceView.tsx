import React, { useState } from 'react';
import { ShoppingCart, Clock, Thermometer, CheckCircle2, QrCode } from 'lucide-react';
import type { LoteCaptura, OrdenB2B } from '../types';
import type { AuthUser } from './LoginView';
import { api } from '../lib/api';

interface Props {
  lotes: LoteCaptura[];
  ordenes: OrdenB2B[];
  onRefresh: () => void;
  onOpenPassport: (hash: string) => void;
  readOnly?: boolean;
  currentUser?: AuthUser;
}

export const MarketplaceView: React.FC<Props> = ({
  lotes,
  ordenes,
  onRefresh,
  onOpenPassport,
  readOnly = false,
  currentUser
}) => {
  const [selectedLot, setSelectedLot] = useState<LoteCaptura | null>(null);
  const [cantidadKg, setCantidadKg] = useState<string>('15');
  const [restauranteNombre, setRestauranteNombre] = useState(
    currentUser?.rol === 'ROLE_RESTAURANT_BUYER' ? currentUser.nombre : 'Cebichería La Mar'
  );
  const [restauranteRuc, setRestauranteRuc] = useState(currentUser?.ruc || '20551234567');
  const [restauranteCorreo, setRestauranteCorreo] = useState(currentUser?.email || 'compras@lamar.pe');
  const [modoPago, setModoPago] = useState<'izipay' | 'instant'>('izipay');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [izipayModal, setIzipayModal] = useState<{ orden: OrdenB2B; formToken: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [caletaFilter, setCaletaFilter] = useState('ALL');
  const [especieFilter, setEspecieFilter] = useState('ALL');

  const availableLots = lotes.filter((l) => l.estado === 'VALIDADO' && l.peso_disponible_kg > 0);
  const uniqueCaletas = Array.from(new Set(availableLots.map((l) => l.caleta_nombre)));
  const uniqueEspecies = Array.from(new Set(availableLots.map((l) => l.especie_nombre)));

  const filteredLots = availableLots.filter((l) => {
    if (caletaFilter !== 'ALL' && l.caleta_nombre !== caletaFilter) return false;
    if (especieFilter !== 'ALL' && l.especie_nombre !== especieFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      l.especie_nombre.toLowerCase().includes(q) ||
      l.embarcacion_nombre.toLowerCase().includes(q) ||
      l.embarcacion_matricula.toLowerCase().includes(q) ||
      l.caleta_nombre.toLowerCase().includes(q)
    );
  });

  const totalAvailableKg = filteredLots.reduce((acc, l) => acc + l.peso_disponible_kg, 0);

  const openIzipayEmbeddedForm = async (orden: OrdenB2B) => {
    try {
      const data = await api.createIzipayPayment(orden.id);
      setIzipayModal({ orden, formToken: data.formToken });

      setTimeout(async () => {
        const KR = (window as any).KR;
        if (!KR) {
          alert('No se cargó el script Krypton de Izipay.');
          return;
        }
        await KR.setFormConfig({
          formToken: data.formToken,
          'kr-public-key': data.publicKey,
          'kr-language': 'es-ES'
        });
        await KR.attachForm('#izipay-form-container');
        KR.onSubmit(async (paymentData: any) => {
          try {
            const res = await api.validateIzipayPayment({
              krAnswer: paymentData.rawClientAnswer,
              krHash: paymentData.hash
            });
            setIzipayModal(null);
            onRefresh();
            setBanner(res.detalle || `Pago Izipay confirmado para ${orden.codigo_orden}.`);
          } catch (err: any) {
            alert(err.message);
          }
          return false;
        });
      }, 150);
    } catch (err: any) {
      setBanner(err.message);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLot) return;
    setSubmitting(true);
    try {
      const res = await api.createOrden({
        lote_id: selectedLot.id,
        cantidad_kg: Number(cantidadKg),
        restaurante_ruc: restauranteRuc,
        restaurante_nombre: restauranteNombre,
        restaurante_correo: restauranteCorreo,
        metodo_pago: 'Izipay (Yape / Tarjeta)',
        pago_inmediato: modoPago === 'instant'
      });
      setSelectedLot(null);
      onRefresh();
      if (modoPago === 'instant') {
        setBanner(`Orden ${res.orden.codigo_orden} confirmada en Escrow.`);
      } else {
        await openIzipayEmbeddedForm(res.orden);
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Mobile Metrics */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Lotes Filtrados</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums">{filteredLots.length}</div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Stock Disponible</div>
          <div className="text-lg font-bold text-teal-700 tabular-nums">{totalAvailableKg.toFixed(1)} kg</div>
        </div>
      </div>

      {/* Mobile Search & Filters */}
      <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
        <input
          type="text"
          placeholder="Buscar por embarcación, matrícula o especie..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
        />
        <div className="grid grid-cols-2 gap-2">
          <select
            value={caletaFilter}
            onChange={(e) => setCaletaFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-2 text-xs bg-white"
          >
            <option value="ALL">Todas las caletas</option>
            {uniqueCaletas.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={especieFilter}
            onChange={(e) => setEspecieFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-300 px-2 text-xs bg-white"
          >
            <option value="ALL">Todas las especies</option>
            {uniqueEspecies.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </div>
      </div>

      {banner && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 flex items-start gap-2 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{banner}</span>
        </div>
      )}

      {/* Single-Column Mobile Catalog */}
      <div className="space-y-3">
        {filteredLots.length === 0 ? (
          <div className="bg-white rounded-lg border border-slate-200 p-6 text-center text-xs text-slate-500">
            No se encontraron lotes con ese filtro.
          </div>
        ) : (
          filteredLots.map((lot) => (
          <div key={lot.id} className="bg-white rounded-lg border border-slate-200 p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900">{lot.especie_nombre}</h3>
                <p className="text-[11px] text-slate-500">
                  {lot.caleta_nombre} • {lot.embarcacion_nombre}
                </p>
              </div>
              {lot.descuento_frescura_pct > 0 ? (
                <span className="text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded">
                  -{lot.descuento_frescura_pct}%
                </span>
              ) : (
                <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded">
                  PRODUCE OK
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-600 pt-2 border-t border-slate-100 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Thermometer className="w-3.5 h-3.5 text-teal-600" /> {lot.temperatura_c} °C
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {lot.horas_transcurridas} h
              </span>
              <span className="font-semibold text-slate-800">
                {lot.peso_disponible_kg} kg disp.
              </span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div className="tabular-nums">
                {lot.descuento_frescura_pct > 0 && (
                  <span className="text-[10px] line-through text-slate-400 mr-1.5">
                    S/ {lot.precio_kg_soles.toFixed(2)}
                  </span>
                )}
                <span className="text-base font-bold text-slate-900">S/ {lot.precio_dinamico_soles.toFixed(2)}</span>
                <span className="text-[11px] text-slate-500">/kg</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenPassport(lot.hash_integridad)}
                  className="h-9 w-9 rounded-md border border-slate-300 flex items-center justify-center text-slate-600 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLot(lot);
                      setCantidadKg(String(Math.min(15, lot.peso_disponible_kg)));
                    }}
                    className="h-9 px-3.5 rounded-md bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" /> Comprar
                  </button>
                )}
              </div>
            </div>
          </div>
          ))
        )}
      </div>

      {/* Mobile Orders List (Hidden in Guest Read-Only Mode) */}
      {!readOnly && (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-slate-200">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">Mis Órdenes ({ordenes.length})</h3>
        </div>
        {ordenes.length === 0 ? (
          <p className="p-4 text-xs text-slate-500">Sin órdenes registradas.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {ordenes.map((o) => (
              <div key={o.id} className="p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-slate-900">{o.codigo_orden}</span>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      o.estado_escrow === 'LIBERADO_PESCADOR'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : o.estado_escrow === 'FONDOS_RETENIDOS'
                        ? 'bg-sky-50 text-sky-700 border-sky-200'
                        : o.estado_escrow === 'EN_RUTA'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {o.estado_escrow}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>
                    {o.especie_nombre} ({o.cantidad_kg} kg)
                  </span>
                  <span className="font-bold text-slate-900">S/ {o.monto_total_soles.toFixed(2)}</span>
                </div>
                {o.estado_escrow === 'PENDIENTE_PAGO' && (
                  <button
                    type="button"
                    onClick={() => openIzipayEmbeddedForm(o)}
                    className="w-full h-9 rounded-md bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Pagar con Izipay
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        </div>
      )}

      {/* Bottom-Sheet Checkout Modal */}
      {selectedLot && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end justify-center">
          <form
            onSubmit={handleCreateOrder}
            className="bg-white w-full max-w-[430px] rounded-t-xl p-5 space-y-3.5 border-t border-slate-200 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">Comprar {selectedLot.especie_nombre}</h3>
              <button type="button" onClick={() => setSelectedLot(null)} className="text-slate-400 text-sm cursor-pointer">
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Cantidad (kg)</label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max={selectedLot.peso_disponible_kg}
                  required
                  value={cantidadKg}
                  onChange={(e) => setCantidadKg(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm font-semibold tabular-nums"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Total</label>
                <div className="h-10 rounded-md bg-slate-50 border border-slate-200 px-3 flex items-center text-sm font-bold text-slate-900 tabular-nums">
                  S/ {(Number(cantidadKg || 0) * selectedLot.precio_dinamico_soles).toFixed(2)}
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Restaurante</label>
              <input
                type="text"
                required
                value={restauranteNombre}
                onChange={(e) => setRestauranteNombre(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">RUC</label>
                <input
                  type="text"
                  required
                  value={restauranteRuc}
                  onChange={(e) => setRestauranteRuc(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Correo</label>
                <input
                  type="email"
                  required
                  value={restauranteCorreo}
                  onChange={(e) => setRestauranteCorreo(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer font-semibold">
                <input type="radio" checked={modoPago === 'izipay'} onChange={() => setModoPago('izipay')} />
                <span>Pagar con Izipay (Yape / Tarjeta)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input type="radio" checked={modoPago === 'instant'} onChange={() => setModoPago('instant')} />
                <span>Simular pago Escrow inmediato</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-md bg-slate-900 text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Procesando...' : 'Confirmar Pedido'}
            </button>
          </form>
        </div>
      )}

      {/* Bottom-Sheet Izipay Form Modal */}
      {izipayModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end justify-center">
          <div className="bg-white w-full max-w-[430px] rounded-t-xl p-5 space-y-3 border-t border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500">Checkout Izipay</span>
                <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                  {izipayModal.orden.codigo_orden} — S/ {izipayModal.orden.monto_total_soles.toFixed(2)}
                </h3>
              </div>
              <button type="button" onClick={() => setIzipayModal(null)} className="text-slate-400 text-sm cursor-pointer">
                ✕
              </button>
            </div>
            <div id="izipay-form-container" className="min-h-[260px] flex flex-col justify-center">
              <div className="kr-embedded" kr-form-token={izipayModal.formToken} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
