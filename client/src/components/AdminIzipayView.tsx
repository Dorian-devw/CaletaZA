import React, { useEffect, useState } from 'react';
import { Copy, Check, CheckCircle2 } from 'lucide-react';
import type { CulqiWebhookLog, EspecieNormativa } from '../types';
import { api } from '../lib/api';

interface Props {
  especies: EspecieNormativa[];
  onRefresh: () => void;
}

export const AdminIzipayView: React.FC<Props> = ({ especies, onRefresh }) => {
  const [logs, setLogs] = useState<CulqiWebhookLog[]>([]);
  const [status, setStatus] = useState<{ configured: boolean; mode: 'TEST' | 'PROD'; ipn_path: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const ipnUrl = `${window.location.origin}${status?.ipn_path || '/api/v1/webhooks/izipay'}`;

  useEffect(() => {
    Promise.all([api.getIzipayStatus(), api.getIzipayWebhookLogs()])
      .then(([st, lgs]) => {
        setStatus(st);
        setLogs(lgs.logs);
      })
      .catch(() => {});
  }, []);

  const handleToggleVeda = async (sp: EspecieNormativa) => {
    await api.updateEspecieNormativa(sp.id, { en_veda: sp.en_veda === 0 });
    onRefresh();
  };

  const copyUrl = () => {
    navigator.clipboard.writeText(ipnUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Pasarela Izipay</h2>
            <p className="text-[11px] text-slate-500">Configuración en servidor (.env)</p>
          </div>
          {status?.configured && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" /> {status.mode}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <code className="flex-1 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-[11px] font-mono text-slate-700 truncate">
            {ipnUrl}
          </code>
          <button
            type="button"
            onClick={copyUrl}
            className="px-2.5 py-1.5 rounded bg-slate-900 text-white text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* PRODUCE Normativa */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">Vedas PRODUCE</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {especies.map((sp) => (
            <div key={sp.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-xs text-slate-900">{sp.nombre_comun}</div>
                <div className="text-[11px] text-slate-500 tabular-nums">Mín. {sp.talla_minima_cm} cm</div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleVeda(sp)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                  sp.en_veda === 1
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {sp.en_veda === 1 ? 'En Veda' : 'Habilitada'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Izipay Logs */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">Transacciones Izipay</h3>
          <span className="text-[11px] text-slate-400 tabular-nums">{logs.length}</span>
        </div>
        {logs.length === 0 ? (
          <p className="p-4 text-xs text-slate-500">Sin transacciones aún.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.slice(0, 10).map((l) => (
              <div key={l.id} className="p-3 text-xs space-y-0.5">
                <div className="flex items-center justify-between font-semibold">
                  <span className="font-mono text-slate-900">{l.evento}</span>
                  <span className="text-[10px] text-emerald-700">{l.estado}</span>
                </div>
                <div className="text-[11px] text-slate-600">{l.detalle}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
