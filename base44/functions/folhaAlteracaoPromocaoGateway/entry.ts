import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  POSTOS_CONSULTA_OFICIAIS, abreviarPostoOficial, buscarAtosParaOficiais, montarSecoesOficiais,
  normalizarDataPublicacao, ordemPostoOficial,
} from '../../shared/folhaPromocaoOficiais.mjs';

// =====================================================================
// folhaAlteracaoPromocaoGateway
// ---------------------------------------------------------------------
// Monta as folhas de alteração semestrais para fins de promoção.
//
// Regras:
//   - autentica o usuário real;
//   - reaproveita getScopedMilitares para respeitar o escopo de acesso;
//   - lista sargentos ou oficiais e aspirantes conforme o modelo;
//   - elogios e cursos: publicações do período (data de publicação);
//   - punições: somente do período e aplicadas quando já era sargento BM;
//   - deduplica atos repetidos por importações em lotes distintos.
// =====================================================================

const POSTOS_SARGENTO = ['1º Sargento', '2º Sargento', '3º Sargento'];

const TIPOS_ELOGIO = ['Elogio Individual', 'ELOGIO COLETIVO', 'Elogio Coletivo'];
const TIPOS_CURSO_EXTENSAO = ['Curso de Extensão ou Especialização', 'Cursos / Estágios / Capacitações'];
const TIPOS_CURSO_GRADUACAO = ['Curso de Graduação ou Pós-Graduação'];
const TIPOS_PUBLICACAO = [...TIPOS_ELOGIO, ...TIPOS_CURSO_EXTENSAO, ...TIPOS_CURSO_GRADUACAO];

const ORDEM_POSTO = { '1º Sargento': 1, '2º Sargento': 2, '3º Sargento': 3 };

const MESES_EXTENSO = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const ABREVIATURAS_POSTO = {
  '1º Sargento': '1º SGT',
  '2º Sargento': '2º SGT',
  '3º Sargento': '3º SGT',
};

function resolverPeriodo(semestre, ano) {
  const inicio = semestre === 1 ? `${ano}-01-01` : `${ano}-07-01`;
  const fim = semestre === 1 ? `${ano}-06-30` : `${ano}-12-31`;
  const prazoAno = semestre === 1 ? ano : ano + 1;
  const prazoMes = semestre === 1 ? 7 : 1;
  return {
    semestre,
    ano,
    inicio,
    fim,
    referencia: `${semestre}º SEMESTRE DE ${ano}`,
    prazoTexto: `15 de ${semestre === 1 ? 'julho' : 'janeiro'} de ${prazoAno}`,
    prazoISO: `${prazoAno}-${String(prazoMes).padStart(2, '0')}-15`,
  };
}

