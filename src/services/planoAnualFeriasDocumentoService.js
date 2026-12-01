import { ordenarMilitaresPorAntiguidadeInstitucional } from '@/utils/antiguidade/ordenacaoMilitarInstitucional';
import { enriquecerMilitarComMatriculas, montarIndiceMatriculas } from '@/services/matriculaMilitarViewService';

export const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const COLUNAS = [
  'ORD.', 'POSTO/GRAD.', 'NOME', 'MATRÍCULA', 'ADMISSÃO',
  'PERÍODO AQUISITIVO', 'PERÍODO CONCESSIVO', 'FRACIONAMENTO',
  'SAÍDA E RETORNO EM LIVRO', 'OBSERVAÇÕES',
];

function texto(valor) {
  return String(valor ?? '').trim();
}

function dataValidaISO(valor) {
  return /^\d{4}-\d{2}-\d{2}$/.test(texto(valor));
}

function formatarData(valor) {
  if (!dataValidaISO(valor)) return '';
  const [ano, mes, dia] = valor.slice(0, 10).split('-');
  return dia + '/' + mes + '/' + ano;
}

function incrementarUmDia(valor) {
  if (!dataValidaISO(valor)) return '';
  const data = new Date(valor + 'T12:00:00Z');
  data.setUTCDate(data.getUTCDate() + 1);
  return data.toISOString().slice(0, 10);
}

function formatarIntervalo(inicio, fim) {
  const a = formatarData(inicio);
  const b = formatarData(fim);
  return a && b ? a + ' a ' + b : (a || b || '');
}

export function lotacaoDoMilitar(militar = {}) {
  return texto(militar.estrutura_nome)
    || texto(militar.subgrupamento_nome)
    || texto(militar.grupamento_nome)
    || 'Lotação não informada';
}

function isFeriasRegulares(ferias) {
  const tipo = texto(ferias.tipo);
  return !tipo || tipo === 'Férias Regulares';
}

function normalizarStatus(ferias) {
  return texto(ferias.status) || 'Prevista';
}

/**
 * A coluna Fracionamento referencia apenas as OUTRAS frações do mesmo período:
 * o mês da própria linha já é o título da seção.
 */
function outrasFracoes(ferias, grupo) {
  const outros = (grupo || []).filter((item) => item.id !== ferias.id && dataValidaISO(item.data_inicio));
  if (!outros.length) return '';
  const anoDaLinha = Number(String(ferias.data_inicio).slice(0, 4));
  return outros
    .map((item) => {
      const mes = MESES[Number(item.data_inicio.slice(5, 7)) - 1].toUpperCase();
      const ano = Number(item.data_inicio.slice(0, 4));
      return ano === anoDaLinha ? mes : mes + '/' + ano;
    })
    .join(' / ');
}

function textoLivro(ferias) {
  const saida = formatarData(texto(ferias.data_saida_registrada).slice(0, 10));
  const retorno = formatarData(texto(ferias.data_retorno_registrada).slice(0, 10));
  return [saida && 'Saída: ' + saida, retorno && 'Retorno: ' + retorno].filter(Boolean).join(' | ');
}

function observacoes(ferias) {
  const notas = [];
  const status = normalizarStatus(ferias);
  if (status === 'Interrompida') notas.push('FÉRIAS INTERROMPIDAS');
  if (status !== 'Prevista' && status !== 'Autorizada' && status !== 'Interrompida' && status !== 'Gozada' && status !== 'Em Curso') {
    notas.push('STATUS: ' + status);
  }
  if (texto(ferias.observacoes)) notas.push(texto(ferias.observacoes));
  return notas.join(' | ');
}

