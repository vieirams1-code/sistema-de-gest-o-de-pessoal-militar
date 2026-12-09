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
import { feriadosDoAno } from '@/utils/prazos/diasNaoUteis';
import FeriadosAutomaticosLista from '@/components/configuracoes/FeriadosAutomaticosLista';

const TIPOS = ['Ponto Facultativo', 'Feriado Municipal', 'Feriado Estadual', 'Recesso'];
const ANO_ATUAL = new Date().getFullYear();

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

  const feriadosPorData = useMemo(() => {
    const mapa = new Map();
    [ANO_ATUAL - 1, ANO_ATUAL, ANO_ATUAL + 1, ANO_ATUAL + 2].forEach((ano) => {
      feriadosDoAno(ano).forEach((feriado) => mapa.set(feriado.data, feriado));
    });
    return mapa;
  }, []);

  const datasFeriado = useMemo(() => [...feriadosPorData.keys()].map(deISO), [feriadosPorData]);
  const ordenados = useMemo(
    () => [...dias].sort((a, b) => String(b.data || '').localeCompare(String(a.data || ''))),
    [dias],
  );
  const datasLancadas = useMemo(() => new Set(dias.map((dia) => String(dia.data || '').slice(0, 10))), [dias]);
  const dataSelecionada = selecionada ? paraISO(selecionada) : '';
  const feriadoSelecionado = dataSelecionada ? feriadosPorData.get(dataSelecionada) : null;
  const anoReferencia = selecionada?.getFullYear() || ANO_ATUAL;
  const feriadosAno = useMemo(() => feriadosDoAno(anoReferencia), [anoReferencia]);

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['dias-nao-uteis'] });
    queryClient.invalidateQueries({ queryKey: ['procedimentos-calendario'] });
  };

  const adicionar = async () => {
    if (!selecionada) {
      toast({ title: 'Escolha uma data no calendário.', variant: 'destructive' });
      return;
    }
    if (feriadoSelecionado) {
      toast({
        title: 'Esta data já é feriado',
        description: `${feriadoSelecionado.nome} (${feriadoSelecionado.tipo}) — considerada automaticamente.`,
        variant: 'destructive',
      });
      return;
    }
    if (datasLancadas.has(dataSelecionada)) {
      toast({ title: 'Esta data já está lançada.', variant: 'destructive' });
      return;
    }
    setSalvando(true);
    try {
      await criarDiaNaoUtil({ data: dataSelecionada, tipo, descricao });
      toast({ title: 'Dia não útil lançado.', description: formatarData(dataSelecionada) });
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
            Feriados nacionais, de Mato Grosso do Sul e móveis já entram automaticamente. Lance aqui apenas os pontos facultativos e feriados municipais.
          </p>
        </div>
      </header>

      <div className="grid gap-6 p-5 lg:grid-cols-[auto_1fr]">
        <div>
          <div className="rounded-lg border border-slate-200 p-2">
            <Calendar
              mode="single"
              selected={selecionada}
              onSelect={setSelecionada}
              modifiers={{ feriado: datasFeriado, lancado: [...datasLancadas].map(deISO) }}
              modifiersClassNames={{
                feriado: 'bg-blue-50 text-blue-800 font-semibold',
                lancado: 'bg-amber-100 text-amber-900 font-semibold',
              }}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-100 ring-1 ring-inset ring-blue-300" /> Feriado automático
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-200" /> Lançado por você
            </span>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Data selecionada</Label>
              <Input readOnly value={dataSelecionada ? formatarData(dataSelecionada) : ''} placeholder="Escolha no calendário" className="mt-1" />
              {feriadoSelecionado && (
                <p className="mt-1.5 rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-800">
                  {feriadoSelecionado.nome} — {feriadoSelecionado.tipo}. Já considerada automaticamente.
                </p>
              )}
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

          <Button onClick={adicionar} disabled={salvando || !selecionada || Boolean(feriadoSelecionado)}>
            <Plus className="mr-1.5 h-4 w-4" /> {salvando ? 'Lançando...' : 'Lançar dia não útil'}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 border-t border-slate-100 p-5 sm:grid-cols-2">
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

        <FeriadosAutomaticosLista ano={anoReferencia} feriados={feriadosAno} />
      </div>
    </section>
  );
}