import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { listarDiasNaoUteis, criarDiaNaoUtil, excluirDiaNaoUtil } from '@/services/diaNaoUtilService';
import { formatarData } from '@/components/procedimentos/procedimentoConfig';

const TIPOS = ['Ponto Facultativo', 'Feriado Municipal', 'Feriado Estadual', 'Recesso'];

const paraISO = (data) => (
  `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
);

const deISO = (valor) => {
  const [ano, mes, dia] = String(valor || '').slice(0, 10).split('-').map(Number);
  return new Date(ano, (mes || 1) - 1, dia || 1);
};

export default function PontosFacultativosManager() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selecionada, setSelecionada] = useState(null);
  const [tipo, setTipo] = useState('Ponto Facultativo');
  const [descricao, setDescricao] = useState('');
  const [salvando, setSalvando] = useState(false);

  const { data: dias = [], isLoading } = useQuery({
    queryKey: ['dias-nao-uteis'],
    queryFn: listarDiasNaoUteis,
  });

  const ordenados = useMemo(
    () => [...dias].sort((a, b) => String(b.data || '').localeCompare(String(a.data || ''))),
    [dias],
  );

  const datasLancadas = useMemo(() => new Set(dias.map((dia) => String(dia.data || '').slice(0, 10))), [dias]);

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['dias-nao-uteis'] });
    queryClient.invalidateQueries({ queryKey: ['procedimentos-calendario'] });
  };

  const adicionar = async () => {
    if (!selecionada) {
      toast({ title: 'Escolha uma data no calendário.', variant: 'destructive' });
      return;
    }
    const data = paraISO(selecionada);
    if (datasLancadas.has(data)) {
      toast({ title: 'Esta data já está lançada.', variant: 'destructive' });
      return;
    }
    setSalvando(true);
    try {
      await criarDiaNaoUtil({ data, tipo, descricao });
      toast({ title: 'Dia não útil lançado.', description: formatarData(data) });
      setSelecionada(null);
      setDescricao('');
      invalidar();
    } catch (e) {
      toast({ title: 'Erro ao lançar o dia', description: e.message, variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  const remover = async (id) => {
    try {
      await excluirDiaNaoUtil(id);
      toast({ title: 'Dia não útil removido.' });
      invalidar();
    } catch (e) {
      toast({ title: 'Erro ao remover', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
          <CalendarOff className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-[#1e3a5f]">Pontos facultativos e dias não úteis</h2>
          <p className="mt-1 text-sm text-slate-500">
            Usados no cálculo dos prazos processuais em dias úteis. Feriados nacionais, de Mato Grosso do Sul e móveis já são considerados automaticamente.
          </p>
        </div>
      </header>

      <div className="grid gap-6 p-5 lg:grid-cols-[auto_1fr]">
        <div className="rounded-lg border border-slate-200 p-2">
          <Calendar
            mode="single"
            selected={selecionada}
            onSelect={setSelecionada}
            modifiers={{ lancado: [...datasLancadas].map(deISO) }}
            modifiersClassNames={{ lancado: 'bg-amber-100 text-amber-900 font-semibold' }}
          />
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Data selecionada</Label>
              <Input readOnly value={selecionada ? formatarData(paraISO(selecionada)) : ''} placeholder="Escolha no calendário" className="mt-1" />
            </div>
            <div>
              <Label>Tipo</Label>
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                {TIPOS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
          </div>

          <div>
            <Label>Descrição (opcional)</Label>
            <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: ponto facultativo do servidor público" className="mt-1" />
          </div>

          <Button onClick={adicionar} disabled={salvando || !selecionada}>
            <Plus className="mr-1.5 h-4 w-4" /> {salvando ? 'Lançando...' : 'Lançar dia não útil'}
          </Button>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Dias lançados ({ordenados.length})
            </p>
            {isLoading ? (
              <p className="text-sm text-slate-500">Carregando...</p>
            ) : ordenados.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                Nenhum dia não útil lançado.
              </p>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {ordenados.map((dia) => (
                  <li key={dia.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">{formatarData(dia.data)}</p>
                      <p className="truncate text-xs text-slate-500">
                        {dia.tipo}{dia.descricao ? ` · ${dia.descricao}` : ''}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0 text-red-600 hover:bg-red-50"
                      onClick={() => remover(dia.id)}
                      aria-label={`Remover ${formatarData(dia.data)}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}