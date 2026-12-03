import * as XLSX from 'xlsx';

/**
 * Gera a planilha a partir EXATAMENTE dos registros devolvidos pelo backend.
 * Nenhuma coluna é inferida ou criada no cliente.
 */
export function exportarResultadosExcel(resultado) {
  const colunas = resultado?.colunas || [];
  const registros = resultado?.registros || [];
  if (!colunas.length || !registros.length) return false;

  const linhas = registros.map((registro) => {
    const linha = {};
    colunas.forEach((coluna) => {
      const valor = registro?.[coluna.campo];
      linha[coluna.label] = valor === null || valor === undefined ? '' : valor;
    });
    return linha;
  });

  const planilha = XLSX.utils.json_to_sheet(linhas, {
    header: colunas.map((coluna) => coluna.label),
  });
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, (resultado?.conjuntoLabel || 'Consulta').slice(0, 28));

  const data = new Date().toISOString().slice(0, 10);
  const nome = `consulta_${(resultado?.conjunto || 'dados').slice(0, 24)}_${data}.xlsx`;
  XLSX.writeFile(livro, nome);
  return true;
}