function normalizarDataISO(valor) {
  if (!valor) return '';
  const texto = String(valor).trim();
  if (!texto) return '';
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function dataDentroDoPeriodo(valor, periodo) {
  const iso = normalizarDataISO(valor);
  return Boolean(iso) && iso >= periodo.inicio && iso <= periodo.fim;
}

function formatarDataBR(valor) {
  const iso = normalizarDataISO(valor);
  if (!iso) return '';
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

function abreviarPosto(posto) {
  const valor = String(posto || '').trim();
  return ABREVIATURAS_POSTO[valor] || valor.toUpperCase();
}

function montarIdentificacao(militar, oficiais = false) {
  const posto = oficiais ? abreviarPostoOficial(militar?.posto_graduacao) : abreviarPosto(militar?.posto_graduacao);
  const quadro = String(militar?.quadro || '').trim().replace(/\./g, '');
  const nome = String(militar?.nome_completo || '').trim();
  return [posto, quadro, nome].filter(Boolean).join(' ');
}

function resolverUnidade(militar) {
  return String(militar?.lotacao || militar?.estrutura_nome || militar?.grupamento_nome || '').trim();
}

async function listarEmLotes(entity, query, limite = 500) {
  const registros = [];
  for (let pagina = 0; pagina < 10; pagina += 1) {
    const resposta = await entity.filter(query, '-created_date', limite, pagina * limite);
    const itens = Array.isArray(resposta) ? resposta : (resposta?.items || []);
    registros.push(...itens);
    if (itens.length < limite) break;
  }
  return registros;
}

function militaresDaPublicacao(publicacao) {
  const ids = new Set();
  if (publicacao?.militar_id) ids.add(publicacao.militar_id);
  (publicacao?.militares_ids || []).forEach((id) => { if (id) ids.add(id); });
  (publicacao?.militares_vinculados || []).forEach((vinculo) => {
    if (vinculo?.militar_id) ids.add(vinculo.militar_id);
  });
  return ids;
}

function montarEntradaPublicacao(publicacao) {
  const dataReferencia = publicacao?.data_bg || publicacao?.data_publicacao;
  const dataBR = formatarDataBR(dataReferencia);
  const boletim = publicacao?.numero_bg ? `BG ${publicacao.numero_bg}` : '';
  const nota = publicacao?.nota_para_bg ? `NOTA N. ${publicacao.nota_para_bg}` : '';
  const referencia = [boletim, dataBR ? `de ${dataBR}` : '', nota].filter(Boolean).join(', ');
  const texto = String(publicacao?.texto_publicacao || publicacao?.texto_base || '').trim();

  return {
    id: publicacao.id,
    tipo: publicacao.tipo,
    data: normalizarDataISO(dataReferencia),
    referencia,
    textoCompleto: referencia && texto ? `${referencia} - ${texto}` : (texto || referencia),
  };
}

function montarEntradaPunicao(punicao) {
  const dataReferencia = punicao?.data_punicao || punicao?.boletim_data;
  const dias = Number(punicao?.dias_punicao || 0);
  const descricao = [
    punicao?.tipo_punicao,
    dias > 0 ? `${dias} ${dias === 1 ? 'dia' : 'dias'}` : '',
  ].filter(Boolean).join(', ');
  const boletim = punicao?.boletim_numero ? `BG ${punicao.boletim_numero}` : '';
  const dataBR = formatarDataBR(punicao?.boletim_data || punicao?.data_punicao);
  const referencia = [boletim, dataBR ? `de ${dataBR}` : ''].filter(Boolean).join(', ');

  return {
    id: punicao.id,
    tipo: punicao?.tipo_punicao,
    data: normalizarDataISO(dataReferencia),
    textoCompleto: [descricao, referencia].filter(Boolean).join(' — '),
  };
}

function deduplicar(entradas = []) {
  const vistos = new Set();
  return entradas.filter((entrada) => {
    const chave = [
      entrada.tipo || '',
      entrada.referencia || '',
      String(entrada.textoCompleto || '').replace(/\s+/g, ' ').trim(),
    ].join('|');
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

function ordenarPorData(entradas = []) {
  return [...entradas].sort((a, b) => (a.data || '').localeCompare(b.data || ''));
}

function textoOuNaoHouve(entradas = []) {
  const textos = entradas.map((entrada) => entrada.textoCompleto).filter(Boolean);
  return textos.length ? textos : ['NÃO HOUVE'];
}

function listarUnidades(militares) {
  return [...new Set(militares.flatMap((militar) => [
    String(militar.estrutura_nome || '').trim(),
    String(militar.lotacao || '').trim(),
  ]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function atividadeValida(militar) {
  return militar && !militar.merged_into_id && militar.status_cadastro !== 'Inativo';
}

async function montarFolhasDosOficiais(base44, periodo, dataEmissao) {
  const militares = [];
  for (let offset = 0; ; ) {
    const resposta = await base44.functions.invoke('getScopedMilitares', {
      postoGraduacaoFiltros: POSTOS_CONSULTA_OFICIAIS,
      limit: 500,
      offset,
    });
    const dados = resposta?.data ?? resposta ?? {};
    if (dados.error) return Response.json({ error: dados.error }, { status: 403 });
    const pagina = dados.militares || [];
    militares.push(...pagina.filter(atividadeValida));
    if (!dados.meta?.hasMore || !pagina.length) break;
    offset += pagina.length;
  }

  const { registrosPorMilitar, punicoesPorMilitar } = await buscarAtosParaOficiais(
    base44.asServiceRole.entities, militares, periodo, dataEmissao,
  );
  const folhas = militares.map((militar) => {
    const id = String(militar.id);
    const secoes = montarSecoesOficiais(
      id, registrosPorMilitar.get(id) || [], punicoesPorMilitar.get(id) || [], periodo, dataEmissao,
    );
    return {
      id,
      modelo: 'oficiais',
      militar: {
        id,
        nome_completo: militar.nome_completo || '',
        posto_graduacao: militar.posto_graduacao || '',
        quadro: militar.quadro || '',
        matricula: militar.matricula_atual || militar.matricula || '',
        estrutura_nome: militar.estrutura_nome || '',
        lotacao: militar.lotacao || '',
      },
      identificacao: montarIdentificacao(militar, true),
      unidade: resolverUnidade(militar),
      ...secoes,
      totais: {
        trabalhos: secoes.trabalhosProfissionais.length,
        punicoes: secoes.punicoes.length,
        elogios: secoes.elogios.length,
        cursos: secoes.cursosExtensao.length,
      },
    };
  });
  folhas.sort((a, b) => a.unidade.localeCompare(b.unidade, 'pt-BR')
    || ordemPostoOficial(a.militar.posto_graduacao) - ordemPostoOficial(b.militar.posto_graduacao)
    || a.militar.nome_completo.localeCompare(b.militar.nome_completo, 'pt-BR'));
  return Response.json({ publico: 'oficiais', periodo, folhas, unidades: listarUnidades(militares) });
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    const usuario = await base44.auth.me().catch((erro) => (erro?.status === 401 ? null : Promise.reject(erro)));
    if (!usuario) return Response.json({ error: 'Não autenticado' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const semestre = Number(body?.semestre) === 1 ? 1 : 2;
    const ano = Number(body?.ano);
    if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
      return Response.json({ error: 'Ano de referência inválido' }, { status: 400 });
    }

    const periodo = resolverPeriodo(semestre, ano);
    if (body?.publico === 'oficiais') {
      const dataEmissao = normalizarDataPublicacao(body.dataEmissao) ||
        new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Campo_Grande' });
      return await montarFolhasDosOficiais(base44, periodo, dataEmissao);
    }

    const respostaMilitares = await base44.functions.invoke('getScopedMilitares', {
      postoGraduacaoFiltros: POSTOS_SARGENTO,
      limit: 1000,
      offset: 0,
    });
    const dadosMilitares = respostaMilitares?.data ?? respostaMilitares ?? {};
    if (dadosMilitares?.error) {
      return Response.json({ error: dadosMilitares.error }, { status: 403 });
    }

    const militares = (dadosMilitares.militares || []).filter(atividadeValida);

    const idsMilitares = new Set(militares.map((militar) => militar.id));

    const [publicacoes, punicoes] = await Promise.all([
      listarEmLotes(base44.asServiceRole.entities.PublicacaoExOfficio, { tipo: { $in: TIPOS_PUBLICACAO } }),
      listarEmLotes(base44.asServiceRole.entities.PunicaoDisciplinar, {}),
    ]);

    const elogiosPorMilitar = new Map();
    const cursosExtensaoPorMilitar = new Map();
    const cursosGraduacaoPorMilitar = new Map();
    const punicoesPorMilitar = new Map();

    const registrar = (mapa, militarId, entrada) => {
      if (!mapa.has(militarId)) mapa.set(militarId, []);
      mapa.get(militarId).push(entrada);
    };

    publicacoes.forEach((publicacao) => {
      if (!dataDentroDoPeriodo(publicacao?.data_publicacao || publicacao?.data_bg, periodo)) return;
      const entrada = montarEntradaPublicacao(publicacao);
      const destino = TIPOS_ELOGIO.includes(publicacao.tipo)
        ? elogiosPorMilitar
        : TIPOS_CURSO_GRADUACAO.includes(publicacao.tipo)
          ? cursosGraduacaoPorMilitar
          : cursosExtensaoPorMilitar;

      militaresDaPublicacao(publicacao).forEach((militarId) => {
        if (idsMilitares.has(militarId)) registrar(destino, militarId, entrada);
      });
    });

    punicoes.forEach((punicao) => {
      const militarId = punicao?.militar_id;
      if (!militarId || !idsMilitares.has(militarId)) return;
      if (!dataDentroDoPeriodo(punicao?.data_punicao || punicao?.boletim_data, periodo)) return;

      // Somente punições aplicadas quando o militar já era sargento BM.
      const postoPunicao = String(punicao?.posto_graduacao || '').trim();
      if (postoPunicao && !POSTOS_SARGENTO.includes(postoPunicao)) return;

      registrar(punicoesPorMilitar, militarId, montarEntradaPunicao(punicao));
    });

    const folhas = militares.map((militar) => {
      const elogios = ordenarPorData(deduplicar(elogiosPorMilitar.get(militar.id) || []));
      const punicoesMilitar = ordenarPorData(deduplicar(punicoesPorMilitar.get(militar.id) || []));
      const cursosExtensao = ordenarPorData(deduplicar(cursosExtensaoPorMilitar.get(militar.id) || []));
      const cursosGraduacao = ordenarPorData(deduplicar(cursosGraduacaoPorMilitar.get(militar.id) || []));

      return {
        id: militar.id,
        militar: {
          id: militar.id,
          nome_completo: militar.nome_completo || '',
          posto_graduacao: militar.posto_graduacao || '',
          quadro: militar.quadro || '',
          matricula: militar.matricula || '',
          estrutura_nome: militar.estrutura_nome || '',
          lotacao: militar.lotacao || '',
          comportamento: militar.comportamento || '',
        },
        identificacao: montarIdentificacao(militar),
        unidade: resolverUnidade(militar),
        comportamento: String(militar.comportamento || '').trim() || 'NÃO INFORMADO',
        punicoes: textoOuNaoHouve(punicoesMilitar),
        elogios: textoOuNaoHouve(elogios),
        cursosExtensao: textoOuNaoHouve(cursosExtensao),
        cursosGraduacao: textoOuNaoHouve(cursosGraduacao),
        totais: {
          punicoes: punicoesMilitar.length,
          elogios: elogios.length,
          cursos: cursosExtensao.length + cursosGraduacao.length,
        },
      };
    });

    const unidades = listarUnidades(militares);

    folhas.sort((a, b) => {
      const unidade = String(a.unidade).localeCompare(String(b.unidade), 'pt-BR');
      if (unidade !== 0) return unidade;
      const posto = (ORDEM_POSTO[a.militar.posto_graduacao] || 9) - (ORDEM_POSTO[b.militar.posto_graduacao] || 9);
      if (posto !== 0) return posto;
      return String(a.militar.nome_completo).localeCompare(String(b.militar.nome_completo), 'pt-BR');
    });

    return Response.json({ periodo, folhas, unidades });
  } catch (error) {
    return Response.json({ error: error?.message || 'Falha ao montar as folhas' }, { status: 500 });
  }
}
