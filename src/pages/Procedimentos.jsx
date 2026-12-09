import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Gavel, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import { listarProcedimentosEscopado } from '@/services/procedimentosEscopadoClient';
import ProcedimentoResumoCards from '@/components/procedimentos/ProcedimentoResumoCards';
import ProcedimentoFiltros from '@/components/procedimentos/ProcedimentoFiltros';
import ProcedimentoCard from '@/components/procedimentos/ProcedimentoCard';
import { TIPOS_RP_PROCEDIMENTO } from '@/components/procedimentos/procedimentoPublicacao';
import ProcedimentoPublicacaoModal from '@/components/procedimentos/ProcedimentoPublicacaoModal';
import ProcedimentoFormModal from '@/components/procedimentos/ProcedimentoFormModal';
import ProcedimentoDetalheModal from '@/components/procedimentos/ProcedimentoDetalheModal';
import ProrrogarPrazoModal from '@/components/procedimentos/ProrrogarPrazoModal';
import { classificarPrazo, STATUS_ENCERRADOS } from '@/components/procedimentos/procedimentoConfig';

const FILTROS_INICIAIS = {
  busca: '', tipo: '', status: '', situacao: '', encarregado_id: '', envolvido_id: '',
};

export default function Procedimentos() {
  const queryClient = useQueryClient();
  const { canAccessAction } = useCurrentUser();
  const podeCriar = canAccessAction('perm_criar_processo_controle');
  const podeConfigurarPrazos = canAccessAction('gerir_configuracoes');

  const [filtros, setFiltros] = useState(FILTROS_INICIAIS);
  const [resumoAtivo, setResumoAtivo] = useState('');
  const [formModal, setFormModal] = useState({ open: false, procedimento: null, envolvidos: [] });
  const [searchParams, setSearchParams] = useSearchParams();
  const detalheId = searchParams.get('procedimento_id');
  const abrirDetalhe = (id) => setSearchParams(id ? { procedimento_id: id } : {}, { replace: true });
  const [prorrogar, setProrrogar] = useState({ open: false, procedimento: null, gerarPublicacao: false });
  const [publicacao, setPublicacao] = useState(null);
  const abrirPublicacao = (procedimento, tipo, prazo) => setPublicacao({ procedimento, tipo, prazo });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['procedimentos-administrativos'],
    queryFn: listarProcedimentosEscopado,
  });

  const procedimentos = data?.procedimentos || [];
  const envolvidos = data?.envolvidos || [];

  const envolvidosPorProcedimento = useMemo(() => {
    const mapa = new Map();
    envolvidos.forEach((e) => {
      const lista = mapa.get(e.procedimento_id) || [];
      lista.push(e);
      mapa.set(e.procedimento_id, lista);
    });
    return mapa;
  }, [envolvidos]);

  const encarregados = useMemo(() => {
    const mapa = new Map();
    procedimentos.forEach((p) => {
      if (p.encarregado_id && p.encarregado_nome) mapa.set(p.encarregado_id, p.encarregado_nome);
    });
    return [...mapa.entries()].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [procedimentos]);

  const investigados = useMemo(() => {
    const mapa = new Map();
    envolvidos.forEach((e) => {
      if (e.papel === 'Investigado' && e.militar_id) mapa.set(e.militar_id, e.nome || 'Militar');
    });
    return [...mapa.entries()].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [envolvidos]);

  const filtrados = useMemo(() => {
    const busca = filtros.busca.trim().toLowerCase();
    return procedimentos.filter((p) => {
      if (busca) {
        const alvo = [p.numero_procedimento, p.numero_portaria, p.objeto, p.encarregado_nome, p.autoridade_instauradora]
          .join(' ').toLowerCase();
        if (!alvo.includes(busca)) return false;
      }
      if (filtros.tipo && p.tipo_procedimento !== filtros.tipo) return false;
      if (filtros.status && p.status !== filtros.status) return false;
      if (filtros.situacao && classificarPrazo(p).chave !== filtros.situacao) return false;
      if (filtros.encarregado_id && p.encarregado_id !== filtros.encarregado_id) return false;
      if (filtros.envolvido_id) {
        const vinculos = envolvidosPorProcedimento.get(p.id) || [];
        if (!vinculos.some((e) => e.papel === 'Investigado' && e.militar_id === filtros.envolvido_id)) return false;
      }
      return true;
    });
  }, [procedimentos, envolvidosPorProcedimento, filtros]);

  const resumo = useMemo(() => {
    return filtrados.reduce((acc, p) => {
      const situacao = classificarPrazo(p);
      if (situacao.chave === 'vencido') acc.vencidos += 1;
      if (situacao.chave === 'vencendo') acc.vencendo += 1;
      if (p.status === 'Solucionado') acc.solucionados += 1;
      if (!STATUS_ENCERRADOS.includes(p.status)) acc.emAndamento += 1;
      return acc;
    }, { emAndamento: 0, vencidos: 0, vencendo: 0, solucionados: 0 });
  }, [filtrados]);

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['procedimentos-administrativos'] });
    queryClient.invalidateQueries({ queryKey: ['procedimento-administrativo'] });
  };

  const abrirNovo = () => setFormModal({ open: true, procedimento: null, envolvidos: [] });

  const aplicarFiltros = (proximos) => {
    setResumoAtivo('');
    setFiltros(proximos);
  };

  const selecionarResumo = (chave) => {
    if (resumoAtivo === chave) {
      setResumoAtivo('');
      setFiltros(FILTROS_INICIAIS);
      return;
    }
    setResumoAtivo(chave);
    if (chave === 'vencidos') setFiltros({ ...FILTROS_INICIAIS, situacao: 'vencido' });
    else if (chave === 'vencendo') setFiltros({ ...FILTROS_INICIAIS, situacao: 'vencendo' });
    else if (chave === 'solucionados') setFiltros({ ...FILTROS_INICIAIS, status: 'Solucionado' });
    else setFiltros(FILTROS_INICIAIS);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-[#173764] to-[#2a5590] p-6 text-white shadow-lg">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <span className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/20">
                <Gavel className="h-7 w-7 text-blue-100" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-200">
                  Gestão administrativa
                </p>
                <h1 className="text-2xl font-bold">Procedimentos Administrativos</h1>
                <p className="mt-1 max-w-2xl text-sm text-blue-100">
                  Cadastro, controle de prazos em dias corridos ou úteis e publicações dos atos no RP.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {podeConfigurarPrazos && (
                <Button asChild variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white">
                  <Link to="/Configuracoes?tab=dias-nao-uteis">
                    <CalendarOff className="mr-1.5 h-4 w-4" /> Dias não úteis
                  </Link>
                </Button>
              )}
              {podeCriar && (
                <Button className="bg-white text-[#173764] hover:bg-blue-50" onClick={abrirNovo}>
                  <Plus className="mr-1.5 h-4 w-4" /> Novo procedimento
                </Button>
              )}
            </div>
          </div>
        </section>

        <ProcedimentoResumoCards resumo={resumo} ativo={resumoAtivo} onSelecionar={selecionarResumo} />

        <ProcedimentoFiltros
          filtros={filtros}
          onChange={aplicarFiltros}
          encarregados={encarregados}
          investigados={investigados}
        />

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-52 animate-pulse rounded-xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center" role="alert">
            <p className="text-sm text-slate-700">Não foi possível carregar os procedimentos.</p>
            <Button variant="outline" className="mt-3" onClick={() => refetch()}>Tentar novamente</Button>
          </div>
        ) : filtrados.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Gavel className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              {procedimentos.length === 0 ? 'Nenhum procedimento cadastrado.' : 'Nenhum procedimento encontrado com esses filtros.'}
            </p>
            {procedimentos.length === 0 && podeCriar && (
              <Button variant="outline" className="mt-3" onClick={abrirNovo}>
                <Plus className="mr-1 h-4 w-4" /> Cadastrar o primeiro procedimento
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtrados.map((procedimento) => (
              <ProcedimentoCard
                key={procedimento.id}
                procedimento={procedimento}
                envolvidos={envolvidosPorProcedimento.get(procedimento.id) || []}
                onOpen={() => abrirDetalhe(procedimento.id)}
              />
            ))}
          </div>
        )}

        <ProcedimentoFormModal
          open={formModal.open}
          onOpenChange={(open) => setFormModal((prev) => ({ ...prev, open }))}
          procedimento={formModal.procedimento}
          envolvidos={formModal.envolvidos}
          onSaved={invalidar}
        />

        <ProcedimentoDetalheModal
          open={Boolean(detalheId)}
          onOpenChange={(open) => { if (!open) abrirDetalhe(null); }}
          procedimentoId={detalheId}
          onEdit={(procedimento, listaEnvolvidos) => {
            abrirDetalhe(null);
            setFormModal({ open: true, procedimento, envolvidos: listaEnvolvidos || [] });
          }}
          onPublicar={abrirPublicacao}
          onProrrogar={(procedimento, gerarPublicacao = false) => setProrrogar({ open: true, procedimento, gerarPublicacao })}
          onChanged={invalidar}
        />

        <ProrrogarPrazoModal
          open={prorrogar.open}
          onOpenChange={(open) => setProrrogar((prev) => ({ ...prev, open }))}
          procedimento={prorrogar.procedimento}
          gerarPublicacao={prorrogar.gerarPublicacao}
          onSaved={(prazo) => {
            invalidar();
            if (prorrogar.gerarPublicacao && prazo?.id) {
              abrirPublicacao(prorrogar.procedimento, TIPOS_RP_PROCEDIMENTO.prorrogacao, prazo);
            }
          }}
        />

        {publicacao && (
          <ProcedimentoPublicacaoModal
            {...publicacao}
            onClose={() => setPublicacao(null)}
            onSaved={async () => {
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['procedimento-administrativo', publicacao.procedimento.id] }),
                queryClient.invalidateQueries({ queryKey: ['publicacoes-ex-officio'] }),
                queryClient.invalidateQueries({ queryKey: ['publicacoes-lista'] }),
                queryClient.invalidateQueries({ queryKey: ['registro-rp-lista'] }),
                queryClient.invalidateQueries({ queryKey: ['registros-militar-registros'] }),
              ]);
              setPublicacao(null);
            }}
          />
        )}
      </div>
    </div>
  );
}