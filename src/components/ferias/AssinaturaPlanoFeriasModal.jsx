import React, { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Check } from 'lucide-react';
import { abreviarPostoGraduacao } from '@/components/folha-alteracoes/postoGraduacao.js';

function hojeISO() {
  const agora = new Date();
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function normalizar(valor) {
  return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export default function AssinaturaPlanoFeriasModal({ open, onOpenChange, signatarios = [], onConfirm }) {
  const [cidade, setCidade] = useState('');
  const [data, setData] = useState(hojeISO());
  const [busca, setBusca] = useState('');
  const [militarId, setMilitarId] = useState('');

  const selecionado = useMemo(
    () => signatarios.find((item) => item.id === militarId) || null,
    [signatarios, militarId],
  );

  const filtrados = useMemo(() => {
    const termo = normalizar(busca).trim();
    if (!termo) return signatarios.slice(0, 80);
    return signatarios
      .filter((item) => normalizar(item.nome).includes(termo) || normalizar(item.matricula).includes(termo))
      .slice(0, 80);
  }, [signatarios, busca]);

  const confirmar = () => {
    if (!data || !selecionado || !cidade.trim()) return;
    onConfirm({
      cidade: cidade.trim(),
      data,
      nome: selecionado.nome,
      posto: selecionado.posto,
      quadro: selecionado.quadro,
      matricula: selecionado.matricula,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Assinatura do plano</DialogTitle>
          <DialogDescription>
            Informe a data da assinatura e selecione o militar responsável. Os dados constam no fim do PDF.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cidade-assinatura">Cidade</Label>
            <Input
              id="cidade-assinatura"
              placeholder="Ex.: Campo Grande/MS"
              value={cidade}
              onChange={(event) => setCidade(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="data-assinatura">Data da assinatura</Label>
            <Input
              id="data-assinatura"
              type="date"
              value={data}
              onChange={(event) => setData(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="busca-signatario">Militar que irá assinar</Label>
            <Input
              id="busca-signatario"
              placeholder="Buscar por nome ou matrícula"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />
            <div className="max-h-56 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-100">
              {filtrados.length === 0 && (
                <p className="px-3 py-4 text-sm text-slate-500">Nenhum militar encontrado.</p>
              )}
              {filtrados.map((item) => {
                const ativo = item.id === militarId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMilitarId(item.id)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors ${ativo ? 'bg-[#1e3a5f]/10 text-[#1e3a5f]' : 'hover:bg-slate-50'}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{item.nome}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {[item.posto, item.quadro, item.matricula && 'Mat. ' + item.matricula].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {ativo && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {selecionado && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <p className="font-medium">
                {[selecionado.nome, abreviarPostoGraduacao(selecionado.posto), selecionado.quadro].filter(Boolean).join(' - ')}
              </p>
              <p className="text-xs text-slate-500">Matrícula: {selecionado.matricula || '—'}</p>
              <p className="mt-1 text-xs text-slate-500">{cidade.trim() || 'Cidade'}, {data.split('-').reverse().join('/')}</p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="bg-[#1e3a5f] hover:bg-[#2d4a6f]" disabled={!data || !selecionado || !cidade.trim()} onClick={confirmar}>
            Gerar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}