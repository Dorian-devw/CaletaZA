import React, { useEffect, useState } from 'react';
import { Wifi, WifiOff, RefreshCw, CheckCircle2, AlertTriangle, QrCode, Sun, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Caleta, Embarcacion, EspecieNormativa, LoteCaptura, OfflinePendingLot } from '../types';
import { api } from '../lib/api';
import { getPendingOfflineLots, removeOfflineLot, saveOfflineLot } from '../lib/indexedDb';

interface Props {
  caletas: Caleta[];
  embarcaciones: Embarcacion[];
  especies: EspecieNormativa[];
  lotes: LoteCaptura[];
  onRefresh: () => void;
  onOpenPassport: (hash: string) => void;
}

export const DockOperatorView: React.FC<Props> = ({
  caletas,
  embarcaciones,
  especies,
  lotes,
  onRefresh,
  onOpenPassport
}) => {
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [sunlightMode, setSunlightMode] = useState<boolean>(false);
  const [pendingLots, setPendingLots] = useState<OfflinePendingLot[]>([]);
  const [syncing, setSyncing] = useState(false);

  const [caletaId, setCaletaId] = useState<string>('');
  const [embarcacionId, setEmbarcacionId] = useState<string>('');
  const [vesselFilter, setVesselFilter] = useState<string>('');
  const [especieId, setEspecieId] = useState<number>(1);
  const [pesoKg, setPesoKg] = useState<string>('45.5');
  const [tallaCm, setTallaCm] = useState<string>('54.0');
  const [tempC, setTempC] = useState<string>('2.5');
  const [artePesca, setArtePesca] = useState<string>('Pinta / Anzuelo');
  const [precioKg, setPrecioKg] = useState<string>('8.50');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [qrModalLot, setQrModalLot] = useState<{
    hash: string;
    especie: string;
    embarcacion: string;
    caleta: string;
    peso: number;
  } | null>(null);

  const effectiveOnline = isOnline && !simulatedOffline;

  const filteredVessels = embarcaciones.filter((v) => {
    const matchesCaleta = !caletaId || v.caleta_base_id === caletaId;
    const q = vesselFilter.trim().toLowerCase();
    const matchesQuery =
      !q || v.nombre.toLowerCase().includes(q) || v.matricula.toLowerCase().includes(q) || v.patron_nombre.toLowerCase().includes(q);
    return matchesCaleta && matchesQuery;
  });

  useEffect(() => {
    if (caletas.length && !caletaId) setCaletaId(caletas[0].id);
  }, [caletas, caletaId]);

  useEffect(() => {
    if (filteredVessels.length > 0 && !filteredVessels.some((v) => v.id === embarcacionId)) {
      setEmbarcacionId(filteredVessels[0].id);
    }
  }, [filteredVessels, embarcacionId]);

  useEffect(() => {
    const sp = especies.find((e) => e.id === especieId);
    if (sp) setPrecioKg(sp.precio_referencia_kg.toFixed(2));
  }, [especieId, especies]);

  const loadPending = async () => {
    setPendingLots(await getPendingOfflineLots());
  };

  useEffect(() => {
    loadPending();
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    if (effectiveOnline && pendingLots.length > 0 && !syncing) {
      handleSyncPending();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveOnline]);

  const selectedSpecies = especies.find((e) => e.id === especieId);
  const selectedVessel = embarcaciones.find((v) => v.id === embarcacionId);
  const selectedCaleta = caletas.find((c) => c.id === caletaId);

  const handleRegisterLot = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!selectedVessel || !selectedSpecies || !selectedCaleta) return;

    const newLot: OfflinePendingLot = {
      id: crypto.randomUUID(),
      embarcacion_id: selectedVessel.id,
      embarcacion_matricula: selectedVessel.matricula,
      embarcacion_nombre: selectedVessel.nombre,
      caleta_id: selectedCaleta.id,
      caleta_nombre: selectedCaleta.nombre,
      especie_id: selectedSpecies.id,
      especie_nombre: selectedSpecies.nombre_comun,
      especie_icono: selectedSpecies.icono,
      peso_total_kg: Number(pesoKg),
      talla_promedio_cm: Number(tallaCm),
      temperatura_c: Number(tempC),
      arte_pesca: artePesca,
      precio_kg_soles: Number(precioKg),
      capturado_en: new Date().toISOString(),
      local_created_at: new Date().toLocaleTimeString('es-PE')
    };

    if (!effectiveOnline) {
      await saveOfflineLot(newLot);
      await loadPending();
      setFeedback({
        type: 'warning',
        text: `Sin señal: guardado en IndexedDB (${newLot.id.slice(0, 8)}). Se sincronizará al volver la red.`
      });
      return;
    }

    try {
      const res = await api.syncLotes('op-pucusana-01', [newLot]);
      const first = res.results[0];
      onRefresh();
      if (first.estado === 'VALIDADO') {
        setFeedback({ type: 'success', text: 'Lote validado por PRODUCE & SANIPES y publicado.' });
        setQrModalLot({
          hash: first.hash_integridad,
          especie: selectedSpecies.nombre_comun,
          embarcacion: `${selectedVessel.nombre} (${selectedVessel.matricula})`,
          caleta: selectedCaleta.nombre,
          peso: newLot.peso_total_kg
        });
      } else {
        setFeedback({ type: 'error', text: `Bloqueo (${first.estado}): ${first.motivo_bloqueo}` });
      }
    } catch (err: any) {
      await saveOfflineLot(newLot);
      await loadPending();
      setFeedback({ type: 'warning', text: `Guardado en cola local (${err.message}).` });
    }
  };

  const handleSyncPending = async () => {
    if (pendingLots.length === 0 || !effectiveOnline) return;
    setSyncing(true);
    try {
      const res = await api.syncLotes('op-pucusana-01', pendingLots);
      for (const lot of pendingLots) await removeOfflineLot(lot.id);
      await loadPending();
      onRefresh();
      setFeedback({ type: 'success', text: `Sincronizados ${res.synced_count} lote(s) desde IndexedDB.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: `Error al sincronizar: ${err.message}` });
    } finally {
      setSyncing(false);
    }
  };

  const cardCls = sunlightMode ? 'bg-zinc-950 text-white border border-zinc-700' : 'bg-white text-slate-900 border border-slate-200';
  const inputCls = sunlightMode
    ? 'w-full h-11 rounded-md bg-zinc-900 border border-zinc-600 text-white px-3 text-sm font-semibold'
    : 'w-full h-11 rounded-md bg-white border border-slate-300 text-slate-900 px-3 text-sm font-medium';
  const labelCls = sunlightMode ? 'block text-[11px] font-semibold text-zinc-300 mb-1' : 'block text-[11px] font-semibold text-slate-600 mb-1';

  return (
    <div className="space-y-4">
      {/* Quick Mobile Controls */}
      <div className={`rounded-lg p-3 flex items-center justify-between gap-2 ${cardCls}`}>
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold border ${
            effectiveOnline
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {effectiveOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          {effectiveOnline ? 'En línea' : 'Offline'}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSimulatedOffline((v) => !v)}
            className="px-2.5 py-1.5 rounded text-[11px] font-medium border border-slate-300 bg-white text-slate-700 cursor-pointer"
          >
            {simulatedOffline ? 'Conectar' : 'Cortar Red'}
          </button>
          <button
            type="button"
            onClick={() => setSunlightMode((v) => !v)}
            className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 cursor-pointer"
            title="Alto contraste"
          >
            <Sun className="w-4 h-4" />
          </button>
          {pendingLots.length > 0 && (
            <button
              type="button"
              onClick={handleSyncPending}
              disabled={!effectiveOnline || syncing}
              className="px-2.5 py-1.5 rounded text-[11px] font-semibold bg-teal-700 text-white flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
              {pendingLots.length}
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg p-3 border text-xs font-medium flex items-start gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Mobile Weigh-In Form */}
      <form onSubmit={handleRegisterLot} className={`rounded-lg p-4 space-y-3.5 ${cardCls}`}>
        <div className="space-y-2.5">
          <div>
            <label className={labelCls}>Caleta (DPA)</label>
            <select value={caletaId} onChange={(e) => setCaletaId(e.target.value)} className={inputCls}>
              {caletas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} ({c.distrito})
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={labelCls.replace('mb-1', 'mb-0')}>
                Embarcación ({filteredVessels.length})
              </label>
              <input
                type="text"
                placeholder="Buscar nombre o matrícula..."
                value={vesselFilter}
                onChange={(e) => setVesselFilter(e.target.value)}
                className="h-7 w-44 rounded border border-slate-300 px-2 text-[11px] bg-white text-slate-800"
              />
            </div>
            <select value={embarcacionId} onChange={(e) => setEmbarcacionId(e.target.value)} className={inputCls}>
              {filteredVessels.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nombre} ({v.matricula}) — {v.patron_nombre}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className={labelCls}>Especie</label>
          <div className="grid grid-cols-2 gap-2">
            {especies.map((sp) => {
              const active = sp.id === especieId;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setEspecieId(sp.id)}
                  className={`min-h-[48px] px-3 py-2 rounded-md border text-left cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : sunlightMode
                      ? 'bg-zinc-900 border-zinc-700 text-zinc-200'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold truncate">{sp.nombre_comun}</span>
                    {sp.en_veda === 1 && (
                      <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-rose-600 text-white">VEDA</span>
                    )}
                  </div>
                  <div className={`text-[10px] tabular-nums ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    Mín. {sp.talla_minima_cm} cm
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className={labelCls}>Peso (kg)</label>
            <input type="number" step="0.1" min="1" required value={pesoKg} onChange={(e) => setPesoKg(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className={labelCls}>Talla (cm)</label>
            <input type="number" step="0.1" min="1" required value={tallaCm} onChange={(e) => setTallaCm(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className={labelCls}>Temp (°C)</label>
            <input type="number" step="0.1" required value={tempC} onChange={(e) => setTempC(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
        </div>

        {selectedSpecies && Number(tallaCm) < selectedSpecies.talla_minima_cm && (
          <p className="text-[11px] text-rose-600 font-medium">
            Talla menor al mínimo legal ({selectedSpecies.talla_minima_cm} cm)
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className={labelCls}>Arte de Pesca</label>
            <select value={artePesca} onChange={(e) => setArtePesca(e.target.value)} className={inputCls}>
              <option value="Pinta / Anzuelo">Pinta / Anzuelo</option>
              <option value="Cordel Selectivo">Cordel Selectivo</option>
              <option value="Red Pejerreyera">Red Pejerreyera</option>
              <option value="Buceo Pulpero">Buceo Pulpero</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Precio (S/ kg)</label>
            <input type="number" step="0.10" min="1" required value={precioKg} onChange={(e) => setPrecioKg(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
        </div>

        <button
          type="submit"
          className="w-full h-12 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm cursor-pointer"
        >
          {effectiveOnline ? 'Registrar Lote y Emitir QR' : 'Guardar en Cola Offline'}
        </button>
      </form>

      {/* Recent Landings Mobile List */}
      <div className="rounded-lg bg-white border border-slate-200 overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Últimos Lotes</span>
          <span className="text-[11px] text-slate-400 tabular-nums">{lotes.length}</span>
        </div>
        <div className="divide-y divide-slate-100">
          {lotes.slice(0, 6).map((l) => (
            <div key={l.id} className="p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {l.especie_nombre} • <span className="tabular-nums">{l.peso_total_kg} kg</span>
                </div>
                <div className="text-[11px] text-slate-500 truncate tabular-nums">
                  {l.embarcacion_matricula} • {l.talla_promedio_cm} cm • {l.temperatura_c}°C
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                    l.estado === 'VALIDADO'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : l.estado === 'AGOTADO'
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {l.estado}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQrModalLot({
                      hash: l.hash_integridad,
                      especie: l.especie_nombre,
                      embarcacion: `${l.embarcacion_nombre} (${l.embarcacion_matricula})`,
                      caleta: l.caleta_nombre,
                      peso: l.peso_total_kg
                    })
                  }
                  className="p-1.5 rounded border border-slate-200 text-slate-600 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Sheet QR Modal */}
      {qrModalLot && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end justify-center">
          <div className="bg-white w-full max-w-[430px] rounded-t-xl p-5 space-y-4 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-600">Etiqueta de Lote</span>
              <button type="button" onClick={() => setQrModalLot(null)} className="text-slate-400 text-sm cursor-pointer">
                ✕
              </button>
            </div>
            <div className="p-4 border border-dashed border-slate-300 rounded-md flex flex-col items-center text-center">
              <QRCodeSVG value={`${window.location.origin}/?pasaporte=${qrModalLot.hash}`} size={156} />
              <div className="mt-2 font-bold text-sm text-slate-900">
                {qrModalLot.especie} — {qrModalLot.peso} kg
              </div>
              <div className="text-xs text-slate-500">{qrModalLot.embarcacion}</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="h-11 rounded-md border border-slate-300 text-xs font-medium text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Imprimir
              </button>
              <button
                type="button"
                onClick={() => {
                  const h = qrModalLot.hash;
                  setQrModalLot(null);
                  onOpenPassport(h);
                }}
                className="h-11 rounded-md bg-slate-900 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-4 h-4" /> Pasaporte
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
