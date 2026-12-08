/**
 * Normaliza textos narrativos da Folha de Alteração para impressão:
 * remove quebras de linha herdadas da extração do PDF e espaços repetidos,
 * para que o parágrafo seja reflowado e justificado naturalmente.
 */
export function normalizarTextoFolha(valor) {
  return String(valor || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}