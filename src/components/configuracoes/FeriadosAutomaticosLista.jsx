import React from 'react';
import { CalendarCheck2 } from 'lucide-react';
import { formatarData } from '@/components/procedimentos/procedimentoConfig';

const CLASSES_TIPO = {
  'Feriado Nacional': 'bg-blue-50 text-blue-700 border-blue-200',
  'Feriado Estadual': 'bg-purple-50 text-purple-700 border-purple-200',
  'Ponto Facultativo': 'bg-amber-50 text-amber-800 border-amber-200',
};

export default function FeriadosAutomaticosLista({ ano, feriados = [] }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
          Feriados automáticos ({feriados.length})
        </p>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{ano}</span>
      </div>
      <p className="mb-2 text-xs text-slate-500">
        Já considerados no cálculo em dias úteis — não é necessário lançar.
      </p>
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/40">
        {feriados.map((feriado) => (
          <li key={`${feriado.data}-${feriado.nome}`} className="flex items-center justify-between gap-3 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <CalendarCheck2 className="h-3.5 w-3.5 shrink-0 text-blue-500" />
              <span className="shrink-0 text-sm font-medium text-slate-800">{formatarData(feriado.data)}</span>
              <span className="truncate text-xs text-slate-500">{feriado.nome}</span>
            </div>
            <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${CLASSES_TIPO[feriado.tipo] || 'border-slate-200 bg-slate-100 text-slate-600'}`}>
              {feriado.tipo}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}