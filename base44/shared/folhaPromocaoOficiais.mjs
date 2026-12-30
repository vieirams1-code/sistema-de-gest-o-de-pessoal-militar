import { filtroMilitaresPublicacao } from './publicacoesColetivas.ts';

const POSTOS = [
  ['Coronel', 'CEL'],
  ['Tenente Coronel', 'TC', 'Tenente-Coronel'],
  ['Major', 'MAJ'],
  ['Capitão', 'CAP', 'Capitao'],
  ['1º Tenente', '1º TEN', '1° Tenente'],
  ['2º Tenente', '2º TEN', '2° Tenente'],
  ['Aspirante', 'ASP', 'Aspirante a Oficial', 'Aspirante-a-Oficial', 'Asp Oficial', 'Asp Of'],
];

const texto = (valor) => String(valor ?? '').trim();
const chave = (valor) => texto(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replaceAll('°', 'º').replaceAll('-', ' ').replace(/\s+/g, ' ');
const postoOficial = (posto) => POSTOS.find((nomes) => nomes.some((nome) => chave(nome) === chave(posto)));

export const POSTOS_CONSULTA_OFICIAIS = [...new Set(POSTOS.flatMap((nomes) => nomes.flatMap((nome) => [nome, nome.toUpperCase()])))];
export const abreviarPostoOficial = (posto) => postoOficial(posto)?.[1] || texto(posto).toUpperCase();
export const ordemPostoOficial = (posto) => POSTOS.indexOf(postoOficial(posto));

const TIPOS = new Map([
  ['trabalho profissional de interesse da corporacao', 'trabalho_profissional'],
  ['trabalhos profissionais de interesse da corporacao', 'trabalho_profissional'],
  ['punicao', 'punicao'],
  ['punicao disciplinar', 'punicao'],
  ['elogio por acao de bravura', 'elogio_bravura'],
  ['elogio por acao meritoria', 'elogio_meritorio'],
  ['curso de extensao ou especializacao', 'curso'],
]);
const CAMPOS = new Map([
  ['trabalho_profissional', 'trabalhosProfissionais'],
  ['punicao', 'punicoes'],
  ['elogio_bravura', 'elogios'],
  ['elogio_meritorio', 'elogios'],
  ['curso', 'cursosExtensao'],
]);
const TIPOS_A_CONFERIR = new Set(['elogio individual', 'elogio coletivo', 'elogio', 'curso/estagio', 'cursos / estagios / capacitacoes', 'curso de graduacao ou pos graduacao']);
const DOEMS = 'registro de publicacao doems';

// Orienta o operador sobre o enquadramento que falta, já que o tipo da publicação
// (elogio genérico ou curso) não determina sozinho a seção da folha de oficiais.
function orientarEnquadramento(tipoClassificado) {
  if (tipoClassificado.startsWith('elogio')) {
    return 'defina o enquadramento na folha (ação de bravura ou ação meritória) no Registro de Publicações.';
  }
  if (tipoClassificado.includes('curso')) {
    return 'defina o enquadramento na folha (extensão/especialização, graduação/pós-graduação ou fora da folha) no Registro de Publicações.';
  }
  return 'confira o enquadramento desta publicação no Registro de Publicações.';
}

export function normalizarDataPublicacao(valor) {
  const raw = texto(valor);
  const iso = raw.match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0]
    || raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)?.slice(1).reverse().join('-');
  if (!iso) return '';
  const data = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === iso ? iso : '';
}

function atoOficial(registro) {
  const tipo = chave(registro.tipo_registro || registro.tipo);
  const doems = tipo === DOEMS;
  const origem = doems ? 'DOEMS' : 'BG';
  const data = normalizarDataPublicacao(doems ? registro.data_publicacao : registro.data_bg || registro.publicacao?.data_bg);
  const numero = texto(doems ? registro.doems_edicao_numero : registro.numero_bg || registro.publicacao?.numero_bg)
    .replace(/^(DOEMS|BG)\s*(?:n[º°.]\s*)?/i, '').trim();
  const referencia = data && numero ? `${origem} nº ${numero}, de ${data.split('-').reverse().join('/')}` : '';
  return { registro, tipo, tipoClassificado: doems ? chave(registro.subtipo_geral) : tipo, data, numero, referencia };
}

