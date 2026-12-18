import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Eraser, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MascoteAvatar from '@/components/assistente/MascoteAvatar';
import MensagemAssistente from '@/components/assistente/MensagemAssistente';
import CompositorAssistente from '@/components/assistente/CompositorAssistente';
import useAssistenteMilitar from '@/components/assistente/useAssistenteMilitar';
import useAnexosAssistente from '@/components/assistente/useAnexosAssistente';

const SUGESTOES = [
  'Militares com período aquisitivo 24/25 em aberto',
  'Atestados com status pendente de homologação',
  'Férias previstas para o próximo mês',
  'Armamentos cadastrados por militar',
];

export default function Chamas() {
  const { mensagens, enviando, enviar, limpar } = useAssistenteMilitar();
  const { anexos, carregando, anexar, remover, limpar: limparAnexos } = useAnexosAssistente();
  const fimRef = useRef(null);

  const conversa = mensagens.filter((mensagem) => !String(mensagem.id).startsWith('saudacao'));

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [mensagens]);

  const enviarPedido = (texto) => {
    const lista = anexos;
    limparAnexos();
    enviar(texto, lista);
  };

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 py-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-50 ring-1 ring-amber-200">
            <MascoteAvatar size={32} pensando={enviando} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold leading-tight text-slate-800">Sd BM Chamas</h1>
            <p className="truncate text-[11px] uppercase tracking-[0.12em] text-slate-500">
              Assistente de dados · à sua disposição
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5 text-slate-600"
            onClick={() => { limpar(); limparAnexos(); }}
          >
            <Eraser className="h-4 w-4" />
            <span className="hidden sm:inline">Nova consulta</span>
          </Button>
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link to="/">
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Voltar ao sistema</span>
            </Link>
          </Button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-4 py-6">
          {conversa.length === 0 ? (
            <div className="mx-auto max-w-2xl pt-6 text-center">
              <span className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-amber-50 ring-1 ring-amber-200">
                <MascoteAvatar size={56} />
              </span>
              <h2 className="text-2xl font-semibold text-slate-800">Às ordens, Senhor(a).</h2>
              <p className="mx-auto mt-2 max-w-xl text-[15px] leading-relaxed text-slate-600">
                Sou o Soldado Bombeiro Chamas, assistente de dados do sistema. Consulte efetivo, férias, períodos
                aquisitivos, atestados, publicações, punições, JISOs, armamentos e cursos — e monte a planilha quando
                determinar. Também posso receber arquivos e imagens para analisar e executar a tarefa com base neles.
              </p>
              <div className="mt-6 grid gap-2 text-left sm:grid-cols-2">
                {SUGESTOES.map((sugestao) => (
                  <button
                    key={sugestao}
                    type="button"
                    onClick={() => enviarPedido(sugestao)}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-600 shadow-sm transition-colors hover:border-amber-300 hover:bg-amber-50"
                  >
                    {sugestao}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {conversa.map((mensagem) => (
                <MensagemAssistente key={mensagem.id} mensagem={mensagem} expandida />
              ))}
              <div ref={fimRef} />
            </div>
          )}
        </div>
      </main>

      <div className="border-t border-slate-200 bg-white">
        <div className="mx-auto w-full max-w-4xl px-4 py-3">
          <CompositorAssistente
            variante="expandido"
            enviando={enviando}
            carregandoAnexo={carregando}
            anexos={anexos}
            aoAnexar={anexar}
            aoRemoverAnexo={remover}
            aoEnviar={enviarPedido}
          />
          <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-400">
            <Paperclip className="h-3 w-3" />
            Até 3 arquivos por pedido · Enter envia · Shift+Enter quebra a linha
          </p>
        </div>
      </div>
    </div>
  );
}