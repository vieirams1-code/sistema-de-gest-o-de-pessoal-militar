import { vinculaRegistroAoMilitar } from '../../services/registrosMilitarMatcher.js';
import { normalizarPostoGraduacao } from '../../utils/postoGraduacaoHierarquia.js';
import { isPostoOficial } from '../../utils/postoQuadroCompatibilidade.js';
import { montarEventoRegistroMilitarFolhaAlteracoes, normalizarDataISOFolhaAlteracoes } from './folhaAlteracoesHistorico.js';

export const TIPO_TRABALHO_PROFISSIONAL = 'Trabalho Profissional de Interesse da Corporação';

export const SECOES_FOLHA_OFICIAIS = [
  { id: 'trabalho_profissional', titulo: 'Trabalhos profissionais de interesse da Corporação' },
  { id: 'punicao', titulo: 'Punições disciplinares como Oficial BM' },
  { id: 'elogio', titulo: 'Elogios por ação de bravura ou ação meritória' },
  { id: 'curso', titulo: 'Cursos profissionais de extensão ou especialização' },
];

export const CLASSIFICACOES_FOLHA_OFICIAIS = {
  automatico: 'Pelo tipo da publicação',
  trabalho_profissional: TIPO_TRABALHO_PROFISSIONAL,
  punicao: 'Punição disciplinar',
  elogio_bravura: 'Elogio por ação de bravura',
  elogio_meritorio: 'Elogio por ação meritória',
  curso: 'Curso de Extensão ou Especialização',
  fora_da_folha: 'Fora da folha de oficiais',
};

const TIPOS_POR_CLASSIFICACAO = {
  [TIPO_TRABALHO_PROFISSIONAL]: 'trabalho_profissional',
  'Punição': 'punicao',
  'Punição disciplinar': 'punicao',
  'Elogio por ação de bravura': 'elogio_bravura',
  'Elogio por ação meritória': 'elogio_meritorio',
  'Curso de Extensão ou Especialização': 'curso',
};

const TIPOS_REVISAO = new Set([
  'Elogio', 'Elogio Individual', 'Curso/Estágio', 'Curso de Graduação ou Pós-Graduação',
]);

const TIPO_DOEMS = 'Registro de Publicação DOEMS';
const TIPOS_CORRECAO = new Set(['Apostila', 'Tornar sem Efeito']);
const texto = (valor) => String(valor ?? '').trim();
const tipo = (registro) => texto(registro.tipo_registro || registro.tipo);

export function postoContaComoOficial(posto) {
  const canonico = normalizarPostoGraduacao(posto);
  return canonico === 'Aspirante a Oficial' || isPostoOficial(canonico || posto);
}

export function montarPeriodoSemestreOficiais(ano, semestre) {
  if (!/^\d{4}$/.test(ano) || !['1', '2'].includes(semestre)) {
    return { dataInicial: '', dataFinal: '', descricaoSelecao: '', valido: false };
  }
  const primeiro = semestre === '1';
  return {
    dataInicial: `${ano}-${primeiro ? '01-01' : '07-01'}`,
    dataFinal: `${ano}-${primeiro ? '06-30' : '12-31'}`,
    descricaoSelecao: `${semestre}º SEMESTRE DE ${ano}`,
    valido: true,
  };
}

function dadosPublicacao(registro) {
  const doems = tipo(registro) === TIPO_DOEMS;
  const numero = texto(doems ? registro.doems_edicao_numero
    : registro.numero_bg || registro.publicacao?.numero_bg || registro.boletim_numero)
    .replace(/^(DOEMS|BG)\s*(?:n[º°.]\s*)?/i, '').trim();
  const data = normalizarDataISOFolhaAlteracoes(doems ? registro.data_publicacao
    : registro.data_bg || registro.publicacao?.data_bg || registro.boletim_data);
  if (!numero || !data) return null;
  const dia = new Date(`${data}T00:00:00Z`);
  if (!Number.isFinite(dia.getTime()) || dia.toISOString().slice(0, 10) !== data) return null;
  return { data, numero, veiculo: doems ? 'DOEMS' : 'BG' };
}

export function classificacaoFolhaOficiais(registro) {
  const manual = registro.folha_oficiais_classificacao;
  if (manual && manual !== 'automatico' && Object.hasOwn(CLASSIFICACOES_FOLHA_OFICIAIS, manual)) return manual;
  const tipoClassificado = tipo(registro) === TIPO_DOEMS ? texto(registro.subtipo_geral) : tipo(registro);
  return Object.hasOwn(TIPOS_POR_CLASSIFICACAO, tipoClassificado) ? TIPOS_POR_CLASSIFICACAO[tipoClassificado] : '';
}

function identificarAto(registro) {
  const origem = registro.origem_fonte || (registro.tipo_registro ? 'RegistroLivro' : 'PublicacaoExOfficio');
  return `${origem}:${registro.id}`;
}

function chaveAtoReferenciado(registro, chavesPorId, vinculosInversos) {
  const idReferenciado = registro.publicacao_referencia_id;
  const origem = texto(registro.publicacao_referencia_origem_tipo).toLowerCase().replaceAll('_', '-');
  if (idReferenciado && origem === 'livro') return `RegistroLivro:${idReferenciado}`;
  if (idReferenciado && ['ex-officio', 'exofficio'].includes(origem)) return `PublicacaoExOfficio:${idReferenciado}`;
  return chavesPorId.get(idReferenciado) || vinculosInversos.get(registro.id);
}

