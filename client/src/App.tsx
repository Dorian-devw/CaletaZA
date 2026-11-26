import { useEffect, useState } from 'react';
import { Anchor, ShoppingBag, Truck, QrCode, Settings, Waves, LogOut } from 'lucide-react';
import type { Caleta, Embarcacion, EspecieNormativa, LoteCaptura, OrdenB2B } from './types';
import { api } from './lib/api';
import { DockOperatorView } from './components/DockOperatorView';
import { MarketplaceView } from './components/MarketplaceView';
import { LogisticsView } from './components/LogisticsView';
import { PassportView } from './components/PassportView';
import { AdminIzipayView } from './components/AdminIzipayView';
import { LoginView, type AuthUser } from './components/LoginView';

type Tab = 'dock' | 'marketplace' | 'logistics' | 'passport' | 'admin';

const ROLE_TABS: Record<AuthUser['rol'], Tab[]> = {
  ROLE_DOCK_OPERATOR: ['dock', 'passport'],
  ROLE_RESTAURANT_BUYER: ['marketplace', 'passport'],
  ROLE_LOGISTICS: ['logistics', 'passport'],
  ROLE_ADMIN: ['dock', 'marketplace', 'logistics', 'passport', 'admin'],
  GUEST: ['passport', 'marketplace']
};

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('dock');
  const [passportHash, setPassportHash] = useState<string>('');
  const [caletas, setCaletas] = useState<Caleta[]>([]);
  const [embarcaciones, setEmbarcaciones] = useState<Embarcacion[]>([]);
  const [especies, setEspecies] = useState<EspecieNormativa[]>([]);
  const [lotes, setLotes] = useState<LoteCaptura[]>([]);
  const [ordenes, setOrdenes] = useState<OrdenB2B[]>([]);

  const loadAll = async () => {
    try {
      const [meta, lotRes, ordRes] = await Promise.all([api.getMetadata(), api.getLotes(), api.getOrdenes()]);
      setCaletas(meta.caletas);
      setEmbarcaciones(meta.embarcaciones);
      setEspecies(meta.especies);
      setLotes(lotRes.lotes);
      setOrdenes(ordRes.ordenes);
    } catch (err) {
      console.error('Error cargando datos:', err);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pHash = params.get('pasaporte');
    if (pHash) {
      setPassportHash(pHash);
      setUser({
        id: 'guest',
        email: '',
        nombre: 'Invitado',
        rol: 'GUEST',
        etiqueta: 'Comensal (Acceso Limitado)'
      });
      setActiveTab('passport');
    }
    loadAll();
  }, []);

  const handleLogin = (loggedUser: AuthUser) => {
    setUser(loggedUser);
    setActiveTab(ROLE_TABS[loggedUser.rol][0]);
  };

  const handleLogout = () => {
    setUser(null);
  };

  const openPassport = (hash: string) => {
    setPassportHash(hash);
    setActiveTab('passport');
  };

  if (!user) {
    return <LoginView onLogin={handleLogin} />;
  }

  const allTabs: Array<{ id: Tab; label: string; icon: any }> = [
    { id: 'dock', label: 'Muelle', icon: Anchor },
    { id: 'marketplace', label: user.rol === 'GUEST' ? 'Catálogo' : 'Mercado', icon: ShoppingBag },
    { id: 'logistics', label: 'Envíos', icon: Truck },
    { id: 'passport', label: 'QR', icon: QrCode },
    { id: 'admin', label: 'Ajustes', icon: Settings }
  ];

  const allowedTabIds = ROLE_TABS[user.rol];
  const visibleTabs = allTabs.filter((t) => allowedTabIds.includes(t.id));

  const activeTitle: Record<Tab, string> = {
    dock: 'Balanza de Muelle',
    marketplace: user.rol === 'GUEST' ? 'Catálogo (Solo Lectura)' : 'Mercado B2B',
    logistics: 'Logística Frío',
    passport: 'Pasaporte QR',
    admin: 'Normativa y Pagos'
  };

  return (
    <div className="min-h-screen bg-slate-200 flex justify-center">
      <div className="w-full max-w-[430px] min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col relative shadow-xl border-x border-slate-300">
        {/* Mobile Top App Bar */}
        <header className="h-14 px-4 bg-white border-b border-slate-200 sticky top-0 z-30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-slate-900 flex items-center justify-center shrink-0">
              <Waves className="w-4 h-4 text-teal-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold leading-tight text-slate-900 truncate">{activeTitle[activeTab]}</h1>
              <p className="text-[10px] text-slate-500 leading-tight truncate">
                {user.nombre} • {user.etiqueta}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Cerrar sesión"
            className="px-2 py-1 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" /> Salir
          </button>
        </header>

        {/* Scrollable Mobile Content */}
        <main className="flex-1 px-3.5 py-4 pb-24 overflow-y-auto">
          {user.rol === 'GUEST' && activeTab === 'marketplace' && (
            <div className="mb-3 p-2.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium">
              Modo Invitado: solo lectura. Inicia sesión como Restaurante B2B para realizar compras.
            </div>
          )}

          {activeTab === 'dock' && (
            <DockOperatorView
              caletas={caletas}
              embarcaciones={embarcaciones}
              especies={especies}
              lotes={lotes}
              onRefresh={loadAll}
              onOpenPassport={openPassport}
            />
          )}
          {activeTab === 'marketplace' && (
            <MarketplaceView
              lotes={lotes}
              ordenes={ordenes}
              onRefresh={loadAll}
              onOpenPassport={openPassport}
              readOnly={user.rol === 'GUEST'}
              currentUser={user}
            />
          )}
          {activeTab === 'logistics' && (
            <LogisticsView ordenes={ordenes} onRefresh={loadAll} onOpenPassport={openPassport} />
          )}
          {activeTab === 'passport' && (
            <PassportView hash={passportHash} lotes={lotes} onSelectHash={setPassportHash} />
          )}
          {activeTab === 'admin' && (
            <AdminIzipayView especies={especies} onRefresh={loadAll} />
          )}
        </main>

        {/* Fixed Mobile Bottom Navigation Bar */}
        <nav
          style={{ gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))` }}
          className="fixed bottom-0 w-full max-w-[430px] bg-white border-t border-slate-200 z-30 grid h-16"
        >
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex flex-col items-center justify-center gap-1 cursor-pointer transition ${
                  active ? 'text-slate-900 font-semibold' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-teal-700' : ''}`} />
                <span className="text-[10px] leading-none">{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default App;
