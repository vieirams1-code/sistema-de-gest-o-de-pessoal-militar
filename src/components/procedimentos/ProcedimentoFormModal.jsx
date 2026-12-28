import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { UserCheck, Users } from 'lucide-react';
import MilitarSelector from '@/components/atestado/MilitarSelector';
import EnvolvidosEditor from '@/components/procedimentos/EnvolvidosEditor';
import { criarProcedimentoEscopado, atualizarProcedimentoEscopado, obterCalendarioPrazos } from '@/services/procedimentosEscopadoClient';
import { TIPOS_PROCEDIMENTO, STATUS_PROCEDIMENTO, PRIORIDADES, TIPOS_PRAZO } from '@/components/procedimentos/procedimentoConfig';
import { montarCalendario, somarDias } from '@/utils/prazos/diasNaoUteis';

const FORM_INICIAL = {
  tipo_procedimento: 'PAD',
  numero_procedimento: '',
  numero_portaria: '',
  data_portaria: '',
  data_instauracao: '',
  prazo_inicial_dias: 60,
  tipo_prazo: 'corridos',
  prazo_final: '',
  autoridade_instauradora: '',
  encarregado_id: '',
  encarregado_nome: '',
  encarregado_posto: '',
  encarregado_quadro: '',
  encarregado_matricula: '',
  unidade: '',
  objeto: '',
  sigiloso: false,
  prioridade_risco: 'Média',
  status: 'Instaurado',
  resultado_solucao: '',
  observacoes: '',
};

