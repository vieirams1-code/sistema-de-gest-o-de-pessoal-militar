import React from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, FileSignature, Plus } from 'lucide-react';
import { formatarData, rotuloTipoPrazo } from '@/components/procedimentos/procedimentoConfig';

export default function ProcedimentoAbaPrazos({
  prazos = [], totalDias, totalProrrogacoes, prazosPendentes, podeProrrogar, podePublicar,
  onProrrogar, onGerarNota,
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          Total acumulado: <strong>{totalDias} dias</strong> ({totalProrrogacoes} prorrogação(ões))
        </p>
        {podeProrrogar && (
          <button
            type="button"
            onClick={onProrrogar}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            <Plus className="h-3.5 w-3.5" /> Nova prorrogação
          </button>
        )}
      </div>

      {prazos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
          Sem prazos registrados.
        </p>
      ) : (
        <div className="space-y-3">
          {prazos.map((prazo) => {
            const pendente = prazo.tipo === 'Prorrogação' && prazosPendentes.has(prazo.id);
            return (
              <div
                key={prazo.id}
                className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${pendente ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-white'}`}
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    {prazo.tipo} · +{prazo.dias || 0} dias · até {formatarData(prazo.data_fim)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {rotuloTipoPrazo(prazo.tipo_prazo)} · início {formatarData(prazo.data_inicio)}
                  </p>
                  {prazo.motivo && <p className="text-xs text-slate-600">{prazo.motivo}</p>}
                  {pendente ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> Publicação da prorrogação pendente no BG
                    </span>
                  ) : prazo.tipo === 'Prorrogação' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Sem pendência de nota
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                      <CalendarClock className="h-3.5 w-3.5" /> Prazo inicial
                    </span>
                  )}
                </div>

                {pendente && podePublicar && (
                  <button
                    type="button"
                    onClick={() => onGerarNota(prazo)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <FileSignature className="h-3.5 w-3.5" /> Gerar Nota BG agora
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}