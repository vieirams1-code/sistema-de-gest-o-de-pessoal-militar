import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarOff, Settings, Sliders } from 'lucide-react';
import TiposPublicacaoManager from '@/components/configuracoes/TiposPublicacaoManager';
import PontosFacultativosManager from '@/components/configuracoes/PontosFacultativosManager';
import FuncoesTagsManager from '@/components/funcoes-tags/FuncoesTagsManager';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import AccessDenied from '@/components/auth/AccessDenied';

const TAB_TAGS_VALIDAS = ['grupos', 'tags'];
const ABA_DIAS_NAO_UTEIS = 'dias-nao-uteis';

const normalizarTabConfiguracoes = (valorTab) => {
  if (typeof valorTab !== 'string') return 'grupos';
  const normalizada = valorTab.trim().toLowerCase();
  if (normalizada === ABA_DIAS_NAO_UTEIS) return ABA_DIAS_NAO_UTEIS;
  if (TAB_TAGS_VALIDAS.includes(normalizada)) return normalizada;
  return 'grupos';
};

const ABAS = [
  { valor: 'geral', label: 'Adições e Personalizações', icon: Sliders },
  { valor: ABA_DIAS_NAO_UTEIS, label: 'Dias não úteis', icon: CalendarOff },
];

export default function Configuracoes() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canAccessModule, canAccessAction, isLoading: loadingUser, isAccessResolved } = useCurrentUser();
  const hasConfiguracoesAccess = canAccessModule('configuracoes');

  const rawTab = searchParams?.get?.('tab');
  const selectedTab = useMemo(() => normalizarTabConfiguracoes(rawTab), [rawTab]);
  const abaAtiva = selectedTab === ABA_DIAS_NAO_UTEIS ? ABA_DIAS_NAO_UTEIS : 'geral';

  if (loadingUser || !isAccessResolved) return null;
  if (!hasConfiguracoesAccess) return <AccessDenied modulo="Configurações" />;

  if (!canAccessAction('gerir_configuracoes')) {
    return <AccessDenied modulo="Adições e Personalizações" />;
  }

  const abrirAba = (valor) => {
    const proximos = new URLSearchParams(searchParams);
    if (valor === 'geral') proximos.delete('tab');
    else proximos.set('tab', valor);
    setSearchParams(proximos, { replace: true });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <div className="mx-auto max-w-4xl px-4 py-8">
        <div className="mb-6 flex items-center gap-3">
          <Settings className="h-8 w-8 text-[#1e3a5f]" />
          <div>
            <h1 className="text-3xl font-bold text-[#1e3a5f]">Configurações Gerais</h1>
            <p className="text-slate-500">Gerencie personalizações gerais e parâmetros avançados do sistema</p>
          </div>
        </div>

        <div className="mb-6 flex gap-2 border-b border-slate-200">
          {ABAS.map(({ valor, label, icon: Icon }) => {
            const ativa = abaAtiva === valor;
            return (
              <button
                key={valor}
                type="button"
                onClick={() => abrirAba(valor)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  ativa
                    ? 'border-[#1e3a5f] text-[#1e3a5f]'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>

        {abaAtiva === ABA_DIAS_NAO_UTEIS ? (
          <PontosFacultativosManager />
        ) : (
          <div className="space-y-6">
            <TiposPublicacaoManager />
            <FuncoesTagsManager canEdit={canAccessAction('gerir_configuracoes')} initialTab={selectedTab} showFuncoesTab={false} />
          </div>
        )}
      </div>
    </div>
  );
}