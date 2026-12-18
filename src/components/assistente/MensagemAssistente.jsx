import React from 'react';
import { AlertTriangle, Paperclip } from 'lucide-react';
import MascoteAvatar from '@/components/assistente/MascoteAvatar';
import TabelaResultadoAssistente from '@/components/assistente/TabelaResultadoAssistente';

export default function MensagemAssistente({ mensagem, expandida = false }) {
  if (mensagem.autor === 'usuario') {
    return (
      <div className="flex justify-end">
        <div
          className={`rounded-2xl rounded-br-sm bg-[#1e3a5f] text-white shadow-sm ${
            expandida ? 'max-w-[80%] px-4 py-2.5 text-[15px] leading-relaxed' : 'max-w-[85%] px-3.5 py-2 text-sm'
          }`}
        >
          <p className="whitespace-pre-line">{mensagem.texto}</p>
          {mensagem.anexos?.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-white/20 pt-2">
              {mensagem.anexos.map((anexo) => (
                <li key={anexo.file_uri} className="flex items-center gap-1.5 text-[11px] text-blue-100">
                  <Paperclip className="h-3 w-3 shrink-0" />
                  <span className="truncate">{anexo.file_name || 'Documento'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  if (expandida) {
    return (
      <div className="flex items-start gap-3">
        <div className="mt-0.5 shrink-0 rounded-full border border-amber-200 bg-amber-50 p-1">
          <MascoteAvatar size={32} pensando={mensagem.pensando} />
        </div>
        <div className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[15px] leading-7 text-slate-800 shadow-sm">
          {mensagem.pensando ? (
            <span className="flex items-center gap-2 text-sm text-slate-500">
              Verificando os bancos de dados
              <span className="flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:120ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:240ms]" />
              </span>
            </span>
          ) : (
            <>
              <p className="whitespace-pre-line">{mensagem.texto}</p>
              {mensagem.erro && (
                <p className="mt-2 flex items-start gap-1.5 text-sm text-red-600">
                  <AlertTriangle className="mt-1 h-4 w-4 shrink-0" />
                  {mensagem.erro}
                </p>
              )}
              {mensagem.resultado && <TabelaResultadoAssistente resultado={mensagem.resultado} />}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2">
      <div className="mt-0.5 shrink-0 rounded-full border border-amber-200 bg-amber-50 p-0.5">
        <MascoteAvatar size={26} pensando={mensagem.pensando} />
      </div>
      <div className="min-w-0 max-w-[88%] rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800">
        {mensagem.pensando ? (
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            Verificando os bancos de dados
            <span className="flex gap-0.5">
              <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400 [animation-delay:120ms]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400 [animation-delay:240ms]" />
            </span>
          </span>
        ) : (
          <>
            <p className="whitespace-pre-line leading-relaxed">{mensagem.texto}</p>
            {mensagem.erro && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-600">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {mensagem.erro}
              </p>
            )}
            {mensagem.resultado && <TabelaResultadoAssistente resultado={mensagem.resultado} />}
          </>
        )}
      </div>
    </div>
  );
}