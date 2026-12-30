import React, { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { History, Save, X } from 'lucide-react';
import CorrecaoPublicacaoCampos from './CorrecaoPublicacaoCampos';
import HistoricoCorrecaoPublicacao from './HistoricoCorrecaoPublicacao';
import { corrigirPublicacao } from '@/services/correcaoPublicacaoClient';

const CAMPOS_FORMULARIO = [
  'tipo', 'data_publicacao', 'status', 'nota_para_bg', 'numero_bg', 'data_bg', 'doems_edicao_numero',
  'texto_publicacao', 'observacoes',
  'militar_id', 'militar_nome', 'militar_posto', 'militar_matricula',
  'curso_nome', 'curso_instituicao', 'curso_carga_horaria', 'curso_data_inicio', 'curso_data_fim',
  'trabalho_profissional_titulo',
];

export default function CorrecaoPublicacaoModal({ open, registro, onClose, onSaved }) {
  const [form, setForm] = useState({});
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [versaoHistorico, setVersaoHistorico] = useState(0);

  useEffect(() => {
    if (!open || !registro) return;
    setForm(CAMPOS_FORMULARIO.reduce((acc, campo) => ({ ...acc, [campo]: registro[campo] ?? '' }), {}));
    setMotivo('');
    setErro('');
    setMostrarHistorico(false);
  }, [open, registro]);

  const identificacao = useMemo(() => {
    if (!registro) return '';
    const partes = [
      registro.militar_nome_institucional || registro.militar_nome,
      registro.tipo,
      registro.numero_bg ? `BG ${registro.numero_bg}` : '',
    ].filter(Boolean);
    return partes.join(' · ');
  }, [registro]);

  const setCampo = (campo, valor) => setForm((atual) => ({ ...atual, [campo]: valor }));

  const aplicarMilitar = (snapshot = {}) => {
    setForm((atual) => ({
      ...atual,
      militar_id: snapshot.id || '',
      militar_nome: snapshot.militar_nome || snapshot.nome_completo || '',
      militar_posto: snapshot.militar_posto || snapshot.posto_graduacao || '',
      militar_matricula: snapshot.militar_matricula || snapshot.matricula || '',
    }));
  };

  const salvar = async () => {
    setErro('');
    if (motivo.trim().length < 5) {
      setErro('Descreva o motivo da correção (mínimo 5 caracteres).');
      return;
    }
    setSalvando(true);
    try {
      const resultado = await corrigirPublicacao({
        publicacaoId: registro.id,
        motivo: motivo.trim(),
        alteracoes: form,
      });
      setVersaoHistorico((valor) => valor + 1);
      onSaved?.(resultado);
      onClose?.();
    } catch (e) {
      setErro(e.message || 'Falha ao salvar a correção.');
    } finally {
      setSalvando(false);
    }
  };

  if (!registro) return null;

  return (
    <Dialog open={open} onOpenChange={(valor) => { if (!valor) onClose?.(); }}>
      <DialogContent className="max-h-[92vh] w-[95vw] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Corrigir publicação</DialogTitle>
          <DialogDescription>
            A correção é aplicada no próprio registro, preserva anexos e vínculos e registra histórico com valor anterior, valor novo e motivo.
          </DialogDescription>
        </DialogHeader>

        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">{identificacao}</p>

        {erro && (
          <Alert variant="destructive">
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}

        <CorrecaoPublicacaoCampos form={form} onChange={setCampo} onMilitarSelect={aplicarMilitar} />

        <div className="space-y-1">
          <Label>Motivo da correção <span className="text-red-500">*</span></Label>
          <Textarea
            rows={3}
            placeholder="Ex.: texto substituído pelo texto integral publicado no BG nº 1718."
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={salvar} disabled={salvando}>
            <Save className="mr-2 h-4 w-4" />
            {salvando ? 'Salvando...' : 'Salvar correção'}
          </Button>
          <Button variant="outline" onClick={() => onClose?.()} disabled={salvando}>
            <X className="mr-2 h-4 w-4" />Cancelar
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMostrarHistorico((valor) => !valor)}>
            <History className="mr-2 h-4 w-4" />
            {mostrarHistorico ? 'Ocultar histórico' : 'Ver histórico de correções'}
          </Button>
        </div>

        {mostrarHistorico && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <HistoricoCorrecaoPublicacao publicacaoId={registro.id} versao={versaoHistorico} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}