const idsVinculados = (registro) => new Set([
  registro.militar_id, ...(registro.militares_ids || []),
  ...(registro.militares_vinculados || []).map((vinculo) => vinculo.militar_id),
].filter(Boolean).map(String));

const chavePunicao = (data, numero, tipo) => tipo ? `${data}|${numero}|${chave(tipo)}` : '';
const atoAtivo = (status) => !/cancelad|anulad|sem efeito/.test(chave(status));

function corrigirTexto(ato, correcoes, cancelados) {
  const { registro } = ato;
  const referencias = [ato.referencia];
  let narrativa = texto(registro.texto_publicacao || registro.texto_renderizado || registro.texto_oficial || registro.texto_base || registro.texto_complemento);
  for (const correcao of correcoes) {
    const rubrica = correcao.registro;
    if (correcao.tipo !== 'apostila' || cancelados.has(rubrica.id)
      || (rubrica.publicacao_referencia_id !== registro.id && registro.apostilada_por_id !== rubrica.id)) continue;
    const trecho = texto(rubrica.texto_errado);
    if (trecho && narrativa.includes(trecho)) narrativa = narrativa.replace(trecho, () => texto(rubrica.texto_novo));
    else if (texto(rubrica.texto_publicacao)) narrativa = [narrativa, texto(rubrica.texto_publicacao)].filter(Boolean).join(' ');
    referencias.push(`Apostila no ${correcao.referencia}`);
  }
  return { narrativa, referencia: referencias.join('. ') };
}

export function montarSecoesOficiais(militarId, registros, punicoes, periodo, dataEmissao) {
  const id = String(militarId);
  const secoes = { trabalhosProfissionais: [], punicoes: [], elogios: [], cursosExtensao: [] };
  const pendencias = [];
  const atos = registros.filter((item) => idsVinculados(item).has(id)).map(atoOficial)
    .sort((a, b) => a.data.localeCompare(b.data));
  const noSemestre = (data) => Boolean(data) && data >= periodo.inicio && data <= periodo.fim && data <= dataEmissao;
  const correcoes = atos.filter((ato) => ato.referencia && ato.data <= dataEmissao &&
    ['apostila', 'tornar sem efeito'].includes(ato.tipo));
  const cancelamentos = new Set(correcoes.filter((ato) => ato.tipo === 'tornar sem efeito').map((ato) => ato.registro.id));
  const cancelados = new Set(correcoes.filter((ato) => cancelamentos.has(ato.registro.id))
    .map((ato) => ato.registro.publicacao_referencia_id).filter(Boolean));
  const punicoesRegistradas = new Set();

  for (const ato of atos) {
    if (!noSemestre(ato.data)) continue;
    const { registro, tipoClassificado, referencia } = ato;
    const categoria = CAMPOS.has(registro.folha_oficiais_classificacao)
      ? registro.folha_oficiais_classificacao : TIPOS.get(tipoClassificado);
    if (categoria === 'punicao' && referencia) {
      const assinatura = chavePunicao(ato.data, ato.numero, registro.tipo_punicao);
      if (assinatura) punicoesRegistradas.add(assinatura);
    }
    if (registro.folha_oficiais_classificacao === 'fora_da_folha' || !atoAtivo(registro.status) || cancelados.has(registro.id)
      || cancelamentos.has(registro.tornada_sem_efeito_por_id)) continue;
    if (!categoria) {
      if (referencia && TIPOS_A_CONFERIR.has(tipoClassificado)) {
        const rotulo = registro.subtipo_geral || registro.tipo_registro || registro.tipo;
        pendencias.push(`${rotulo} · ${referencia} · ${orientarEnquadramento(tipoClassificado)}`);
      }
      continue;
    }
    if (!referencia) {
      pendencias.push('Complete o número do BG ou a edição do DOEMS da publicação.');
      continue;
    }
    if (categoria === 'punicao') {
      const individual = !registro.coletiva || registro.militar_id === id;
      const posto = individual
        ? registro.folha_oficiais_posto_punicao || registro.militar_posto
        : (registro.militares_vinculados || []).find((v) => String(v.militar_id) === id)?.militar_posto;
      if (!texto(posto)) pendencias.push(`${referencia} · informe o posto ou a graduação na punição.`);
      if (!postoOficial(posto)) continue;
    }
    const conteudo = corrigirTexto(ato, correcoes, cancelados);
    const titulo = categoria === 'trabalho_profissional' ? texto(registro.trabalho_profissional_titulo) : '';
    if (titulo && !chave(conteudo.narrativa).includes(chave(titulo))) conteudo.narrativa = [titulo, conteudo.narrativa].filter(Boolean).join(' — ');
    if (!conteudo.narrativa) {
      pendencias.push(`${referencia} · confira o texto publicado.`);
      continue;
    }
    secoes[CAMPOS.get(categoria)].push({ data: ato.data, texto: `${conteudo.referencia} — ${conteudo.narrativa}` });
  }

  for (const punicao of punicoes) {
    const data = normalizarDataPublicacao(punicao.boletim_data);
    const numero = texto(punicao.boletim_numero);
    if (String(punicao.militar_id) !== id || !noSemestre(data) || !numero || !atoAtivo(punicao.status_punicao)
      || !postoOficial(punicao.posto_graduacao) || punicoesRegistradas.has(chavePunicao(data, numero, punicao.tipo_punicao))) continue;
    const dias = Number(punicao.dias_punicao || 0);
    const descricao = [punicao.tipo_punicao, dias > 0 ? `${dias} ${dias === 1 ? 'dia' : 'dias'}` : ''].filter(Boolean).join(', ');
    const referencia = `BG nº ${numero}, de ${data.split('-').reverse().join('/')}`;
    secoes.punicoes.push({ data, texto: [referencia, descricao].filter(Boolean).join(' — ') });
  }
  for (const campo of Object.keys(secoes)) {
    secoes[campo] = [...new Set(secoes[campo].sort((a, b) => a.data.localeCompare(b.data)).map((entrada) => entrada.texto))];
  }
  return { ...secoes, pendencias: [...new Set(pendencias)] };
}

