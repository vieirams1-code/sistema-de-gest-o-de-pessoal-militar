import React from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

const CARDS = [
  { key: 'emAndamento', label: 'Em andamento', icon: Activity, classe: 'text-blue-600 bg-blue-50', anel: 'ring-blue-200', barra: 'bg-blue-500' },
  { key: 'vencidos', label: 'Prazo vencido', icon: AlertTriangle, classe: 'text-red-600 bg-red-50', anel: 'ring-red-200', barra: 'bg-red-500' },
  { key: 'vencendo', label: 'Vencendo (15 dias)', icon: Clock, classe: 'text-amber-600 bg-amber-50', anel: 'ring-amber-200', barra: 'bg-amber-500' },
  { key: 'solucionados', label: 'Solucionados', icon: CheckCircle2, classe: 'text-emerald-600 bg-emerald-50', anel: 'ring-emerald-200', barra: 'bg-emerald-500' },
];

export default function ProcedimentoResumoCards({ resumo = {}, ativo = '', onSelecionar }) {
  const total = Object.values(resumo).reduce((soma, valor) => soma + Number(valor || 0), 0);

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {CARDS.map(({ key, label, icon: Icon, classe, anel, barra }) => {
        const valor = Number(resumo[key] || 0);
        const percentual = total > 0 ? Math.round((valor / total) * 100) : 0;
        const selecionado = ativo === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelecionar?.(key)}
            aria-pressed={selecionado}
            className={`group flex flex-col gap-3 rounded-xl border bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${
              selecionado ? `border-transparent ring-2 ${anel}` : 'border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${classe}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-semibold text-slate-400">{percentual}%</span>
            </div>
            <div>
              <p className="text-2xl font-bold leading-none text-[#1e3a5f]">{valor}</p>
              <p className="mt-1 text-xs font-medium text-slate-500">{label}</p>
            </div>
            <span className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
              <span className={`block h-full rounded-full ${barra}`} style={{ width: `${percentual}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}