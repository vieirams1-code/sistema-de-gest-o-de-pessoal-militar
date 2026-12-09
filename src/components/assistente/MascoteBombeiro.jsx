import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Loader2, Paperclip, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { base44 } from '@/api/base44Client';
import MascoteAvatar from '@/components/assistente/MascoteAvatar';
import MensagemAssistente from '@/components/assistente/MensagemAssistente';
import useAssistenteMilitar from '@/components/assistente/useAssistenteMilitar';

const SUGESTOES = [
  'Militares com período aquisitivo 24/25 em aberto',
  'Atestados com status pendente de homologação',
  'Férias previstas para o próximo mês',
  'Armamentos cadastrados por militar',
];

const MAX_ANEXOS = 3;
const MAX_TAMANHO_MB = 10;

export default function MascoteBombeiro() {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState('');
  const [anexos, setAnexos] = useState([]);
  const [carregandoAnexo, setCarregandoAnexo] = useState(false);
  const { mensagens, enviando, enviar, limpar } = useAssistenteMilitar();
  const { toast } = useToast();
  const fimRef = useRef(null);
  const arquivoRef = useRef(null);

  useEffect(() => {
    if (aberto) fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [mensagens, aberto]);

  const submeter = (event) => {
    event.preventDefault();
    if (enviando || carregandoAnexo) return;
    const valor = texto;
    const lista = anexos;
    setTexto('');
    setAnexos([]);
    enviar(valor, lista);
  };

  const selecionarArquivos = async (event) => {
    const arquivos = [...(event.target.files || [])];
    event.target.value = '';
    if (!arquivos.length) return;

    const espaco = MAX_ANEXOS - anexos.length;
    if (espaco <= 0) {
      toast({ title: `Máximo de ${MAX_ANEXOS} arquivos por pedido.`, variant: 'destructive' });
      return;
    }

    const aceitos = arquivos.slice(0, espaco).filter((arquivo) => arquivo.size <= MAX_TAMANHO_MB * 1024 * 1024);
    if (aceitos.length < arquivos.slice(0, espaco).length) {
      toast({ title: `Cada arquivo deve ter até ${MAX_TAMANHO_MB} MB.`, variant: 'destructive' });
    }
    if (!aceitos.length) return;

    setCarregandoAnexo(true);
    try {
      const enviados = [];
      for (const arquivo of aceitos) {
        const resposta = await base44.integrations.Core.UploadPrivateFile({ file: arquivo });
        const fileUri = resposta?.file_uri;
        if (fileUri) enviados.push({ file_uri: fileUri, file_name: arquivo.name, tipo: arquivo.type });
      }
      if (enviados.length) setAnexos((atuais) => [...atuais, ...enviados].slice(0, MAX_ANEXOS));
    } catch (error) {
      toast({ title: 'Não foi possível anexar o arquivo', description: error?.message, variant: 'destructive' });
    } finally {
      setCarregandoAnexo(false);
    }
  };

  const removerAnexo = (fileUri) => setAnexos((atuais) => atuais.filter((anexo) => anexo.file_uri !== fileUri));

  return (
    <>
      {!aberto && (
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="group fixed bottom-6 right-6 z-[150] flex items-center gap-2 rounded-full border border-amber-300 bg-white pl-1.5 pr-4 py-1.5 shadow-xl transition-all hover:-translate-y-0.5 hover:shadow-2xl"
          aria-label="Abrir assistente Soldado Bombeiro"
        >
          <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-amber-50">
            <MascoteAvatar size={34} />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
          </span>
          <span className="text-left leading-tight">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-amber-600">Às ordens</span>
            <span className="block text-xs font-semibold text-slate-700">Sd BM Chamas</span>
          </span>
        </button>
      )}

      {aberto && (
        <div className="fixed bottom-4 right-4 z-[150] flex h-[min(78vh,620px)] w-[min(94vw,400px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <header className="flex items-center gap-2.5 border-b border-slate-200 bg-[#1e3a5f] px-3 py-2.5 text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/95">
              <MascoteAvatar size={28} pensando={enviando} />
            </span>
            <div className="min-w-0 flex-1">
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
              onClick={() => { limpar(); setAnexos([]); }}
              aria-label="Nova consulta"
            >
              <Eraser className="h-4 w-4" />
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
              </div>
            )}
            <div ref={fimRef} />
          </div>

          {anexos.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 border-t border-slate-200 bg-white px-3 pt-2">
              {anexos.map((anexo) => (
                <li
                  key={anexo.file_uri}
                  className="flex max-w-full items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900"
                >
                  <Paperclip className="h-3 w-3 shrink-0" />
                  <span className="max-w-[180px] truncate">{anexo.file_name}</span>
                  <button type="button" onClick={() => removerAnexo(anexo.file_uri)} aria-label={`Remover ${anexo.file_name}`}>
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={submeter} className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
            <input
              ref={arquivoRef}
              type="file"
              accept="image/*,.pdf,.doc,.docx,.txt,.csv,.xlsx"
              multiple
              className="hidden"
              onChange={selecionarArquivos}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 text-slate-500 hover:text-[#1e3a5f]"
              onClick={() => arquivoRef.current?.click()}
              disabled={enviando || carregandoAnexo || anexos.length >= MAX_ANEXOS}
              aria-label="Anexar arquivo ou imagem"
              title="Anexar arquivo ou imagem"
            >
              {carregandoAnexo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
            </Button>
            <Input
              value={texto}
              onChange={(event) => setTexto(event.target.value)}
              placeholder="Determine a consulta, Senhor(a)…"
              className="h-9 bg-white text-sm"
              disabled={enviando}
            />
            <Button
              type="submit"
              size="icon"
              className="h-9 w-9 shrink-0 bg-[#1e3a5f] hover:bg-[#2d4a6f]"
              disabled={enviando || carregandoAnexo || (!texto.trim() && anexos.length === 0)}
              aria-label="Enviar pedido"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </>
  );
}