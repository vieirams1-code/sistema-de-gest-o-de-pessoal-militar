import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';

export default function ProcedimentoProximasAcoes({ pendencias = [], podeVerPublicacoes, onAcao }) {
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
        <Sparkles className="h-4 w-4 text-blue-600" /> Próximas ações recomendadas
      </h3>

      {pendencias.length === 0 ? (
        <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
          <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-600" />
          <p className="text-sm font-bold text-emerald-900">Tudo em dia!</p>
          <p className="text-xs text-emerald-700">Não há notas pendentes nem campos obrigatórios faltando.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {pendencias.map((item) => (
            <div
              key={item.id}
              className={`space-y-2 rounded-xl border p-3.5 ${item.nivel === 'warning' ? 'border-amber-200 bg-amber-50/70' : 'border-slate-200 bg-slate-50'}`}
            >
              <p className="text-xs font-bold text-slate-900">{item.titulo}</p>
              <p className="text-[11px] leading-relaxed text-slate-600">{item.descricao}</p>

              {item.acao === 'abrir-publicacao' && podeVerPublicacoes ? (
                <Link
                  to={`/Publicacoes?publicacao_id=${encodeURIComponent(item.publicacao.id)}`}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                >
                  {item.rotulo} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : item.acao === 'abrir-publicacao' ? (
                <p className="text-[11px] font-medium text-slate-500">Acompanhe a nota no Controle de Publicações.</p>
              ) : (
                <button
                  type="button"
                  onClick={() => onAcao(item)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                >
                  {item.rotulo} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}