async function listarPaginas(entidade, filtro) {
  const itens = [];
  const limite = 250;
  for (let offset = 0; ; offset += limite) {
    const resposta = await entidade.filter(filtro, 'id', limite, offset);
    const pagina = Array.isArray(resposta) ? resposta : resposta.items;
    itens.push(...pagina);
    if (pagina.length < limite) return itens;
  }
}

export async function buscarAtosParaOficiais(entidades, militares, periodo, dataEmissao) {
  const ids = [...new Set(militares.map((militar) => militar.id))];
  const registrosPorMilitar = new Map(ids.map((id) => [String(id), []]));
  const punicoesPorMilitar = new Map(ids.map((id) => [String(id), []]));
  const intervalo = { $gte: periodo.inicio, $lte: periodo.fim < dataEmissao ? periodo.fim : dataEmissao };
  const intervaloCorrecoes = { $gte: periodo.inicio, $lte: dataEmissao };
  const idsProcessados = new Set();
  for (let inicio = 0; inicio < ids.length; inicio += 120) {
    const lote = ids.slice(inicio, inicio + 120);
    const filtroId = { militar_id: { $in: lote } };
    const [publicacoes, livro, punicoes] = await Promise.all([
      listarPaginas(entidades.PublicacaoExOfficio, { $and: [filtroMilitaresPublicacao(lote), { $or: [
        { data_bg: intervalo },
        { tipo: 'Registro de Publicação DOEMS', data_publicacao: intervalo },
        { tipo: { $in: ['Apostila', 'Tornar sem Efeito'] }, data_bg: intervaloCorrecoes },
      ] }] }),
      listarPaginas(entidades.RegistroLivro, { ...filtroId, data_bg: intervalo }),
      listarPaginas(entidades.PunicaoDisciplinar, { ...filtroId, boletim_data: intervalo }),
    ]);
    for (const item of [...publicacoes, ...livro]) {
      const chaveId = `${item.tipo_registro ? 'livro' : 'publicacao'}:${item.id}`;
      if (idsProcessados.has(chaveId)) continue;
      idsProcessados.add(chaveId);
      for (const id of idsVinculados(item)) registrosPorMilitar.get(id)?.push(item);
    }
    for (const item of punicoes) punicoesPorMilitar.get(String(item.militar_id))?.push(item);
  }
  return { registrosPorMilitar, punicoesPorMilitar };
}