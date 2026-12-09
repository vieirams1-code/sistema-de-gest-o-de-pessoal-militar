import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ArrowRight } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { registrarPrazoProcedimentoEscopado, obterCalendarioPrazos } from '@/services/procedimentosEscopadoClient';
import { formatarData, TIPOS_PRAZO } from '@/components/procedimentos/procedimentoConfig';
import { montarCalendario, somarDias } from '@/utils/prazos/diasNaoUteis';

export default function ProrrogarPrazoModal({ open, onOpenChange, procedimento, gerarPublicacao, onSaved }) {
  const { toast } = useToast();
  const [dias, setDias] = useState(30);
  const [tipoPrazo, setTipoPrazo] = useState('corridos');
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDias(30);
    setTipoPrazo(procedimento?.tipo_prazo === 'uteis' ? 'uteis' : 'corridos');
    setMotivo('');
  }, [open, procedimento?.id]);

  const base = procedimento?.prazo_final || procedimento?.data_instauracao || '';
  const anoBase = Number(String(base || '').slice(0, 4)) || new Date().getFullYear();
  const { data: diasLancados = [] } = useQuery({
    queryKey: ['procedimentos-calendario', anoBase],
    queryFn: () => obterCalendarioPrazos([anoBase, anoBase + 1]),
    staleTime: 5 * 60 * 1000,
    enabled: open,
  });
  const diasNaoUteis = useMemo(() => {
    const datas = new Set();
    [anoBase, anoBase + 1].forEach((ano) => montarCalendario(ano, diasLancados).forEach((dia) => datas.add(dia)));
    return datas;
  }, [anoBase, diasLancados]);

  const novoPrazo = somarDias(base, dias, tipoPrazo, diasNaoUteis);
  const totalProrrogacoes = Number(procedimento?.prorrogacoes_count || 0);

  const handleSalvar = async () => {
    if (!Number.isInteger(Number(dias)) || Number(dias) <= 0) {
      toast({ title: 'Informe a quantidade de dias.', variant: 'destructive' });
      return;
    }
    setSalvando(true);
    try {
      const { prazo } = await registrarPrazoProcedimentoEscopado(procedimento.id, { dias: Number(dias), motivo, tipo_prazo: tipoPrazo });
      toast({ title: 'Prorrogação registrada.', description: `Novo prazo final: ${formatarData(novoPrazo)}` });
      onOpenChange(false);
      onSaved?.(prazo);
    } catch (e) {
      toast({ title: 'Erro ao prorrogar prazo', description: e.message, variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{gerarPublicacao ? 'Publicação de prorrogação de prazo' : 'Prorrogar prazo'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Dias de prorrogação</Label>
              <div className="mb-2 mt-1 flex flex-wrap gap-2">
                {[15, 20, 30, 60].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDias(preset)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${Number(dias) === preset ? 'border-amber-500 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
                  >
                    +{preset}d
                  </button>
                ))}
              </div>
              <Input type="number" min="1" value={dias} onChange={(e) => setDias(e.target.value)} />
            </div>
            <div>
              <Label>Contagem do prazo</Label>
              <select
                value={tipoPrazo}
                onChange={(e) => setTipoPrazo(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
              >
                {TIPOS_PRAZO.map((tipo) => <option key={tipo.value} value={tipo.value}>{tipo.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <Label>Motivo / fundamento</Label>
            <Textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="mt-1" placeholder="Ex.: complexidade da instrução, diligências pendentes..." />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <span className="text-[11px] font-semibold uppercase text-slate-400">De</span>
              <p className="text-sm font-bold text-slate-700">{formatarData(base)}</p>
            </div>
            <div className="flex flex-col items-center">
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-700">+{dias || 0} dias</span>
              <ArrowRight className="mt-1 h-4 w-4 text-slate-400" />
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold uppercase text-emerald-600">Novo prazo final</span>
              <p className="text-base font-extrabold text-emerald-700">{formatarData(novoPrazo)}</p>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Esta será a {totalProrrogacoes + 1}ª prorrogação · {procedimento?.numero_procedimento || 'sem número'}.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>Cancelar</Button>
          <Button onClick={handleSalvar} disabled={salvando}>{salvando ? 'Registrando...' : gerarPublicacao ? 'Registrar e abrir publicação' : 'Registrar prorrogação'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}