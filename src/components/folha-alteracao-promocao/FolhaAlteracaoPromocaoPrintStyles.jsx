import React from 'react';

export default function FolhaAlteracaoPromocaoPrintStyles() {
  return (
    <style>{`
      .fap-print-root { display: none; }

      @media print {
        @page { size: A4; margin: 15mm 18mm 18mm 18mm; }

        html, body {
          margin: 0 !important;
          padding: 0 !important;
          height: auto !important;
          min-height: 0 !important;
          overflow: visible !important;
          background: #fff !important;
        }

        /* Remove a aplicação inteira do fluxo de impressão.
           Sem isso o layout da tela gera páginas em branco. */
        body > *:not(.fap-print-root) { display: none !important; }

        .fap-print-root {
          display: block !important;
          width: 100% !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #fff !important;
        }

        .fap-sheet {
          border: none !important;
          border-radius: 0 !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
          max-width: none !important;
          break-inside: auto;
          page-break-inside: auto;
        }

        .fap-sheet + .fap-sheet {
          break-before: page;
          page-break-before: always;
        }

        .fap-item {
          break-inside: avoid-page;
          page-break-inside: avoid;
        }

        .fap-item-texto {
          text-align: justify !important;
          text-justify: inter-word !important;
          hyphens: none !important;
          margin: 1mm 0 0 0 !important;
          white-space: normal !important;
          word-break: normal !important;
          overflow-wrap: break-word !important;
        }
      }
    `}</style>
  );
}