export default function ProcedimentoFormModal({ open, onOpenChange, procedimento, envolvidos = [], onSaved }) {
  const { toast } = useToast();
  const [form, setForm] = useState(FORM_INICIAL);
  const [envolvidosForm, setEnvolvidosForm] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const temProrrogacoes = Number(procedimento?.prorrogacoes_count || 0) > 0;

  const anoBase = Number(String(form.data_portaria || '').slice(0, 4)) || new Date().getFullYear();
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

  useEffect(() => {
    if (!open) return;
    setForm({ ...FORM_INICIAL, ...(procedimento || {}) });
    setEnvolvidosForm((envolvidos || []).map((e) => ({ ...e })));
  }, [open, procedimento]);

  const alterar = (campo, valor) => {
    setForm((prev) => {
      const proximo = { ...prev, [campo]: valor };
      if (['data_portaria', 'prazo_inicial_dias', 'tipo_prazo'].includes(campo) && !procedimento) {
        proximo.prazo_final = somarDias(
          proximo.data_portaria,
          proximo.prazo_inicial_dias,
          proximo.tipo_prazo,
          diasNaoUteis,
        );
      }
      return proximo;
    });
  };

  const handleSalvar = async () => {
    if (!form.tipo_procedimento) {
      toast({ title: 'Informe o tipo do procedimento.', variant: 'destructive' });
      return;
    }
    setSalvando(true);
    try {
      const payload = {
        ...form,
        // A instauração acompanha a data da portaria (campo único no cadastro).
        data_instauracao: form.data_portaria || form.data_instauracao || '',
        prazo_inicial_dias: Number(form.prazo_inicial_dias || 0),
        envolvidos: envolvidosForm,
      };
      if (procedimento?.id) {
        await atualizarProcedimentoEscopado(procedimento.id, payload);
      } else {
        await criarProcedimentoEscopado(payload);
      }
      toast({ title: procedimento?.id ? 'Procedimento atualizado.' : 'Procedimento cadastrado.' });
      onOpenChange(false);
      onSaved?.();
    } catch (e) {
      toast({ title: 'Erro ao salvar procedimento', description: e.message, variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{procedimento?.id ? 'Editar procedimento' : 'Novo procedimento'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Tipo *</Label>
              <Select value={form.tipo_procedimento} onValueChange={(v) => alterar('tipo_procedimento', v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIPOS_PROCEDIMENTO.map((tipo) => <SelectItem key={tipo} value={tipo}>{tipo}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Nº do procedimento</Label>
              <Input value={form.numero_procedimento} onChange={(e) => alterar('numero_procedimento', e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Nº da portaria</Label>
              <Input value={form.numero_portaria} onChange={(e) => alterar('numero_portaria', e.target.value)} className="mt-1" />
            </div>
          </div>

          <p className="text-xs text-slate-500">Informe os dados da portaria já emitida. Na ficha, você poderá gerar a publicação para o boletim.</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Data da portaria</Label>
              <Input type="date" value={form.data_portaria || ''} onChange={(e) => alterar('data_portaria', e.target.value)} className="mt-1" />
              <p className="mt-1 text-xs text-slate-500">A contagem do prazo inicial começa nesta data.</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Prazo inicial (dias)</Label>
              <Input
                type="number"
                min="0"
                disabled={temProrrogacoes}
                value={form.prazo_inicial_dias}
                onChange={(e) => alterar('prazo_inicial_dias', e.target.value)}
                className="mt-1 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <div>
              <Label>Contagem do prazo</Label>
              <Select value={form.tipo_prazo || 'corridos'} onValueChange={(v) => alterar('tipo_prazo', v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIPOS_PRAZO.map((tipo) => <SelectItem key={tipo.value} value={tipo.value}>{tipo.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Prazo final</Label>
              <Input
                type="date"
                disabled={temProrrogacoes}
                value={form.prazo_final || ''}
                onChange={(e) => alterar('prazo_final', e.target.value)}
                className="mt-1 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          {temProrrogacoes && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Este procedimento já possui {procedimento?.prorrogacoes_count} prorrogação(ões) registrada(s). O prazo inicial e o prazo final ficam bloqueados para preservar o histórico — use <strong>Prorrogar prazo</strong> na ficha para estender a data final.
            </p>
          )}

          {form.tipo_prazo === 'uteis' && (
            <p className="text-xs text-slate-500">
              Em dias úteis, sábados, domingos, feriados nacionais e de Mato Grosso do Sul e os pontos facultativos lançados em Configurações não são contados.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Autoridade instauradora</Label>
              <Input value={form.autoridade_instauradora} onChange={(e) => alterar('autoridade_instauradora', e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Unidade</Label>
              <Input value={form.unidade} onChange={(e) => alterar('unidade', e.target.value)} className="mt-1" />
            </div>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
            <div className="mb-3 flex items-start gap-2">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-900">
                  Encarregado da apuração (quem conduz)
                </p>
                <p className="text-xs text-blue-700">Militar responsável por conduzir o procedimento.</p>
              </div>
            </div>
            <div className="rounded-lg bg-white p-1">
              <MilitarSelector
                value={form.encarregado_id}
                onChange={(_, valor) => alterar('encarregado_id', valor || '')}
                onMilitarSelect={(militar) => {
                  setForm((prev) => ({
                    ...prev,
                    encarregado_id: militar?.id || '',
                    encarregado_nome: militar?.nome_completo || militar?.nome_guerra || '',
                    encarregado_posto: militar?.posto_graduacao || '',
                    encarregado_quadro: militar?.quadro || '',
                    encarregado_matricula: militar?.matricula || '',
                  }));
                }}
              />
            </div>
          </div>

          <div>
            <Label>Objeto / fato apurado</Label>
            <Textarea rows={3} value={form.objeto} onChange={(e) => alterar('objeto', e.target.value)} className="mt-1" />
          </div>

          <div>
            <div className="mb-2 flex items-start gap-2">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
              <div>
                <Label className="block">Envolvidos no fato ({envolvidosForm.length})</Label>
                <p className="text-xs text-slate-500">
                  Investigados, testemunhas e demais participantes — separados do encarregado.
                </p>
              </div>
            </div>
            <EnvolvidosEditor envolvidos={envolvidosForm} onChange={setEnvolvidosForm} />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => alterar('status', v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUS_PROCEDIMENTO.map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Prioridade / risco</Label>
              <Select value={form.prioridade_risco} onValueChange={(v) => alterar('prioridade_risco', v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PRIORIDADES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col justify-end gap-1">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.sigiloso === true}
                  onChange={(e) => alterar('sigiloso', e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Procedimento sigiloso
              </label>
              <p className="text-[11px] text-slate-500">
                Sinaliza o procedimento na listagem. Não impede o registro do ato no RP.
              </p>
            </div>
          </div>

          <div>
            <Label>Observações</Label>
            <Textarea rows={2} value={form.observacoes} onChange={(e) => alterar('observacoes', e.target.value)} className="mt-1" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>Cancelar</Button>
          <Button onClick={handleSalvar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Salvar procedimento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}