import React from 'react';
import { UserCheck } from 'lucide-react';
import { formatarData, rotuloTipoPrazo } from '@/components/procedimentos/procedimentoConfig';

function Metadado({ label, valor }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</span>
      <p className="mt-0.5 break-words text-sm font-bold text-slate-800">{valor || '—'}</p>
    </div>
  );
}

export default function ProcedimentoAbaDadosGerais({ procedimento, envolvidos = [], onEditar, podeEditar }) {
  const encarregado = [procedimento.encarregado_posto, procedimento.encarregado_quadro, procedimento.encarregado_nome]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Encarregado da apuração</span>
            <p className="text-sm font-bold text-slate-900">{encarregado || 'Não definido'}</p>
            <p className="text-xs text-slate-600">
              {procedimento.encarregado_matricula ? `Mat. ${procedimento.encarregado_matricula}` : 'Matrícula não informada'}
            </p>
          </div>
        </div>
        {podeEditar && (
          <button
            type="button"
            onClick={onEditar}
            className="self-start text-xs font-semibold text-blue-700 hover:underline sm:self-center"
          >
            Alterar encarregado
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metadado label="Portaria" valor={procedimento.numero_portaria} />
        <Metadado label="Data da portaria" valor={formatarData(procedimento.data_portaria)} />
        <Metadado label="Instauração" valor={formatarData(procedimento.data_instauracao)} />
        <Metadado label="Unidade (OBM)" valor={procedimento.unidade} />
        <Metadado label="Contagem" valor={rotuloTipoPrazo(procedimento.tipo_prazo)} />
        <Metadado label="Prioridade" valor={procedimento.prioridade_risco} />
        <div className="col-span-2 sm:col-span-3">
          <Metadado label="Autoridade instauradora" valor={procedimento.autoridade_instauradora} />
        </div>
      </div>

      {procedimento.objeto && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Objeto / fato apurado</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{procedimento.objeto}</p>
        </div>
      )}

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Envolvidos ({envolvidos.length})
        </p>
        {envolvidos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
            Nenhum envolvido registrado.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {envolvidos.map((envolvido) => (
              <div key={envolvido.id} className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 text-xs text-slate-800">
                <span className="font-semibold">
                  {[envolvido.posto, envolvido.nome].filter(Boolean).join(' ') || 'Militar não identificado'}
                </span>
                <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${envolvido.papel === 'Investigado' ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-700'}`}>
                  {envolvido.papel}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {procedimento.observacoes && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Observações</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{procedimento.observacoes}</p>
        </div>
      )}
    </div>
  );
}