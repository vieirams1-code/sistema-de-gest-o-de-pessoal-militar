import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar, ClipboardList, FileText, Trash2, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import { obterProcedimentoEscopado, excluirProcedimentoEscopado } from '@/services/procedimentosEscopadoClient';
import { calcularStatusPublicacaoRegistro } from '@/components/publicacao/publicacaoStateMachine';
import { classificarPrazo, STATUS_ENCERRADOS } from '@/components/procedimentos/procedimentoConfig';
import { TIPOS_RP_PROCEDIMENTO } from '@/components/procedimentos/procedimentoPublicacao';
import { montarPendencias } from '@/components/procedimentos/detalhe/pendenciasProcedimento';
import ProcedimentoDetalheHeader from '@/components/procedimentos/detalhe/ProcedimentoDetalheHeader';
import ProcedimentoTermometroPrazo from '@/components/procedimentos/detalhe/ProcedimentoTermometroPrazo';
import ProcedimentoProximasAcoes from '@/components/procedimentos/detalhe/ProcedimentoProximasAcoes';
import ProcedimentoAbaDadosGerais from '@/components/procedimentos/detalhe/ProcedimentoAbaDadosGerais';
import ProcedimentoAbaPrazos from '@/components/procedimentos/detalhe/ProcedimentoAbaPrazos';
import ProcedimentoAbaPublicacoes from '@/components/procedimentos/detalhe/ProcedimentoAbaPublicacoes';
import ProcedimentoAbaMilitares from '@/components/procedimentos/detalhe/ProcedimentoAbaMilitares';

