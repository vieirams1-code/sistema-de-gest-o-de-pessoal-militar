import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            Prazo atual: <strong>{formatarData(base)}</strong> · {procedimento?.numero_procedimento || 'sem número'}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Dias de prorrogação</Label>
              <Input type="number" min="1" value={dias} onChange={(e) => setDias(e.target.value)} className="mt-1" />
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
          <p className="text-sm text-slate-700">
            Novo prazo final: <strong>{formatarData(novoPrazo)}</strong>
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