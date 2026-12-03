import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { exportarResultadosExcel } from '@/components/assistente/exportarResultadosExcel';

const formatarValor = (valor) => {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (Array.isArray(valor)) return valor.join(', ');
  if (typeof valor === 'object') return JSON.stringify(valor);
  const texto = String(valor);
  if (/^\d{4}-\d{2}-\d{2}T/.test(texto)) return texto.slice(0, 10).split('-').reverse().join('/');
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto.split('-').reverse().join('/');
  return texto;
};

export default function TabelaResultadoAssistente({ resultado }) {
  const [expandida, setExpandida] = useState(false);
  const colunas = resultado?.colunas || [];
  const registros = resultado?.registros || [];

  if (!colunas.length || !registros.length) return null;

  const visiveis = expandida ? registros : registros.slice(0, 4);

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <Table2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{resultado.conjuntoLabel}</span>
          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
            {resultado.total}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 shrink-0 gap-1 px-2 text-[11px]"
          onClick={() => exportarResultadosExcel(resultado)}
        >
          <Download className="h-3 w-3" />
          Planilha
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse text-left text-[11px]">
          <thead>
            <tr className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              {colunas.map((coluna) => (
                <th key={coluna.campo} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">
                  {coluna.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((registro, indice) => (
              <tr key={registro.id || indice} className="border-t border-slate-100 text-slate-700">
                {colunas.map((coluna) => (
                  <td key={coluna.campo} className="whitespace-nowrap px-2.5 py-1.5">
                    {formatarValor(registro?.[coluna.campo])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {registros.length > 4 && (
        <button
          type="button"
          onClick={() => setExpandida((valor) => !valor)}
          className="flex w-full items-center justify-center gap-1 border-t border-slate-100 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
        >
          {expandida ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expandida ? 'Mostrar menos' : `Ver todos os ${registros.length} registros`}
        </button>
      )}
    </div>
  );
}