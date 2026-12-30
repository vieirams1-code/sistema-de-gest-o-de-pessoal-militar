import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Trash2 } from 'lucide-react';
import { excluirDuplicataPublicacao } from '@/services/correcaoPublicacaoClient';

export default function ExcluirDuplicataPublicacaoDialog({ open, registro, onClose, onSaved }) {
  const [confirmacao, setConfirmacao] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmacao('');
    setMotivo('');
    setErro('');
  }, [open, registro]);

  const nota = registro?.nota_para_bg || registro?.numero_bg || '';

  const confirmar = async () => {
    setErro('');
    if (!confirmacao.trim()) {
      setErro('Digite o número da nota para confirmar.');
      return;
    }
    if (motivo.trim().length < 5) {
      setErro('Informe o motivo da exclusão (mínimo 5 caracteres).');
      return;
    }
    setSalvando(true);
    try {
      const resultado = await excluirDuplicataPublicacao({
        publicacaoId: registro.id,
        motivo: motivo.trim(),
        confirmacao: confirmacao.trim(),
      });
      onSaved?.(resultado);
      onClose?.();
    } catch (e) {
      setErro(e.message || 'Falha ao excluir a duplicata.');
    } finally {
      setSalvando(false);
    }
  };

  if (!registro) return null;

  return (
    <Dialog open={open} onOpenChange={(valor) => { if (!valor) onClose?.(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Excluir registro duplicado</DialogTitle>
          <DialogDescription>
            A exclusão é lógica: o registro sai das listas, continua recuperável e o evento fica registrado no histórico.
          </DialogDescription>
        </DialogHeader>

        {erro && (
          <Alert variant="destructive">
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <p className="font-medium">{registro.militar_nome || 'Sem militar'}</p>
          <p className="text-xs text-slate-500">{registro.tipo || 'Publicação'}{registro.numero_bg ? ` · BG ${registro.numero_bg}` : ''}</p>
          <p className="mt-1 text-xs text-slate-600">Nota: {nota || '—'}</p>
        </div>

        <div className="space-y-1">
          <Label>Digite o número da nota para confirmar <span className="text-red-500">*</span></Label>
          <Input value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} placeholder="Número da nota" />
        </div>

        <div className="space-y-1">
          <Label>Motivo da exclusão <span className="text-red-500">*</span></Label>
          <Textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: nota lançada duas vezes no mesmo BG." />
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onClose?.()} disabled={salvando}>Cancelar</Button>
          <Button variant="destructive" onClick={confirmar} disabled={salvando}>
            <Trash2 className="mr-2 h-4 w-4" />
            {salvando ? 'Excluindo...' : 'Excluir duplicata'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}