function postoNaPunicao(registro, militar) {
  if (registro.coletiva) {
    return registro.militares_vinculados?.find((vinculo) => String(vinculo.militar_id) === String(militar.id))?.militar_posto;
  }
  return registro.folha_oficiais_posto_punicao || registro.militar_posto || registro.posto_graduacao;
}

export function montarHistoricoFolhaOficiais({ registros, militar, dataInicial, dataFinal, dataEmissao }) {
  const secoes = SECOES_FOLHA_OFICIAIS.map((secao) => ({ ...secao, eventos: [] }));
  const pendencias = [];
  const doMilitar = registros.filter((registro) => {
    if (!registro.coletiva && registro.militar_id && militar.id) return String(registro.militar_id) === String(militar.id);
    return vinculaRegistroAoMilitar(registro, militar);
  });
  const publicados = doMilitar.flatMap((registro) => {
    const publicacao = dadosPublicacao(registro);
    return publicacao ? [{ registro, publicacao }] : [];
  }).sort((a, b) => a.publicacao.data.localeCompare(b.publicacao.data));
  const chavesPorId = new Map();
  const vinculosInversos = new Map();
  for (const { registro } of publicados) {
    const chave = identificarAto(registro);
    if (registro.id) {
      const chaveExistente = chavesPorId.get(registro.id);
      chavesPorId.set(registro.id, chaveExistente === undefined || chaveExistente === chave ? chave : null);
    }
    if (registro.apostilada_por_id) vinculosInversos.set(registro.apostilada_por_id, chave);
    if (registro.tornada_sem_efeito_por_id) vinculosInversos.set(registro.tornada_sem_efeito_por_id, chave);
  }
  const correcoes = publicados.flatMap(({ registro, publicacao }) => {
    if (!TIPOS_CORRECAO.has(tipo(registro)) || publicacao.data > dataEmissao) return [];
    const alvo = chaveAtoReferenciado(registro, chavesPorId, vinculosInversos);
    return alvo ? [{ registro, publicacao, alvo }] : [];
  });
  const atosSemEfeito = new Set(correcoes
    .filter(({ registro }) => tipo(registro) === 'Tornar sem Efeito')
    .map(({ alvo }) => alvo));
  const chavesVistas = new Set();

  for (const { registro, publicacao } of publicados) {
    const { data, numero, veiculo } = publicacao;
    const chave = identificarAto(registro);
    if (data < dataInicial || data > dataFinal || data > dataEmissao || TIPOS_CORRECAO.has(tipo(registro)) || atosSemEfeito.has(chave)) continue;
    if (registro.id && chavesVistas.has(chave)) continue;
    if (registro.id) chavesVistas.add(chave);

    const classificacao = classificacaoFolhaOficiais(registro);
    if (classificacao === 'fora_da_folha') continue;
    if (!classificacao) {
      const tipoClassificado = veiculo === 'DOEMS' ? texto(registro.subtipo_geral) : tipo(registro);
      if (TIPOS_REVISAO.has(tipoClassificado)) pendencias.push({ registro, motivo: 'Confira o enquadramento para a folha.' });
      continue;
    }
    if (classificacao === 'punicao') {
      const posto = postoNaPunicao(registro, militar);
      if (!normalizarPostoGraduacao(posto)) {
        pendencias.push({ registro, motivo: 'Informe o posto ou a graduação em que a punição foi aplicada.' });
        continue;
      }
      if (!postoContaComoOficial(posto)) continue;
    }

    const evento = montarEventoRegistroMilitarFolhaAlteracoes(registro, data);
    const original = texto(registro.texto_publicacao || registro.texto_renderizado || registro.texto_oficial || registro.texto_base || registro.texto_complemento);
    if (!evento || !original) {
      pendencias.push({ registro, motivo: 'Complete o texto oficial da publicação.' });
      continue;
    }
    let textoPublicado = original;
    const referencias = [`${veiculo} nº ${numero}, de ${data.split('-').reverse().join('/')}`];
    for (const correcao of correcoes) {
      if (tipo(correcao.registro) !== 'Apostila' || correcao.alvo !== chave || atosSemEfeito.has(identificarAto(correcao.registro))) continue;
      const trecho = texto(correcao.registro.texto_errado);
      if (trecho && textoPublicado.includes(trecho)) {
        textoPublicado = textoPublicado.replace(trecho, () => texto(correcao.registro.texto_novo));
      } else {
        textoPublicado = [textoPublicado, texto(correcao.registro.texto_publicacao)].filter(Boolean).join('\n');
      }
      referencias.push(`Apostila no ${correcao.publicacao.veiculo} nº ${correcao.publicacao.numero}, de ${correcao.publicacao.data.split('-').reverse().join('/')}`);
    }
    const titulo = texto(registro.trabalho_profissional_titulo);
    if (classificacao === 'trabalho_profissional' && titulo && !textoPublicado.toLowerCase().includes(titulo.toLowerCase())) {
      textoPublicado = `${titulo}\n${textoPublicado}`;
    }
    const secao = secoes.find(({ id }) => id === (classificacao.startsWith('elogio_') ? 'elogio' : classificacao));
    secao.eventos.push({ ...evento, texto: textoPublicado, referenciaBoletim: referencias.join('. ') });
  }

  return { secoes, pendencias };
}
