import React from 'react';
import { Bell, Clock, Edit3, FileSignature, Lock, X } from 'lucide-react';
import { classeStatus, STATUS_ENCERRADOS } from '@/components/procedimentos/procedimentoConfig';

export default function ProcedimentoDetalheHeader({
  procedimento, totalPendencias, podeEditar, podeProrrogar, podePublicar,
  onEditar, onProrrogar, onNovaNota, onFechar,
}) {
  const encerrado = STATUS_ENCERRADOS.includes(procedimento.status);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
              {procedimento.tipo_procedimento}
            </span>
            <span className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${classeStatus(procedimento.status)}`}>
              {procedimento.status}
            </span>
            {totalPendencias > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                <Bell className="h-3.5 w-3.5" /> {totalPendencias} pendência(s) aberta(s)
              </span>
            )}
            {procedimento.sigiloso && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                <Lock className="h-3 w-3" /> Sigiloso
              </span>
            )}
          </div>

          <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
            Portaria {procedimento.numero_portaria || 'não informada'} ·{' '}
            <span className={procedimento.numero_procedimento ? 'font-semibold text-slate-600' : 'font-medium italic text-amber-600'}>
              {procedimento.numero_procedimento ? `NUP ${procedimento.numero_procedimento}` : 'NUP não informado'}
            </span>
          </h2>

          {procedimento.objeto && (
            <p className="max-w-3xl text-sm text-slate-600">{procedimento.objeto}</p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {podeProrrogar && !encerrado && (
            <button
              type="button"
              onClick={onProrrogar}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Clock className="h-4 w-4 text-amber-600" /> Prorrogar prazo
            </button>
          )}
          {podePublicar && (
            <button
              type="button"
              onClick={onNovaNota}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 sm:text-sm"
            >
              <FileSignature className="h-4 w-4" /> Nova Nota BG
            </button>
          )}
          {podeEditar && (
            <button
              type="button"
              onClick={onEditar}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:text-sm"
            >
              <Edit3 className="h-4 w-4" /> Editar
            </button>
          )}
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar ficha do procedimento"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
    </section>
  );
}