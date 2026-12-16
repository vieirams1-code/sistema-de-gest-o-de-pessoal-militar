import React, { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CalendarClock, ChevronDown, Users } from 'lucide-react';

const MODOS = [
  { valor: 'todos', rotulo: 'Todo o efetivo' },
  { valor: 'unidades', rotulo: 'Por unidade' },
  { valor: 'militar', rotulo: 'Militar específico' },
];

export default function FiltrosFolhaAlteracao({
  publico,
  onPublico,
  periodo,
  semestre,
  ano,
  anos,
  onSemestre,
  onAno,
  modo,
  onModo,
  unidades,
  unidadesSelecionadas,
  onToggleUnidade,
  onLimparUnidades,
  militares,
  militarId,
  onMilitar,
  buscaMilitar,
  onBuscaMilitar,
}) {
  const militaresFiltrados = useMemo(() => {
    const termo = String(buscaMilitar || '').trim().toLowerCase();
    if (!termo) return militares;
    return militares.filter((folha) => (
      String(folha.militar?.nome_completo || '').toLowerCase().includes(termo)
      || String(folha.militar?.matricula || '').includes(termo)
    ));
  }, [militares, buscaMilitar]);

  const militarSelecionado = militares.find((folha) => folha.id === militarId);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-40">
          <Label htmlFor="fap-publico" className="text-xs font-semibold uppercase tracking-wide text-slate-500">Modelo da folha</Label>
          <Select value={publico} onValueChange={onPublico}>
            <SelectTrigger id="fap-publico" className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="sargentos">Sargentos</SelectItem>
              <SelectItem value="oficiais">Oficiais</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Semestre</Label>
          <Select value={String(semestre)} onValueChange={(v) => onSemestre(Number(v))}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">1º semestre</SelectItem>
              <SelectItem value="2">2º semestre</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="w-32">
          <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ano</Label>
          <Select value={String(ano)} onValueChange={(v) => onAno(Number(v))}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              {anos.map((item) => <SelectItem key={item} value={String(item)}>{item}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="flex-1 min-w-[240px]">
          <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Abrangência</Label>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {MODOS.map((item) => (
              <Button
                key={item.valor}
                type="button"
                size="sm"
                variant={modo === item.valor ? 'default' : 'outline'}
                onClick={() => onModo(item.valor)}
              >
                {item.rotulo}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <CalendarClock className="h-4 w-4 text-slate-400" />
          <span>Prazo de envio à Diretoria de Pessoal: <strong className="text-slate-800">{periodo.prazoTexto}</strong></span>
        </div>
      </div>

      {modo === 'unidades' && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-slate-500" />
                  {unidadesSelecionadas.length
                    ? `${unidadesSelecionadas.length} unidade(s) selecionada(s)`
                    : 'Todas as unidades'}
                </span>
                <ChevronDown className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="max-h-80 w-72 overflow-y-auto p-2">
              {unidades.map((unidade) => (
                <label key={unidade} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
                  <Checkbox
                    checked={unidadesSelecionadas.includes(unidade)}
                    onCheckedChange={() => onToggleUnidade(unidade)}
                  />
                  <span>{unidade}</span>
                </label>
              ))}
            </PopoverContent>
          </Popover>
          {unidadesSelecionadas.length > 0 && (
            <Button variant="ghost" size="sm" onClick={onLimparUnidades}>Limpar</Button>
          )}
        </div>
      )}

      {modo === 'militar' && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="min-w-[280px] justify-between gap-2">
                <span className="truncate">
                  {militarSelecionado
                    ? `${militarSelecionado.identificacao}`
                    : 'Selecionar militar'}
                </span>
                <ChevronDown className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-96 p-2">
              <Input
                value={buscaMilitar}
                onChange={(e) => onBuscaMilitar(e.target.value)}
                placeholder="Buscar por nome ou matrícula"
                className="mb-2"
              />
              <div className="max-h-64 overflow-y-auto">
                {militaresFiltrados.length === 0 && (
                  <p className="px-2 py-3 text-sm text-slate-500">{publico === 'oficiais' ? 'Nenhum oficial ou aspirante encontrado.' : 'Nenhum sargento encontrado.'}</p>
                )}
                {militaresFiltrados.map((folha) => (
                  <button
                    key={folha.id}
                    type="button"
                    onClick={() => onMilitar(folha.id)}
                    className={`block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${militarId === folha.id ? 'bg-slate-100 font-medium' : ''}`}
                  >
                    {folha.identificacao}
                    <span className="block text-xs text-slate-500">{folha.unidade}</span>
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      )}
    </div>
  );
}
