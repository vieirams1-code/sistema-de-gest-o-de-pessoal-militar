import React from 'react';
import { ChevronRight, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { classePrazo, classeStatus, classificarPrazo, formatarData } from './procedimentoConfig';

const CLASSE_PRIORIDADE = {
  Alta: 'bg-red-500',
  Média: 'bg-amber-500',
  Baixa: 'bg-emerald-500',
};

export default function ProcedimentoCard({ procedimento, envolvidos, onOpen }) {
  const prazo = classificarPrazo(procedimento);
  const investigados = envolvidos.filter((pessoa) => pessoa.papel === 'Investigado' && pessoa.nome);
  const encarregado = [procedimento.encarregado_posto, procedimento.encarregado_nome].filter(Boolean).join(' ');
  const numero = procedimento.numero_procedimento || procedimento.numero_portaria || 'Sem número';

  return (
    <article className="flex h-full flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#1e3a5f]/30 hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            <span className={`h-1.5 w-1.5 rounded-full ${CLASSE_PRIORIDADE[procedimento.prioridade_risco] || 'bg-slate-400'}`} />
            {procedimento.tipo_procedimento}
          </span>
          {procedimento.sigiloso && (
            <span className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700">
              <Lock className="h-3 w-3" /> Sigiloso
            </span>
          )}
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${classeStatus(procedimento.status)}`}>
          {procedimento.status}
        </span>
      </div>

      <button type="button" onClick={onOpen} className="text-left">
        <p className="text-base font-bold text-[#1e3a5f] hover:underline">{numero}</p>
        <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-slate-600">
          {procedimento.objeto || 'Objeto não informado.'}
        </p>
      </button>

      <dl className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
        <div className="min-w-0">
          <dt className="text-[10px] uppercase tracking-wide text-slate-400">Encarregado</dt>
          <dd className="truncate text-slate-700">{encarregado || '—'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10px] uppercase tracking-wide text-slate-400">Investigado(s)</dt>
          <dd className="truncate text-slate-700">
            {investigados.length ? investigados.map((pessoa) => pessoa.nome).join(', ') : '—'}
          </dd>
        </div>
      </dl>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">Prazo {formatarData(procedimento.prazo_final)}</span>
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${classePrazo(prazo.chave)}`}>
            {prazo.label}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={onOpen} aria-label={`Abrir procedimento ${numero}`}>
          Abrir <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </article>
  );
}