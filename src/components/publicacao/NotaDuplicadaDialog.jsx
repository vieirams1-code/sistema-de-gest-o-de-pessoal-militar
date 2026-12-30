import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

const texto = (valor) => String(valor ?? '').trim();

function Linha({ rotulo, valor }) {
  if (!texto(valor)) return null;
  return (
    <div className="flex flex-col gap-0.5 border-b border-slate-100 py-1.5 last:border-0 sm:flex-row sm:justify-between sm:gap-4">
      <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{rotulo}</span>
      <span className="text-sm text-slate-800 sm:text-right">{valor}</span>
    </div>
  );
}

/**
 * Bloqueio de nota duplicada: mostra o registro que já usa o número e oferece
 * abrir a publicação existente (ou vincular os militares selecionados a ela).
 */
export default function NotaDuplicadaDialog({
  open,
  conflito,
  onClose,
  onVincularMilitares = null,
  vincularLabel = '',
  vincularPendente = false,
}) {
  const existente = conflito || {};
  const nota = texto(existente.nota_para_bg);
  const hrefExistente = existente.id
    ? `/CadastrarRegistroRP?id=${existente.id}`
    : null;
  const bg = [texto(existente.numero_bg), texto(existente.data_bg)].filter(Boolean).join(' de ');

  return (
    <Dialog open={open} onOpenChange={(aberto) => { if (!aberto) onClose?.(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-700">
            <AlertTriangle className="h-5 w-5" />
            Já existe publicação com a nota {nota || 'informada'}
          </DialogTitle>
          <DialogDescription>
            A nota para BG é única entre as publicações não excluídas. Nenhum registro foi criado.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <Linha rotulo="Militar vinculado" valor={existente.militar_nome} />
          <Linha rotulo="Tipo" valor={existente.tipo} />
          <Linha rotulo="BG / BR" valor={bg} />
          <Linha rotulo="Data da publicação" valor={existente.data_publicacao} />
          <Linha rotulo="Status" valor={existente.status} />
          <Linha rotulo="Nota" valor={nota} />
        </div>

        <p className="text-xs text-slate-500">
          Se for uma nota coletiva, vincule os militares que faltam à publicação existente em vez de criar outra com o mesmo número.
        </p>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={onClose}>Fechar</Button>
          {onVincularMilitares && (
            <Button type="button" variant="secondary" onClick={onVincularMilitares} disabled={vincularPendente}>
              <Link2 className="mr-2 h-4 w-4" />
              {vincularPendente ? 'Vinculando…' : (vincularLabel || 'Vincular militares à publicação existente')}
            </Button>
          )}
          {hrefExistente && (
            <Button asChild>
              <Link to={hrefExistente} onClick={onClose}>
                <ExternalLink className="mr-2 h-4 w-4" />
                Abrir publicação existente
              </Link>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}