export default function ProcedimentoDetalheModal({
  open, onOpenChange, procedimentoId, onEdit, onProrrogar, onPublicar, onChanged,
}) {
  const { toast } = useToast();
  const { canAccessAction, canAccessModule } = useCurrentUser();
  const [aba, setAba] = useState('dados');

  useEffect(() => {
    if (open) setAba('dados');
  }, [open, procedimentoId]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['procedimento-administrativo', procedimentoId],
    queryFn: () => obterProcedimentoEscopado(procedimentoId),
    enabled: open && !!procedimentoId,
  });

  const procedimento = data?.procedimento;
  const envolvidos = data?.envolvidos || [];
  const prazos = [...(data?.prazos || [])].sort((a, b) => String(b.data_fim || '').localeCompare(String(a.data_fim || '')));
  const publicacoes = data?.publicacoes || [];
  const prazo = classificarPrazo(procedimento);

  const podeVerPublicacoes = canAccessModule('controle_publicacoes') && canAccessAction('visualizar_controle_publicacoes');
  const podeExcluir = canAccessAction('perm_excluir_processo_controle');
  const podeEditar = canAccessAction('perm_editar_processo_controle');
  const podeGerar = canAccessAction('adicionar_publicacoes');
  const podePublicar = podeGerar && Boolean(procedimento) && !procedimento.sigiloso;
  const podeProrrogar = podeEditar
    && Boolean(procedimento?.prazo_final || procedimento?.data_instauracao)
    && !STATUS_ENCERRADOS.includes(procedimento?.status);

  const temPublicacao = (tipo, prazoId) => publicacoes.some(
    (publicacao) => publicacao.tipo === tipo && (!prazoId || publicacao.procedimento_prazo_id === prazoId),
  );
  const prorrogacoes = prazos.filter((item) => item.tipo === 'Prorrogação');
  const prazosPendentes = new Set(
    prorrogacoes.filter((item) => !temPublicacao(TIPOS_RP_PROCEDIMENTO.prorrogacao, item.id)).map((item) => item.id),
  );
  const prorrogacaoPendente = prorrogacoes.find((item) => prazosPendentes.has(item.id)) || null;
  const totalDias = Number(procedimento?.prazo_inicial_dias || 0)
    + prorrogacoes.reduce((soma, item) => soma + Number(item.dias || 0), 0);
  const pendencias = montarPendencias({
    procedimento, prazos, publicacoes, statusPublicacao: calcularStatusPublicacaoRegistro, temPublicacao,
  });

  const abrirNovaNota = () => {
    if (!procedimento) return;
    if (prorrogacaoPendente) {
      onPublicar(procedimento, TIPOS_RP_PROCEDIMENTO.prorrogacao, prorrogacaoPendente);
      return;
    }
    if (procedimento.status === 'Solucionado' || temPublicacao(TIPOS_RP_PROCEDIMENTO.instauracao)) {
      onPublicar(procedimento, TIPOS_RP_PROCEDIMENTO.solucao);
      return;
    }
    onPublicar(procedimento, TIPOS_RP_PROCEDIMENTO.instauracao);
  };

  const executarAcao = (item) => {
    if (!procedimento) return;
    if (item.acao === 'editar') {
      onEdit(procedimento, envolvidos);
      return;
    }
    if (item.acao === 'publicar') {
      onPublicar(procedimento, item.tipo, item.prazo);
    }
  };

  const handleExcluir = async () => {
    if (!procedimento) return;
    if (!window.confirm('Excluir definitivamente este procedimento e seus vínculos?')) return;
    try {
      await excluirProcedimentoEscopado(procedimento.id);
      toast({ title: 'Procedimento excluído.' });
      onOpenChange(false);
      onChanged?.();
    } catch (e) {
      toast({ title: 'Erro ao excluir', description: e.message, variant: 'destructive' });
    }
  };

  const abas = [
    { id: 'dados', rotulo: 'Dados gerais', Icone: ClipboardList },
    { id: 'prazos', rotulo: `Prazos (${prazos.length})`, Icone: Calendar, alerta: prazosPendentes.size > 0 },
    {
      id: 'publicacoes',
      rotulo: `Publicações BG (${publicacoes.length})`,
      Icone: FileText,
      alerta: publicacoes.some((item) => calcularStatusPublicacaoRegistro(item) !== 'Publicado'),
    },
    { id: 'militares', rotulo: `Militares (${envolvidos.length + 1})`, Icone: Users },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] max-w-[96vw] overflow-y-auto bg-slate-100 p-0 sm:max-w-6xl [&>button]:hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>
            {procedimento
              ? `${procedimento.tipo_procedimento} · ${procedimento.numero_procedimento || 'sem número'}`
              : 'Procedimento'}
          </DialogTitle>
        </DialogHeader>

        {isLoading && <p className="py-16 text-center text-sm text-slate-500">Carregando procedimento...</p>}

        {isError && (
          <p className="py-16 text-center text-sm text-slate-700" role="alert">
            Não foi possível carregar o procedimento.
          </p>
        )}

        {procedimento && (
          <div className="space-y-4 p-4 sm:p-6">
            <ProcedimentoDetalheHeader
              procedimento={procedimento}
              totalPendencias={pendencias.length}
              podeEditar={podeEditar}
              podeProrrogar={podeProrrogar}
              podePublicar={podePublicar}
              onEditar={() => onEdit(procedimento, envolvidos)}
              onProrrogar={() => onProrrogar(procedimento)}
              onNovaNota={abrirNovaNota}
              onFechar={() => onOpenChange(false)}
            />

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
                <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-2 pt-2">
                  {abas.map(({ id, rotulo, Icone, alerta }) => {
                    const ativa = aba === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setAba(id)}
                        className={`flex items-center gap-2 whitespace-nowrap rounded-t-xl border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${ativa ? 'border-blue-600 bg-white text-blue-700' : 'border-transparent text-slate-600 hover:bg-white/60 hover:text-slate-900'}`}
                      >
                        <Icone className="h-4 w-4" />
                        {rotulo}
                        {alerta && <span className="h-2 w-2 rounded-full bg-amber-500" />}
                      </button>
                    );
                  })}
                </div>

                <div className="p-5 sm:p-6">
                  {aba === 'dados' && (
                    <ProcedimentoAbaDadosGerais
                      procedimento={procedimento}
                      envolvidos={envolvidos}
                      podeEditar={podeEditar}
                      onEditar={() => onEdit(procedimento, envolvidos)}
                    />
                  )}
                  {aba === 'prazos' && (
                    <ProcedimentoAbaPrazos
                      prazos={prazos}
                      totalDias={totalDias}
                      totalProrrogacoes={prorrogacoes.length}
                      prazosPendentes={prazosPendentes}
                      podeProrrogar={podeProrrogar}
                      podePublicar={podePublicar}
                      onProrrogar={() => onProrrogar(procedimento)}
                      onGerarNota={(item) => onPublicar(procedimento, TIPOS_RP_PROCEDIMENTO.prorrogacao, item)}
                    />
                  )}
                  {aba === 'publicacoes' && (
                    <ProcedimentoAbaPublicacoes
                      procedimento={procedimento}
                      publicacoes={publicacoes}
                      instauracaoPublicada={temPublicacao(TIPOS_RP_PROCEDIMENTO.instauracao)}
                      solucaoPublicada={temPublicacao(TIPOS_RP_PROCEDIMENTO.solucao)}
                      prorrogacaoPendente={prorrogacaoPendente}
                      podePublicar={podePublicar}
                      podeProrrogar={podeProrrogar}
                      podeVerPublicacoes={podeVerPublicacoes}
                      onPublicar={(tipo, item) => onPublicar(procedimento, tipo, item)}
                      onProrrogarGerandoPublicacao={() => onProrrogar(procedimento, true)}
                    />
                  )}
                  {aba === 'militares' && (
                    <ProcedimentoAbaMilitares
                      procedimento={procedimento}
                      envolvidos={envolvidos}
                      podeEditar={podeEditar}
                      onEditar={() => onEdit(procedimento, envolvidos)}
                    />
                  )}
                </div>
              </div>

              <div className="space-y-4 lg:col-span-4">
                <ProcedimentoTermometroPrazo
                  procedimento={procedimento}
                  prazo={prazo}
                  totalDias={totalDias}
                  totalProrrogacoes={prorrogacoes.length}
                />
                <ProcedimentoProximasAcoes
                  pendencias={pendencias}
                  podeVerPublicacoes={podeVerPublicacoes}
                  onAcao={executarAcao}
                />
              </div>
            </div>

            {podeExcluir && (
              <div className="flex justify-start border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={handleExcluir}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-800"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Excluir procedimento
                </button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}