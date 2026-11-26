import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { LoteCaptura, PasaporteQRData } from '../types';
import { api } from '../lib/api';

interface Props {
  hash: string;
  lotes: LoteCaptura[];
  onSelectHash: (hash: string) => void;
}

export const PassportView: React.FC<Props> = ({ hash, lotes, onSelectHash }) => {
  const [data, setData] = useState<PasaporteQRData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const target = hash || lotes[0]?.hash_integridad;
    if (!target) return;
    setError(null);
    api
      .getPasaporte(target)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [hash, lotes]);

  return (
    <div className="space-y-4">
      <select
        value={hash || lotes[0]?.hash_integridad || ''}
        onChange={(e) => onSelectHash(e.target.value)}
        className="w-full h-10 rounded-md bg-white border border-slate-300 px-3 text-xs font-medium"
      >
        {lotes.map((l) => (
          <option key={l.id} value={l.hash_integridad}>
            {l.especie_nombre} — {l.embarcacion_nombre} ({l.estado})
          </option>
        ))}
      </select>

      {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">{error}</div>}

      {data && (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span
                className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded border ${
                  data.certificado_valido
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {data.certificado_valido ? 'CERTIFICADO VÁLIDO' : data.estado_lote}
              </span>
              <h2 className="text-base font-bold text-slate-900">{data.producto.especie}</h2>
              <p className="text-[11px] text-slate-500">{data.ods_alineado}</p>
            </div>
            <div className="p-1.5 border border-slate-200 rounded bg-white shrink-0">
              <QRCodeSVG value={`${window.location.origin}/?pasaporte=${data.hash_integridad}`} size={68} />
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-0.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Origen</div>
                <div className="font-bold text-slate-900">{data.origen.caleta}</div>
                <div className="text-[11px] text-slate-600">{data.origen.embarcacion}</div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-0.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Frío SANIPES</div>
                <div className="font-bold text-slate-900 tabular-nums">{data.cadena_frio.temperatura_recepcion}</div>
                <div className="text-[11px] text-teal-700">{data.cadena_frio.estado}</div>
              </div>
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs space-y-0.5">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Normativa PRODUCE</div>
              <div className="font-bold text-slate-900 tabular-nums">
                Talla: {data.producto.talla_promedio_cm} cm (mín. {data.producto.talla_minima_legal_cm} cm)
              </div>
              <div className="text-[11px] text-emerald-700">{data.producto.estado_veda}</div>
            </div>

            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-600 mb-2">
                Bitácora Inmutable (SHA-256)
              </h3>
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                {data.bitacora_sha256.map((ev) => (
                  <div key={ev.id} className="p-2.5 text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between font-semibold text-slate-800">
                      <span className="flex items-center gap-1">
                        {ev.tipo_evento.includes('BLOQUEADO') ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                        {ev.tipo_evento}
                      </span>
                      <span className="text-[10px] text-slate-400 font-normal tabular-nums">
                        {new Date(ev.registrado_en).toLocaleTimeString('es-PE')}
                      </span>
                    </div>
                    <p className="text-slate-600">{ev.detalle}</p>
                    <div className="font-mono text-[9px] text-slate-400 truncate">{ev.hash_actual}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
