import React, { useState } from 'react';
import { Waves, Lock, UserCheck, UserPlus } from 'lucide-react';
import { api } from '../lib/api';

export interface AuthUser {
  id: string;
  email: string;
  nombre: string;
  rol: 'ROLE_DOCK_OPERATOR' | 'ROLE_RESTAURANT_BUYER' | 'ROLE_LOGISTICS' | 'ROLE_ADMIN' | 'GUEST';
  etiqueta: string;
  ruc?: string | null;
}

interface Props {
  onLogin: (user: AuthUser) => void;
}

const QUICK_ACCOUNTS = [
  { label: 'Operador Muelle', email: 'operador@caletaza.pe', pass: 'caleta2026' },
  { label: 'La Mar (Miraflores)', email: 'chef@lamar.pe', pass: 'restaurante2026' },
  { label: 'Punto Azul (Surquillo)', email: 'compras@puntoazul.pe', pass: 'restaurante2026' },
  { label: 'El Verídico de Fidel', email: 'chef@elveridico.pe', pass: 'restaurante2026' },
  { label: 'Transportista Frío', email: 'reparto@caletaza.pe', pass: 'frio2026' },
  { label: 'Admin CaletaZA', email: 'admin@caletaza.pe', pass: 'admin2026' }
];

export const LoginView: React.FC<Props> = ({ onLogin }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nombre, setNombre] = useState('');
  const [ruc, setRuc] = useState('');
  const [rol, setRol] = useState<'ROLE_RESTAURANT_BUYER' | 'ROLE_DOCK_OPERATOR' | 'ROLE_LOGISTICS'>(
    'ROLE_RESTAURANT_BUYER'
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submitCredentials = async (targetEmail: string, targetPass: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(targetEmail, targetPass);
      onLogin(res.user as AuthUser);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      await submitCredentials(email, password);
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await api.register({ email, password, nombre, rol, ruc });
      onLogin(res.user as AuthUser);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = () => {
    onLogin({
      id: 'guest',
      email: '',
      nombre: 'Invitado',
      rol: 'GUEST',
      etiqueta: 'Comensal (Acceso Limitado)'
    });
  };

  return (
    <div className="min-h-screen bg-slate-200 flex justify-center">
      <div className="w-full max-w-[430px] min-h-screen bg-white text-slate-900 flex flex-col justify-between px-6 py-7 border-x border-slate-300 shadow-xl">
        <div className="space-y-5">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 flex items-center justify-center">
              <Waves className="w-5 h-5 text-teal-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 leading-tight">CaletaZA</h1>
              <p className="text-xs text-slate-500">Trazabilidad Pesquera • DPA Lima</p>
            </div>
          </div>

          {/* Login / Register Toggle */}
          <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-md border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded transition cursor-pointer ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de cuenta</label>
                  <select
                    value={rol}
                    onChange={(e) => setRol(e.target.value as any)}
                    className="w-full h-11 rounded-md border border-slate-300 px-3 text-sm bg-white"
                  >
                    <option value="ROLE_RESTAURANT_BUYER">Restaurante / Comprador B2B</option>
                    <option value="ROLE_DOCK_OPERATOR">Operador de Caleta (Muelle)</option>
                    <option value="ROLE_LOGISTICS">Transportista Cadena de Frío</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {rol === 'ROLE_RESTAURANT_BUYER' ? 'Nombre del restaurante' : 'Nombre completo'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={rol === 'ROLE_RESTAURANT_BUYER' ? 'Ej. Cebichería El Muelle' : 'Ej. Juan Pérez'}
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    className="w-full h-11 rounded-md border border-slate-300 px-3 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>

                {rol === 'ROLE_RESTAURANT_BUYER' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">RUC (11 dígitos)</label>
                    <input
                      type="text"
                      required
                      maxLength={11}
                      placeholder="20551234567"
                      value={ruc}
                      onChange={(e) => setRuc(e.target.value)}
                      className="w-full h-11 rounded-md border border-slate-300 px-3 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Correo electrónico</label>
              <input
                type="email"
                required
                placeholder="usuario@restaurante.pe"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-11 rounded-md border border-slate-300 px-3 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contraseña</label>
              <input
                type="password"
                required
                minLength={4}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-11 rounded-md border border-slate-300 px-3 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {mode === 'login' ? <Lock className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              {loading ? 'Procesando...' : mode === 'login' ? 'Ingresar' : 'Registrarme e Ingresar'}
            </button>
          </form>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-[11px] text-slate-400 uppercase">o</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGuest}
            className="w-full h-11 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <UserCheck className="w-4 h-4 text-teal-700" />
            Entrar como Invitado (Limitado)
          </button>
        </div>

        {/* Quick Demo Role Switcher */}
        <div className="pt-5 mt-5 border-t border-slate-100 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Cuentas Demo (Restaurantes y Roles)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setMode('login');
                  setEmail(acc.email);
                  setPassword(acc.pass);
                  submitCredentials(acc.email, acc.pass);
                }}
                className="p-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer"
              >
                <div className="text-[11px] font-semibold text-slate-800 truncate">{acc.label}</div>
                <div className="text-[10px] text-slate-500 truncate">{acc.email}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
