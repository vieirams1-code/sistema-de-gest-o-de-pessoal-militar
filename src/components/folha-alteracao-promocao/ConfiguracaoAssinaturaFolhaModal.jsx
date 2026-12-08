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

const CAMPOS = [
  { chave: 'local', rotulo: 'Local da assinatura', placeholder: 'Campo Grande - MS' },
  { chave: 'nome', rotulo: 'Nome do comandante/assinante', placeholder: 'Rodrigo Araújo Lima' },
  { chave: 'posto', rotulo: 'Posto e quadro', placeholder: 'CAP QOBM' },
  { chave: 'matricula', rotulo: 'Matrícula', placeholder: '112.813-022' },
  { chave: 'funcao', rotulo: 'Função', placeholder: 'Comandante do 1ºSGBM/1º GBM' },
];

export default function ConfiguracaoAssinaturaFolhaModal({ open, onOpenChange, valor, onSalvar }) {
  const [form, setForm] = useState(valor || {});

  useEffect(() => {
    if (open) setForm(valor || {});
  }, [open, valor]);

  const atualizar = (chave, conteudo) => setForm((prev) => ({ ...prev, [chave]: conteudo }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Assinatura da folha</DialogTitle>
          <DialogDescription>
            Dados impressos no rodapé de cada folha gerada.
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

          {CAMPOS.filter((campo) => campo.chave !== 'local').map((campo) => (
            <div key={campo.chave}>
              <Label htmlFor={`fap-${campo.chave}`}>{campo.rotulo}</Label>
              <Input
                id={`fap-${campo.chave}`}
                value={form[campo.chave] || ''}
                onChange={(e) => atualizar(campo.chave, e.target.value)}
                placeholder={campo.placeholder}
                className="mt-1"
              />
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => { onSalvar(form); onOpenChange(false); }}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}