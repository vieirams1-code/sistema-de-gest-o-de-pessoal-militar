import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Paperclip, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const ACEITOS = 'image/*,.pdf,.doc,.docx,.txt,.csv,.xlsx';

/**
 * Campo de pedido do assistente.
 * `compacto` — usado no widget flutuante. `expandido` — usado na página inteira.
 */
export default function CompositorAssistente({
  variante = 'compacto',
  enviando = false,
  carregandoAnexo = false,
  anexos = [],
  limiteAnexos = 3,
  aoAnexar,
  aoRemoverAnexo,
  aoEnviar,
}) {
  const [texto, setTexto] = useState('');
  const arquivoRef = useRef(null);
  const campoRef = useRef(null);
  const expandido = variante === 'expandido';

  useEffect(() => {
    if (!expandido) return;
    const campo = campoRef.current;
    if (!campo) return;
    campo.style.height = 'auto';
    campo.style.height = `${Math.min(campo.scrollHeight, 200)}px`;
  }, [texto, expandido]);

  const podeEnviar = !enviando && !carregandoAnexo && Boolean(texto.trim() || anexos.length);

  const enviarTexto = () => {
    if (!podeEnviar) return;
    const valor = texto;
    setTexto('');
    aoEnviar(valor);
  };

  const selecionarArquivos = (event) => {
    const arquivos = [...(event.target.files || [])];
    event.target.value = '';
    aoAnexar(arquivos);
  };

  const aoTeclar = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      enviarTexto();
    }
  };

  const campoArquivo = (
    <input
      ref={arquivoRef}
      type="file"
      accept={ACEITOS}
      multiple
      className="hidden"
      onChange={selecionarArquivos}
    />
  );

  const botaoAnexo = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={`shrink-0 text-slate-500 hover:text-[#1e3a5f] ${expandido ? 'h-9 w-9 rounded-full' : 'h-9 w-9'}`}
      onClick={() => arquivoRef.current?.click()}
      disabled={enviando || carregandoAnexo || anexos.length >= limiteAnexos}
      aria-label="Anexar arquivo ou imagem"
      title="Anexar arquivo ou imagem"
    >
      {carregandoAnexo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
    </Button>
  );

  const listaAnexos = anexos.length > 0 && (
    <ul className={`flex flex-wrap gap-1.5 ${expandido ? 'px-1 pb-2' : 'border-t border-slate-200 bg-white px-3 pt-2'}`}>
      {anexos.map((anexo) => (
        <li
          key={anexo.file_uri}
          className="flex max-w-full items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900"
        >
          <Paperclip className="h-3 w-3 shrink-0" />
          <span className="max-w-[180px] truncate">{anexo.file_name}</span>
          <button type="button" onClick={() => aoRemoverAnexo(anexo.file_uri)} aria-label={`Remover ${anexo.file_name}`}>
            <X className="h-3 w-3" />
          </button>
        </li>
      ))}
    </ul>
  );

  if (expandido) {
    return (
      <form
        onSubmit={(event) => { event.preventDefault(); enviarTexto(); }}
        className="rounded-2xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-[#1e3a5f]"
      >
        {campoArquivo}
        {listaAnexos}
        <Textarea
          ref={campoRef}
          value={texto}
          onChange={(event) => setTexto(event.target.value)}
          onKeyDown={aoTeclar}
          rows={1}
          placeholder="Determine a consulta, Senhor(a)…"
          className="max-h-[200px] min-h-[44px] resize-none border-0 bg-transparent px-2 py-2 text-[15px] shadow-none focus-visible:ring-0 md:text-[15px]"
          disabled={enviando}
        />
        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          {botaoAnexo}
          <Button
            type="submit"
            size="icon"
            className="h-9 w-9 shrink-0 rounded-full bg-[#1e3a5f] hover:bg-[#2d4a6f]"
            disabled={!podeEnviar}
            aria-label="Enviar pedido"
          >
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <>
      {campoArquivo}
      {listaAnexos}
      <form
        onSubmit={(event) => { event.preventDefault(); enviarTexto(); }}
        className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2"
      >
        {botaoAnexo}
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
          disabled={!podeEnviar}
          aria-label="Enviar pedido"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </>
  );
}