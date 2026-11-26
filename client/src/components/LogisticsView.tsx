import React, { useState } from 'react';
import { QrCode, CheckCircle2, ArrowRight } from 'lucide-react';
import type { OrdenB2B } from '../types';
import { api } from '../lib/api';

interface Props {
  ordenes: OrdenB2B[];
  onRefresh: () => void;
  onOpenPassport: (hash: string) => void;
}

export const LogisticsView: React.FC<Props> = ({ ordenes, onRefresh, onOpenPassport }) => {
  const [tempRecepcion, setTempRecepcion] = useState<string>('3.1');
  const [lastResult, setLastResult] = useState<any>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const handleScan = async (orden: OrdenB2B, tipo: 'RECOGIDO_FRIO' | 'ENTREGADO_CHEF') => {
    setLoadingId(orden.id);
    setLastResult(null);
    try {
      const res = await api.scanLogistica({
        orden_id: orden.id,
        hash_lote: orden.hash_integridad,
        tipo_evento: tipo,
        temperatura_recepcion_c: tipo === 'ENTREGADO_CHEF' ? Number(tempRecepcion) : undefined
      });
      setLastResult(res);
      onRefresh();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">Temp. recepción (°C):</span>
        <input
          type="number"
          step="0.1"
          value={tempRecepcion}
          onChange={(e) => setTempRecepcion(e.target.value)}
          className="w-20 h-9 rounded-md border border-slate-300 px-2.5 text-sm font-semibold tabular-nums"
        />
      </div>

      {lastResult && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 space-y-1 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{lastResult.mensaje}</span>
          </div>
          {lastResult.liquidacion && (
            <div className="text-[11px] text-slate-600 pl-5 tabular-nums">
              Yape/Plin {lastResult.liquidacion.telefono_yape_plin}:{' '}
              <strong>S/ {lastResult.liquidacion.monto_pescador_soles.toFixed(2)}</strong>
            </div>
          )}
        </div>
      )}

      <div className="space-y-3">
        {ordenes.length === 0 ? (
          <div className="bg-white rounded-lg p-6 text-center border border-slate-200 text-xs text-slate-500">
            No hay envíos pendientes.
          </div>
        ) : (
          ordenes.map((o) => (
            <div key={o.id} className="bg-white rounded-lg border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] text-slate-500">{o.codigo_orden}</span>
                  <h3 className="font-bold text-sm text-slate-900">
                    {o.especie_nombre} ({o.cantidad_kg} kg)
                  </h3>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                    o.estado_escrow === 'LIBERADO_PESCADOR'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : o.estado_escrow === 'EN_RUTA'
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : o.estado_escrow === 'FONDOS_RETENIDOS'
                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  {o.estado_escrow}
                </span>
              </div>

              <div className="bg-slate-50 rounded-md p-2.5 text-xs space-y-1 border border-slate-100">
                <div className="flex items-center gap-1 font-semibold text-slate-800">
                  <span className="truncate">{o.caleta_nombre}</span>
                  <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">{o.restaurante_nombre}</span>
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {o.patron_nombre} ({o.telefono_liquidacion}) • S/ {o.monto_pescador_soles.toFixed(2)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {o.estado_escrow === 'FONDOS_RETENIDOS' && (
                  <button
                    type="button"
                    disabled={loadingId === o.id}
                    onClick={() => handleScan(o, 'RECOGIDO_FRIO')}
                    className="flex-1 h-10 rounded-md bg-slate-900 text-white font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Recoger
                  </button>
                )}

                {(o.estado_escrow === 'EN_RUTA' || o.estado_escrow === 'FONDOS_RETENIDOS') && (
                  <button
                    type="button"
                    disabled={loadingId === o.id}
                    onClick={() => handleScan(o, 'ENTREGADO_CHEF')}
                    className="flex-1 h-10 rounded-md bg-teal-700 text-white font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Entregar
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenPassport(o.hash_integridad)}
                  className="h-10 px-3 rounded-md border border-slate-300 text-slate-700 text-xs font-medium cursor-pointer"
                >
                  QR
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
