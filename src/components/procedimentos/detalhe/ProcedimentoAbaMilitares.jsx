import React from 'react';
import { UserCheck } from 'lucide-react';

export default function ProcedimentoAbaMilitares({ procedimento, envolvidos = [], podeEditar, onEditar }) {
  const encarregado = [procedimento.encarregado_posto, procedimento.encarregado_quadro, procedimento.encarregado_nome]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-700">
            <UserCheck className="h-3.5 w-3.5" /> Encarregado da apuração (quem conduz)
          </span>
          {podeEditar && (
            <button type="button" onClick={onEditar} className="text-xs font-semibold text-blue-700 hover:underline">
              Alterar
            </button>
          )}
        </div>
        <p className="mt-1 text-sm font-bold text-slate-900">{encarregado || 'Não definido'}</p>
        <p className="text-xs text-slate-600">
          {procedimento.encarregado_matricula ? `Mat. ${procedimento.encarregado_matricula}` : 'Matrícula não informada'}
        </p>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Envolvidos no fato ({envolvidos.length})
        </p>
        {envolvidos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
            Nenhum envolvido registrado.
          </p>
        ) : (
          <div className="space-y-2.5">
            {envolvidos.map((envolvido) => (
              <div key={envolvido.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">
                    {[envolvido.posto, envolvido.nome].filter(Boolean).join(' ') || 'Militar não identificado'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {envolvido.matricula ? `Mat. ${envolvido.matricula}` : 'Matrícula não informada'}
                    {envolvido.observacao ? ` · ${envolvido.observacao}` : ''}
                  </p>
                </div>
                <span className={`shrink-0 rounded-lg border px-3 py-1 text-xs font-bold ${envolvido.papel === 'Investigado' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-100 text-slate-700'}`}>
                  {envolvido.papel}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}