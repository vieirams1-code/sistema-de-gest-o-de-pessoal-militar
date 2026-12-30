import * as XLSX from 'xlsx';
import { normalizarNota } from './notasDuplicadas.js';

const COLUNAS = [
  ['origem', 'Origem'],
  ['nota', 'Nota'],
  ['papel', 'Papel'],
  ['tipo', 'Tipo'],
  ['militar_nome', 'Militar'],
  ['militar_posto', 'Posto/Graduação'],
  ['militar_matricula', 'Matrícula'],
  ['coletiva', 'Coletiva'],
  ['militares', 'Militares vinculados'],
  ['numero_bg', 'BG/BR'],
  ['data_bg', 'Data BG'],
  ['status', 'Status'],
  ['data_publicacao', 'Data publicação'],
  ['criado_em', 'Criado em'],
  ['criado_por', 'Criado por'],
  ['id', 'ID'],
  ['link', 'Abrir no sistema'],
];

function linhaDoRegistro(grupo, registro) {
  return {
    origem: grupo.origem,
    nota: grupo.nota,
    papel: registro.papel,
    tipo: registro.tipo || '',
    militar_nome: registro.militar_nome || '',
    militar_posto: registro.militar_posto || '',
    militar_matricula: registro.militar_matricula || '',
    coletiva: registro.coletiva ? 'Sim' : 'Não',
    militares: Array.isArray(registro.militares_ids) ? registro.militares_ids.length : 0,
    numero_bg: registro.numero_bg || '',
    data_bg: registro.data_bg || '',
    status: registro.status || '',
    data_publicacao: registro.data_publicacao || '',
    criado_em: String(registro.created_date || '').slice(0, 19).replace('T', ' '),
    criado_por: registro.criado_por_email || '',
    id: registro.id,
    link: `${window.location.origin}/Publicacoes?publicacao_id=${registro.id}`,
  };
}

export function exportarNotasDuplicadasExcel(grupos = []) {
  if (!grupos.length) return false;

  const linhas = grupos.flatMap((grupo) => grupo.registros.map((registro) => linhaDoRegistro(grupo, registro)));
  const resumo = grupos.map((grupo) => ({
    Origem: grupo.origem,
    Nota: grupo.nota,
    Registros: grupo.totalRegistros,
    'Famílias distintas': grupo.totalFamilias,
    'Duplicatas a excluir': grupo.registros.filter((registro) => registro.papel === 'Provável duplicata').length,
    Tipos: [...new Set(grupo.registros.map((registro) => registro.tipo || ''))].join(' | '),
    Militares: [...new Set(grupo.registros.map((registro) => registro.militar_nome || ''))].join(' | '),
    'BG/BR': [...new Set(grupo.registros.map((registro) => registro.numero_bg || '').filter(Boolean))].join(' | '),
  }));

  const livro = XLSX.utils.book_new();
  const planilhaResumo = XLSX.utils.json_to_sheet(resumo);
  planilhaResumo['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 10 }, { wch: 18 }, { wch: 20 }, { wch: 42 }, { wch: 42 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(livro, planilhaResumo, 'Resumo');

  const planilha = XLSX.utils.json_to_sheet(linhas, { header: COLUNAS.map(([, rotulo]) => rotulo) });
  planilha['!cols'] = [
    { wch: 14 }, { wch: 12 }, { wch: 26 }, { wch: 28 }, { wch: 32 }, { wch: 16 }, { wch: 14 }, { wch: 9 },
    { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 20 }, { wch: 14 }, { wch: 19 }, { wch: 24 },
    { wch: 26 }, { wch: 60 },
  ];
  XLSX.utils.book_append_sheet(livro, planilha, 'Notas duplicadas');

  const data = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(livro, `notas_duplicadas_${data}.xlsx`);
  return true;
}

export function filtrarGrupos(grupos = [], termo = '') {
  const busca = normalizarNota(termo) || String(termo || '').trim().toLowerCase();
  if (!busca) return grupos;
  return grupos.filter((grupo) => {
    if (grupo.nota.includes(busca)) return true;
    return grupo.registros.some((registro) => [
      registro.militar_nome,
      registro.militar_matricula,
      registro.tipo,
      registro.numero_bg,
    ].some((valor) => String(valor || '').toLowerCase().includes(busca)));
  });
}