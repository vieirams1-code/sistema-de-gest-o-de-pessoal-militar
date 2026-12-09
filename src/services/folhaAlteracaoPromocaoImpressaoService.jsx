import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FolhaAlteracaoPromocaoDocumento from '@/components/folha-alteracao-promocao/FolhaAlteracaoPromocaoDocumento';
import estilos from '@/components/folha-alteracao-promocao/folha-alteracao-impressao.css?inline';

export function imprimirFolhasAlteracao({ folhas, periodo, assinatura }) {
  // O mesmo componente da prévia, já convertido em HTML antes de imprimir.
  const conteudo = renderToStaticMarkup(<main>{folhas.map((folha) => (
    <FolhaAlteracaoPromocaoDocumento key={folha.id} folha={folha} periodo={periodo} assinatura={assinatura} />
  ))}</main>);

  // Abre durante o clique, não em um efeito ou depois de um temporizador.
  const janela = window.open('about:blank', '_blank');
  if (!janela) return false;
  janela.opener = null;
  const documento = janela.document;
  documento.open();
  // Não copiar estilos da aplicação: outros documentos usam body * { visibility: hidden }.
  documento.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Folha de Alteração para Fins de Promoção</title><style>${estilos}</style></head><body>${conteudo}</body></html>`);
  janela.addEventListener('load', async () => {
    await documento.fonts.ready;
    if (janela.closed) return;
    janela.requestAnimationFrame(() => janela.requestAnimationFrame(() => {
      if (janela.closed) return;
      janela.focus();
      janela.print();
    }));
  }, { once: true });
  documento.close();
  // Mantém o documento disponível depois de imprimir/cancelar, sem desmontá-lo.
  return true;
}