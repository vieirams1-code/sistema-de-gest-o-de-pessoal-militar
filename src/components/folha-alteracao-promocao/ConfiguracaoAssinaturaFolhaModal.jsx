import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import SeletorAssinanteMilitar, {
  montarPostoQuadro,
  resolverMatriculaAssinante,
} from '@/components/folha-alteracao-promocao/SeletorAssinanteMilitar';

export default function ConfiguracaoAssinaturaFolhaModal({ open, onOpenChange, valor, onSalvar }) {
  const [form, setForm] = useState(valor || {});
  const [assinante, setAssinante] = useState(null);

  useEffect(() => {
    if (!open) return;
    setForm(valor || {});
    setAssinante(valor?.assinante || null);
  }, [open, valor]);

  const atualizar = (chave, conteudo) => setForm((prev) => ({ ...prev, [chave]: conteudo }));

  const cargo = String(form.funcao || '').trim();
  const podeSalvar = Boolean(assinante?.id) && Boolean(cargo);

  const salvar = () => {
    onSalvar({
      ...form,
      militar_id: assinante?.id || '',
      assinante: assinante || null,
      nome: String(assinante?.nome_completo || '').trim(),
      posto: String(assinante?.posto_graduacao || '').trim(),
      posto_quadro: montarPostoQuadro(assinante || {}),
      quadro: String(assinante?.quadro || '').trim(),
      matricula: resolverMatriculaAssinante(assinante || {}),
      funcao: cargo,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Assinatura da folha</DialogTitle>
          <DialogDescription>
            Selecione o militar do efetivo que assina e informe o cargo. Os dados são impressos ao final de cada folha.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="fap-local">Local da assinatura</Label>
              <Input
                id="fap-local"
                value={form.local || ''}
                onChange={(e) => atualizar('local', e.target.value)}
                placeholder="Campo Grande - MS"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="fap-data">Data</Label>
              <Input
                id="fap-data"
                type="date"
                value={form.data || ''}
                onChange={(e) => atualizar('data', e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div>
            <Label>Militar assinante</Label>
            <div className="mt-1">
              <SeletorAssinanteMilitar militar={assinante} onSelecionar={setAssinante} />
            </div>
            {assinante?.id && (
              <p className="mt-1 text-xs text-slate-500">
                Matrícula {resolverMatriculaAssinante(assinante) || '—'}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="fap-funcao">Cargo / função do assinante</Label>
            <Input
              id="fap-funcao"
              value={form.funcao || ''}
              onChange={(e) => atualizar('funcao', e.target.value)}
              placeholder="Comandante do 1ºSGBM/1º GBM"
              className="mt-1"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={!podeSalvar}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}