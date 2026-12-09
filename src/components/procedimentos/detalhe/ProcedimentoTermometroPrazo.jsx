import React from 'react';
import { formatarData, STATUS_ENCERRADOS } from '@/components/procedimentos/procedimentoConfig';

export default function ProcedimentoTermometroPrazo({ procedimento, prazo, totalDias, totalProrrogacoes }) {
  const encerrado = STATUS_ENCERRADOS.includes(procedimento?.status);
  const dias = prazo?.dias ?? null;
  const total = Number(totalDias || 0);

  const percentual = encerrado
    ? 100
    : total > 0 && dias !== null
      ? Math.min(100, Math.max(8, Math.round(((total - Math.max(0, dias)) / total) * 100)))
      : 8;
  const corBarra = encerrado
    ? 'bg-emerald-500'
    : dias !== null && dias < 0
      ? 'bg-rose-500'
      : dias !== null && dias <= 7
        ? 'bg-amber-500'
        : 'bg-blue-600';
  const corSelo = encerrado
    ? 'bg-emerald-100 text-emerald-800'
    : dias !== null && dias < 0
      ? 'bg-rose-100 text-rose-700'
      : dias !== null && dias <= 7
        ? 'bg-amber-100 text-amber-800'
        : 'bg-emerald-50 text-emerald-700';
  const textoPrazo = encerrado
    ? 'Encerrado'
    : dias === null
      ? 'Sem prazo'
      : dias < 0
        ? `${Math.abs(dias)}d em atraso`
        : dias === 0
          ? 'Vence hoje'
          : `${dias}d restantes`;

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Controle de prazo</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${corSelo}`}>{textoPrazo}</span>
      </div>
      <div>
        <p className="text-2xl font-extrabold text-slate-900">{formatarData(procedimento?.prazo_final)}</p>
        <p className="text-xs text-slate-500">
          Prazo final · {total} dias acumulados · {totalProrrogacoes} prorrogação(ões)
        </p>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full transition-all ${corBarra}`} style={{ width: `${percentual}%` }} />
      </div>
      <div className="flex justify-between text-[11px] font-medium text-slate-400">
        <span>Início: {formatarData(procedimento?.data_portaria || procedimento?.data_instauracao)}</span>
        <span>Fim: {formatarData(procedimento?.prazo_final)}</span>
      </div>
    </div>
  );
}