export function listarLotacoesDisponiveis({ ferias = [], militares = [], ano }) {
  const militaresPorId = new Map(militares.map((m) => [String(m.id), m]));
  const conjunto = new Set();
  ferias.forEach((feria) => {
    if (!dataValidaISO(feria.data_inicio) || Number(feria.data_inicio.slice(0, 4)) !== Number(ano)) return;
    if (normalizarStatus(feria) === 'Cancelada' || !isFeriasRegulares(feria)) return;
    const militar = militaresPorId.get(String(feria.militar_id));
    conjunto.add(lotacaoDoMilitar(militar));
  });
  return [...conjunto].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Militares disponíveis para assinar o documento, com a matrícula vigente. */
export function listarSignatariosPlano({ militares = [], matriculasMilitar = [] }) {
  const indiceMatriculas = montarIndiceMatriculas(matriculasMilitar);
  return militares
    .map((militar) => {
      const enriquecido = enriquecerMilitarComMatriculas(militar, indiceMatriculas);
      return {
        id: String(militar.id),
        nome: texto(enriquecido.nome_completo),
        posto: texto(enriquecido.posto_graduacao),
        quadro: texto(enriquecido.quadro),
        matricula: texto(enriquecido.matricula_atual),
      };
    })
    .filter((signatario) => signatario.nome)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Relatório de leitura: usa exclusivamente registros já devolvidos pelo gateway
 * com escopo de acesso. Nunca modifica férias ou períodos aquisitivos.
 */
function normalizarLotacoes(lotacoes, lotacaoLegada) {
  const lista = Array.isArray(lotacoes) ? lotacoes : [];
  const normalizadas = [...new Set(lista.map((valor) => texto(valor)).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (normalizadas.length) return normalizadas;

  const legada = texto(lotacaoLegada);
  if (!legada || legada === 'TODAS') return [];
  return [legada];
}

function rotuloLotacao(lotacoes) {
  if (lotacoes.length === 0) return 'TODAS';
  if (lotacoes.length === 1) return lotacoes[0];
  return `${lotacoes.length} unidades`;
}

export function montarPlanoAnualFerias({
  ano, ferias = [], militares = [], matriculasMilitar = [], periodosAquisitivos = [], lotacao = 'TODAS', lotacoes = [],
}) {
  const lotacoesSelecionadas = normalizarLotacoes(lotacoes, lotacao);
  const indiceMatriculas = montarIndiceMatriculas(matriculasMilitar);
  const militaresNormalizados = militares.map((m) => enriquecerMilitarComMatriculas(m, indiceMatriculas));
  const militaresPorId = new Map(militaresNormalizados.map((m) => [String(m.id), m]));
  const periodosPorId = new Map(periodosAquisitivos.map((p) => [String(p.id), p]));
  const ordenadosPorAntiguidade = ordenarMilitaresPorAntiguidadeInstitucional(militaresNormalizados);
  const ordemMilitar = new Map(ordenadosPorAntiguidade.map((m, index) => [String(m.id), index]));
  const todasRegulares = ferias
    .filter((f) => f && isFeriasRegulares(f) && normalizarStatus(f) !== 'Cancelada' && dataValidaISO(f.data_inicio))
    .slice()
    .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio) || String(a.id).localeCompare(String(b.id)));
  const fracionamentos = new Map();

  todasRegulares.forEach((feria) => {
    const chave = String(feria.militar_id) + '/' + String(feria.periodo_aquisitivo_id || feria.periodo_aquisitivo_ref || feria.id);
    const grupo = fracionamentos.get(chave) || [];
    grupo.push(feria);
    fracionamentos.set(chave, grupo);
  });

  const registros = todasRegulares
    .filter((feria) => Number(feria.data_inicio.slice(0, 4)) === Number(ano))
    .filter((feria) => lotacoesSelecionadas.length === 0
      || lotacoesSelecionadas.includes(lotacaoDoMilitar(militaresPorId.get(String(feria.militar_id)))))
    .map((feria) => {
      const militar = militaresPorId.get(String(feria.militar_id)) || {};
      const periodo = periodosPorId.get(String(feria.periodo_aquisitivo_id)) || {};
      const chave = String(feria.militar_id) + '/' + String(feria.periodo_aquisitivo_id || feria.periodo_aquisitivo_ref || feria.id);
      return {
        id: feria.id,
        militar_id: String(feria.militar_id),
        mes: Number(feria.data_inicio.slice(5, 7)),
        data_inicio: feria.data_inicio,
        posto: texto(militar.posto_graduacao) || texto(feria.militar_posto),
        nome: texto(militar.nome_completo) || texto(feria.militar_nome),
        matricula: texto(militar.matricula_atual) || texto(militar.matricula) || texto(feria.militar_matricula),
        admissao: formatarData(militar.data_inclusao),
        periodoAquisitivo: formatarIntervalo(periodo.inicio_aquisitivo, periodo.fim_aquisitivo) || texto(feria.periodo_aquisitivo_ref),
        periodoConcessivo: formatarIntervalo(incrementarUmDia(periodo.fim_aquisitivo), periodo.data_limite_gozo),
        fracionamento: outrasFracoes(feria, fracionamentos.get(chave)),
        dataSaida: formatarData(feria.data_inicio),
        dataRetorno: formatarData(feria.data_retorno),
        dias: feria.dias ?? '',
        livro: textoLivro(feria),
        observacoes: observacoes(feria),
        status: normalizarStatus(feria),
        lotacao: lotacaoDoMilitar(militar),
      };
    });

  const meses = MESES.map((nome, indice) => {
    const linhas = registros.filter((r) => r.mes === indice + 1)
      .sort((a, b) =>
        (ordemMilitar.get(a.militar_id) ?? Infinity) - (ordemMilitar.get(b.militar_id) ?? Infinity)
        || a.data_inicio.localeCompare(b.data_inicio)
        || a.nome.localeCompare(b.nome, 'pt-BR'),
      )
      .map((r, index) => ({ ...r, ordem: index + 1 }));
    return { nome, numero: indice + 1, linhas };
  });

  return {
    ano: Number(ano),
    lotacao: rotuloLotacao(lotacoesSelecionadas),
    lotacoesLista: lotacoesSelecionadas,
    meses,
    totalRegistros: registros.length,
    totalMilitares: new Set(registros.map((r) => r.militar_id)).size,
  };
}

export function valoresLinha(item) {
  return [
    item.ordem, item.posto, item.nome, item.matricula, item.admissao,
    item.periodoAquisitivo, item.periodoConcessivo, item.fracionamento,
    item.livro, item.observacoes,
  ];
}

const COLUNAS_EXCEL = [...COLUNAS.slice(0, 8), 'SAÍDA PREVISTA', 'RETORNO PREVISTO', 'QTD. DIAS', ...COLUNAS.slice(8)];
const ULTIMA_COLUNA_EXCEL = COLUNAS_EXCEL.length - 1;

function valoresLinhaExcel(item) {
  const base = valoresLinha(item);
  return [...base.slice(0, 8), item.dataSaida, item.dataRetorno, item.dias, ...base.slice(8)];
}

export function nomeArquivo(plano, extensao) {
  const unidade = plano.lotacao === 'TODAS' ? 'Lotacoes_Autorizadas' : plano.lotacao;
  const seguro = unidade.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 45);
  return 'Plano_Ferias_' + plano.ano + '_' + seguro + '.' + extensao;
}

export async function exportarPlanoExcel(plano) {
  const XLSX = await import('xlsx');
  const linhas = [
    ['PLANO DE FÉRIAS REGULAMENTARES DOS OFICIAIS E PRAÇAS'],
    ['ANO ' + plano.ano + ' - ' + (plano.lotacoesLista?.length
      ? plano.lotacoesLista.join(' / ').toUpperCase()
      : 'LOTAÇÕES AUTORIZADAS')],
    ['Emitido em ' + new Date().toLocaleDateString('pt-BR')],
  ];
  const U = ULTIMA_COLUNA_EXCEL;
  const mesclagens = [{ s: { r: 0, c: 0 }, e: { r: 0, c: U } }, { s: { r: 1, c: 0 }, e: { r: 1, c: U } }, { s: { r: 2, c: 0 }, e: { r: 2, c: U } }];
  const linhasAlturas = [{ hpt: 26 }, { hpt: 22 }, { hpt: 18 }];
  plano.meses.forEach((mes) => {
    mesclagens.push({ s: { r: linhas.length, c: 0 }, e: { r: linhas.length, c: U } });
    linhas.push([mes.nome.toUpperCase() + ' / ' + plano.ano]);
    linhasAlturas.push({ hpt: 23 });
    linhas.push([...COLUNAS_EXCEL]);
    linhasAlturas.push({ hpt: 40 });
    if (!mes.linhas.length) {
      mesclagens.push({ s: { r: linhas.length, c: 0 }, e: { r: linhas.length, c: U } });
      linhas.push(['SEM LANÇAMENTOS']);
      linhasAlturas.push({ hpt: 20 });
    } else {
      mes.linhas.forEach((item) => {
        linhas.push(valoresLinhaExcel(item));
        linhasAlturas.push({ hpt: 37 });
      });
    }
    linhas.push([]);
    linhasAlturas.push({ hpt: 8 });
  });
  linhas.push(['OBSERVAÇÕES GERAIS']);
  mesclagens.push({ s: { r: linhas.length - 1, c: 0 }, e: { r: linhas.length - 1, c: U } });
  linhas.push(['Campo destinado a anotações e situações não automatizadas.']);
  mesclagens.push({ s: { r: linhas.length - 1, c: 0 }, e: { r: linhas.length - 1, c: U } });
  linhas.push([]);
  linhas.push(['________________________________________']);
  linhas.push(['Autoridade responsável - conferir e assinar']);
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  ws['!merges'] = mesclagens;
  ws['!cols'] = [7, 22, 42, 19, 15, 31, 31, 22, 16, 16, 10, 35, 35].map((wch) => ({ wch }));
  ws['!rows'] = linhasAlturas;
  ws['!pageSetup'] = { orientation: 'landscape', paperSize: 9, fitToWidth: 1, fitToHeight: 0 };
  ws['!margins'] = { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 };
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, ws, 'Plano de Férias ' + plano.ano);
  XLSX.writeFile(livro, nomeArquivo(plano, 'xlsx'));
}