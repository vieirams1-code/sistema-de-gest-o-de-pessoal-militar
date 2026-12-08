import React from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Eye, Printer } from 'lucide-react';

export default function ListaFolhasAlteracao({
  folhas,
  selecionados,
  onToggle,
  onToggleTodos,
  onVisualizar,
  onImprimirSelecionados,
  onImprimirFolha,
}) {
  const todosSelecionados = folhas.length > 0 && selecionados.length === folhas.length;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
          <Checkbox checked={todosSelecionados} onCheckedChange={onToggleTodos} />
          Selecionar todos ({folhas.length})
        </label>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">{selecionados.length} selecionado(s)</span>
          <Button size="sm" onClick={onImprimirSelecionados} disabled={selecionados.length === 0}>
            <Printer className="h-4 w-4" />
            Imprimir selecionados
          </Button>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {folhas.map((folha) => (
          <div key={folha.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-slate-50/70">
            <Checkbox checked={selecionados.includes(folha.id)} onCheckedChange={() => onToggle(folha.id)} />
            <div className="min-w-[240px] flex-1">
              <p className="text-sm font-medium text-slate-800">{folha.identificacao}</p>
              <p className="text-xs text-slate-500">{folha.unidade || 'Lotação não informada'}</p>
            </div>
            <div className="w-32 text-xs text-slate-600">
              <span className="block text-[10px] uppercase tracking-wide text-slate-400">Comportamento</span>
              {folha.comportamento}
            </div>
            <div className="flex items-center gap-1.5">
              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">
                {folha.totais.punicoes} pun.
              </Badge>
              <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                {folha.totais.elogios} elog.
              </Badge>
              <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">
                {folha.totais.cursos} cursos
              </Badge>
            </div>
            <Button size="sm" variant="ghost" onClick={() => onVisualizar(folha)}>
              <Eye className="h-4 w-4" />
              Ver
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onImprimirFolha(folha)} title="Imprimir esta folha">
              <Printer className="h-4 w-4" />
            </Button>
          </div>
        ))}

        {folhas.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-slate-500">
            Nenhum sargento encontrado para a seleção.
          </p>
        )}
      </div>
    </div>
  );
}