import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Estilos do documento impresso dentro do quadro isolado de impressão.
const ESTILO_PAGINA = `
  @page { size: A4; margin: 15mm 18mm 18mm 18mm; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #fff !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .fap-print-root {
    display: block !important;
    width: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  .fap-sheet {
    border: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    padding: 0 !important;
    margin: 0 !important;
    max-width: none !important;
  }
  .fap-sheet + .fap-sheet {
    break-before: page;
    page-break-before: always;
  }
  .fap-item {
    break-inside: avoid-page;
    page-break-inside: avoid;
  }
`;

/**
 * Imprime as folhas em um quadro isolado (iframe próprio).
 * Imprimir a janela da aplicação gera páginas em branco quando o sistema roda
 * dentro de outro quadro (prévia do editor), por isso o documento é montado
 * em um documento separado e a impressão é disparada nele.
 */
export default function ImpressaoFolhaAlteracao({ folhas = [], onFinalizar, children }) {
  const [corpo, setCorpo] = useState(null);
  const finalizarRef = useRef(onFinalizar);

  useEffect(() => {
    finalizarRef.current = onFinalizar;
  }, [onFinalizar]);

  useEffect(() => {
    if (!folhas.length) {
      setCorpo(null);
      return undefined;
    }

    const quadro = document.createElement('iframe');
    quadro.setAttribute('title', 'Impressão da folha de alteração');
    quadro.style.cssText = 'position: fixed; left: -10000px; top: 0; width: 210mm; height: 297mm; border: 0;';
    document.body.appendChild(quadro);

    const documento = quadro.contentDocument;
    documento.open();
    documento.write('<!doctype html><html><head><meta charset="utf-8"><title>Folha de Alteração</title></head><body></body></html>');
    documento.close();

    document.querySelectorAll('link[rel="stylesheet"], style').forEach((no) => {
      documento.head.appendChild(no.cloneNode(true));
    });

    const estilo = documento.createElement('style');
    estilo.textContent = ESTILO_PAGINA;
    documento.head.appendChild(estilo);

    setCorpo(documento.body);

    return () => {
      quadro.remove();
      setCorpo(null);
    };
  }, [folhas]);

  useEffect(() => {
    if (!corpo) return undefined;
    const janela = corpo.ownerDocument?.defaultView;
    if (!janela) return undefined;

    let encerrado = false;
    const finalizar = () => {
      if (encerrado) return;
      encerrado = true;
      finalizarRef.current?.();
    };

    janela.addEventListener('afterprint', finalizar);

    const timer = setTimeout(() => {
      janela.focus();
      janela.print();
    }, 700);

    // Reserva: libera o quadro se o navegador não avisar o fim da impressão.
    const limite = setTimeout(finalizar, 60000);

    return () => {
      encerrado = true;
      clearTimeout(timer);
      clearTimeout(limite);
      janela.removeEventListener('afterprint', finalizar);
    };
  }, [corpo]);

  if (!corpo) return null;
  return createPortal(<div className="fap-print-root">{children}</div>, corpo);
}