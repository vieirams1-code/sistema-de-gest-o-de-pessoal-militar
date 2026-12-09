import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ExternalLink, FileSignature, FileText, Plus, Sparkles } from 'lucide-react';
import { calcularStatusPublicacaoRegistro } from '@/components/publicacao/publicacaoStateMachine';
import { formatarData } from '@/components/procedimentos/procedimentoConfig';
import { ROTULOS_PUBLICACAO_PROCEDIMENTO, TIPOS_RP_PROCEDIMENTO } from '@/components/procedimentos/procedimentoPublicacao';

const CLASSES_STATUS = {
  'Aguardando Nota': 'bg-amber-100 text-amber-800',
  'Aguardando Publicação': 'bg-blue-100 text-blue-800',
  Publicado: 'bg-emerald-100 text-emerald-800',
};

export default function ProcedimentoAbaPublicacoes({
  procedimento, publicacoes = [], instauracaoPublicada, solucaoPublicada, prorrogacaoPendente,
  podePublicar, podeProrrogar, podeVerPublicacoes, onPublicar, onProrrogarGerandoPublicacao,
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          Gere as minutas automaticamente preenchidas e acompanhe a nota e o BG.
        </p>
        {podePublicar && procedimento.numero_portaria && (
          <div className="flex flex-wrap gap-2">
            {!instauracaoPublicada && (
              <button
                type="button"
                onClick={() => onPublicar(TIPOS_RP_PROCEDIMENTO.instauracao)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" /> Criar nota de instauração
              </button>
            )}
            {prorrogacaoPendente && (
              <button
                type="button"
                onClick={() => onPublicar(TIPOS_RP_PROCEDIMENTO.prorrogacao, prorrogacaoPendente)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <FileSignature className="h-3.5 w-3.5" /> Nota da prorrogação ({formatarData(prorrogacaoPendente.data_fim)})
              </button>
            )}
            {!prorrogacaoPendente && podeProrrogar && (
              <button
                type="button"
                onClick={onProrrogarGerandoPublicacao}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <CalendarClock className="h-3.5 w-3.5" /> Prorrogar e gerar nota
              </button>
            )}
            {!solucaoPublicada && (
              <button
                type="button"
                onClick={() => onPublicar(TIPOS_RP_PROCEDIMENTO.solucao)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5" /> Criar nota de solução
              </button>
            )}
          </div>
        )}
      </div>

      {podePublicar && !procedimento.numero_portaria && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Cadastre o número da portaria para gerar as notas de publicação.
        </p>
      )}

      {publicacoes.length === 0 ? (
        <div className="space-y-3 rounded-xl border-2 border-dashed border-slate-200 p-8 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-300" />
          <div>
            <p className="text-sm font-bold text-slate-700">Nenhuma nota criada para este procedimento</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Use o gerador automático para criar o texto no padrão do Boletim Geral.
            </p>
          </div>
          {podePublicar && procedimento.numero_portaria && (
            <button
              type="button"
              onClick={() => onPublicar(TIPOS_RP_PROCEDIMENTO.instauracao)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Sparkles className="h-3.5 w-3.5" /> Gerar primeira nota
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {publicacoes.map((publicacao) => {
            const status = calcularStatusPublicacaoRegistro(publicacao);
            return (
              <div
                key={publicacao.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 transition-colors hover:border-blue-300 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {ROTULOS_PUBLICACAO_PROCEDIMENTO[publicacao.tipo] || publicacao.tipo}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${CLASSES_STATUS[status] || 'bg-slate-100 text-slate-700'}`}>
                      {status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Nota nº <strong>{publicacao.nota_para_bg || 'Pendente'}</strong> · BG nº{' '}
                    <strong>{publicacao.numero_bg || 'Pendente'}</strong> · Data: {publicacao.data_bg ? formatarData(publicacao.data_bg) : '—'}
                  </p>
                </div>
                {podeVerPublicacoes && (
                  <Link
                    to={`/Publicacoes?publicacao_id=${encodeURIComponent(publicacao.id)}`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    Ver nota / atualizar <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}