import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Maximize2, Minus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MascoteAvatar from '@/components/assistente/MascoteAvatar';
import MensagemAssistente from '@/components/assistente/MensagemAssistente';
import CompositorAssistente from '@/components/assistente/CompositorAssistente';
import useAssistenteMilitar from '@/components/assistente/useAssistenteMilitar';
import useAnexosAssistente from '@/components/assistente/useAnexosAssistente';
import usePosicaoArrastavel from '@/hooks/usePosicaoArrastavel';

const SUGESTOES = [
  'Militares com período aquisitivo 24/25 em aberto',
  'Atestados com status pendente de homologação',
  'Férias previstas para o próximo mês',
  'Armamentos cadastrados por militar',
];

const CHAVE_MINIMIZADO = 'sd-chamas-minimizado';

export default function MascoteBombeiro() {
  const [aberto, setAberto] = useState(false);
  const [minimizado, setMinimizado] = useState(() => {
    try {
      return window.localStorage.getItem(CHAVE_MINIMIZADO) === '1';
    } catch {
      return false;
    }
  });
  const { mensagens, enviando, enviar, limpar } = useAssistenteMilitar();
  const { anexos, carregando, anexar, remover, limpar: limparAnexos } = useAnexosAssistente();
  const botao = usePosicaoArrastavel('sd-chamas-botao', { largura: 220, altura: 64 });
  const painel = usePosicaoArrastavel('sd-chamas-painel', { largura: 400, altura: 620 });
  const fimRef = useRef(null);

  useEffect(() => {
    if (aberto) fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [mensagens, aberto]);

  const alternarMinimizado = (valor) => {
    setMinimizado(valor);
    try {
      window.localStorage.setItem(CHAVE_MINIMIZADO, valor ? '1' : '0');
    } catch {
      // sem persistência disponível
    }
  };

  const abrirPainel = () => {
    if (botao.houveArraste()) return;
    setAberto(true);
  };

  const abrirEmNovaAba = () => {
    window.open('/Chamas', '_blank', 'noopener,noreferrer');
    setAberto(false);
  };

  const enviarPedido = (texto) => {
    const lista = anexos;
    limparAnexos();
    enviar(texto, lista);
  };

  return (
    <>
      {!aberto && (
        minimizado ? (
          <button
            type="button"
            onPointerDown={botao.iniciar}
            onClick={abrirPainel}
            style={{ ...botao.estilo, touchAction: 'none' }}
            className="fixed bottom-6 right-6 z-[150] flex h-14 w-14 items-center justify-center rounded-full border border-amber-300 bg-white shadow-xl transition-transform hover:-translate-y-0.5"
            aria-label="Abrir assistente Soldado Bombeiro"
            title="Sd BM Chamas"
          >
            <MascoteAvatar size={34} />
            <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
          </button>
        ) : (
          <div
            style={botao.estilo}
            className="fixed bottom-6 right-6 z-[150] flex items-center gap-1 rounded-full border border-amber-300 bg-white py-1.5 pl-1.5 pr-1.5 shadow-xl"
          >
            <button
              type="button"
              onPointerDown={botao.iniciar}
              onClick={abrirPainel}
              style={{ touchAction: 'none' }}
              className="flex cursor-grab items-center gap-2 rounded-full pr-2 text-left active:cursor-grabbing"
              aria-label="Abrir assistente Soldado Bombeiro"
            >
              <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-amber-50">
                <MascoteAvatar size={34} />
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              </span>
              <span className="leading-tight">
                <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-amber-600">Às ordens</span>
                <span className="block text-xs font-semibold text-slate-700">Sd BM Chamas</span>
              </span>
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              onClick={() => alternarMinimizado(true)}
              aria-label="Recolher o assistente em ícone"
              title="Recolher em ícone"
            >
              <Minus className="h-4 w-4" />
            </Button>
          </div>
        )
      )}

      {aberto && (
        <div
          style={painel.estilo}
          className="fixed bottom-4 right-4 z-[150] flex h-[min(78vh,620px)] w-[min(94vw,400px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <header className="flex items-center gap-2.5 border-b border-slate-200 bg-[#1e3a5f] px-3 py-2.5 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/95">
              <MascoteAvatar size={28} pensando={enviando} />
            </span>
            <div
              onPointerDown={painel.iniciar}
              style={{ touchAction: 'none' }}
              className="min-w-0 flex-1 cursor-move select-none"
              title="Arraste para mover"
            >
              <p className="truncate text-sm font-semibold leading-tight">Sd BM Chamas</p>
              <p className="truncate text-[10px] uppercase tracking-[0.12em] text-blue-200">
                Assistente de dados · à sua disposição
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-blue-100 hover:bg-white/10 hover:text-white"
              onClick={() => { limpar(); limparAnexos(); }}
              aria-label="Nova consulta"
              title="Nova consulta"
            >
              <Eraser className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-blue-100 hover:bg-white/10 hover:text-white"
              onClick={abrirEmNovaAba}
              aria-label="Abrir em nova aba"
              title="Abrir em nova aba (tela cheia)"
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-blue-100 hover:bg-white/10 hover:text-white"
              onClick={() => { setAberto(false); alternarMinimizado(true); }}
              aria-label="Recolher e fechar"
              title="Recolher em ícone"
            >
              <Minus className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-blue-100 hover:bg-white/10 hover:text-white"
              onClick={() => setAberto(false)}
              aria-label="Fechar assistente"
            >
              <X className="h-4 w-4" />
            </Button>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto bg-white px-3 py-3">
            {mensagens.map((mensagem) => (
              <MensagemAssistente key={mensagem.id} mensagem={mensagem} />
            ))}

            {mensagens.length <= 1 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Exemplos de pedido
                </p>
                {SUGESTOES.map((sugestao) => (
                  <button
                    key={sugestao}
                    type="button"
                    onClick={() => enviar(sugestao)}
                    className="block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-left text-xs text-slate-600 transition-colors hover:border-amber-300 hover:bg-amber-50"
                  >
                    {sugestao}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={abrirEmNovaAba}
                  className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1e3a5f]/20 bg-[#1e3a5f]/5 px-2.5 py-1.5 text-xs font-medium text-[#1e3a5f] transition-colors hover:bg-[#1e3a5f]/10"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Abrir em nova aba, em tela cheia
                </button>
              </div>
            )}
            <div ref={fimRef} />
          </div>

          <CompositorAssistente
            variante="compacto"
            enviando={enviando}
            carregandoAnexo={carregando}
            anexos={anexos}
            aoAnexar={anexar}
            aoRemoverAnexo={remover}
            aoEnviar={enviarPedido}
          />
        </div>
      )}
    </>
  );
}