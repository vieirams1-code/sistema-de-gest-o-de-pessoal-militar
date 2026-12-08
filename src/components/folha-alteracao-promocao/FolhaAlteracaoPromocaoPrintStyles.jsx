import React from 'react';

export default function FolhaAlteracaoPromocaoPrintStyles() {
  return (
    <style>{`
      .fap-print-root { display: none; }

      @media print {
        @page { size: A4; margin: 15mm 18mm 18mm 18mm; }

        body * { visibility: hidden !important; }
        .fap-print-root, .fap-print-root * { visibility: visible !important; }

        .fap-print-root {
          display: block !important;
          position: absolute !important;
          inset: 0 !important;
          width: 100% !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #fff !important;
        }

        .fap-sheet {
          break-after: page;
          page-break-after: always;
          border: none !important;
          border-radius: 0 !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
          max-width: none !important;
        }

        .fap-sheet:last-child {
          break-after: auto;
          page-break-after: auto;
        }

        .fap-item {
          break-inside: avoid-page;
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