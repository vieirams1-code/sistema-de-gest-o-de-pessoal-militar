import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { CONJUNTOS, conjuntoPorChave } from '../../shared/assistente/catalogo.ts';
import {
  resolverContextoAssistente,
  descreverEscopo,
  resolverMilitaresPermitidos,
} from '../../shared/assistente/permissoes.ts';

const LIMITE_MAX = 200;
const LIMITE_PADRAO = 50;
const MAX_LINHAS_IA = 20;

const escaparRegex = (valor: string) => String(valor || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normalizar = (valor: any) => String(valor ?? '').trim();

function converterValor(campo: string, valor: any) {
  const texto = normalizar(valor);
  if (['inativo', 'ativa', 'ativo'].includes(campo)) {
    const minusculo = texto.toLowerCase();
    if (minusculo === 'true' || minusculo === 'sim') return true;
    if (minusculo === 'false' || minusculo === 'nao' || minusculo === 'não') return false;
  }
  return texto;
}

/**
 * Monta o filtro do banco a partir dos filtros autorizados do catálogo.
 * Qualquer campo ou operador fora do catálogo é descartado.
 */
function montarFiltro(conjunto: any, filtros: any[]) {
  const consulta: Record<string, any> = {};
  const aplicados: { campo: string; operador: string; valor: string }[] = [];

  (Array.isArray(filtros) ? filtros : []).forEach((filtro) => {
    const definicao = conjunto.filtros.find((item: any) => item.campo === filtro?.campo);
    if (!definicao) return;
    const valor = normalizar(filtro?.valor);
    if (!valor) return;
    const operador = normalizar(filtro?.operador).toLowerCase();

    if (operador === 'contem' && definicao.tipo === 'texto') {
      consulta[definicao.campo] = { $regex: escaparRegex(valor), $options: 'i' };
    } else if (operador === 'em') {
      const lista = valor.split(',').map((item) => converterValor(definicao.campo, item)).filter((item) => item !== '');
      if (!lista.length) return;
      consulta[definicao.campo] = { $in: lista };
    } else if (operador === 'de') {
      consulta[definicao.campo] = { $gte: valor };
    } else if (operador === 'ate') {
      consulta[definicao.campo] = { $lte: valor };
    } else {
      consulta[definicao.campo] = converterValor(definicao.campo, valor);
    }

    aplicados.push({ campo: definicao.label, operador, valor });
  });

  return { consulta, aplicados };
}

function descreverCatalogo() {
  return CONJUNTOS.map((conjunto) => (
    `- ${conjunto.key} | entidade: ${conjunto.entidade} | campos: ${conjunto.campos.map((c) => c.campo).join(', ')} | filtros: ${conjunto.filtros.map((f) => `${f.campo} (${f.tipo}${f.valores ? `: ${f.valores.join(' | ')}` : ''})`).join(', ')}`
  )).join('\n');
}

function resumoDeterministico(conjunto: any, total: number, aplicados: any[]) {
  const filtrosTexto = aplicados.length
    ? ` Filtros aplicados: ${aplicados.map((filtro) => `${filtro.campo} ${filtro.operador} "${filtro.valor}"`).join('; ')}.`
    : '';
  if (!total) {
    return `Negativo, Senhor(a). Nenhum registro de ${conjunto.label.toLowerCase()} foi localizado com os critérios informados.${filtrosTexto}`;
  }
  return `Cumprido, Senhor(a). Localizei ${total} registro(s) em ${conjunto.label.toLowerCase()}.${filtrosTexto} Os dados estão disponíveis abaixo e a planilha pode ser gerada pelo botão "Planilha".`;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Não autenticado.' }, { status: 401 });

    const contexto = await resolverContextoAssistente(base44, user);
    if (!contexto.podeUsar) {
      return Response.json(
        { error: 'Acesso ao assistente não autorizado para este usuário.' },
        { status: 403 },
      );
    }

    const corpo = await req.json().catch(() => ({}));
    const pergunta = normalizar(corpo?.pergunta).slice(0, 600);
    if (!pergunta) return Response.json({ error: 'Informe a consulta desejada.' }, { status: 400 });

    const arquivos = (Array.isArray(corpo?.arquivos) ? corpo.arquivos : [])
      .map((item: any) => ({ file_uri: normalizar(item?.file_uri), file_name: normalizar(item?.file_name) }))
      .filter((item: any) => item.file_uri)
      .slice(0, 5);

    // Leitura dos anexos: o modelo recebe a referência privada e devolve o conteúdo relevante.
    let conteudoDocumentos = '';
    if (arquivos.length) {
      try {
        conteudoDocumentos = normalizar(await base44.integrations.Core.InvokeLLM({
          prompt: [
            'Você é o Soldado Bombeiro "Chamas", assistente do SGP Militar (Corpo de Bombeiros Militar).',
            'Analise os documentos anexados e extraia, de forma objetiva, os dados e trechos que respondem ao pedido do superior.',
            'Não invente informação que não conste dos documentos.',
            `Pedido do superior: "${pergunta}"`,
            'Responda em texto corrido, em português do Brasil, com no máximo 400 palavras.',
          ].join('\n'),
          file_urls: arquivos.map((arquivo: any) => arquivo.file_uri),
        })).slice(0, 6000);
      } catch (erroDocumento: any) {
        console.error('[assistenteMilitar] falha ao ler anexos', erroDocumento?.message);
      }
    }

    const historico = Array.isArray(corpo?.historico) ? corpo.historico.slice(-6) : [];
    const historicoTexto = historico
      .map((item: any) => `${item?.autor === 'usuario' ? 'Superior' : 'Assistente'}: ${normalizar(item?.texto).slice(0, 240)}`)
      .join('\n');

    const hoje = new Date().toISOString().slice(0, 10);

    const plano = await base44.integrations.Core.InvokeLLM({
      prompt: [
        'Você interpreta pedidos de consulta de dados do SGP Militar (Corpo de Bombeiros Militar) e devolve um plano de consulta.',
        'O usuário é um superior hierárquico. O assistente é um Soldado Bombeiro e apenas consulta dados, nunca altera.',
        `Data de hoje: ${hoje}.`,
        'Conjuntos disponíveis (chave | entidade | campos devolvidos | filtros permitidos):',
        descreverCatalogo(),
        'Regras obrigatórias:',
        '1. Escolha exatamente uma chave de conjunto. Nunca invente conjunto, campo ou filtro.',
        '2. Use somente filtros listados para o conjunto escolhido.',
        '3. Operadores permitidos: igual, contem (texto parcial), em (vários valores separados por vírgula), de (a partir de), ate (até).',
        '4. Datas sempre no formato YYYY-MM-DD. Converta expressões relativas usando a data de hoje.',
        '5. "período aquisitivo em aberto" = conjunto periodos_aquisitivos, filtros status em "Pendente,Disponível,Previsto,Parcialmente Gozado" e inativo igual "false".',
        '6. ano_referencia é texto no formato AAAA/AAAA (ex.: 2024/2025). Para "24/25" use ano_referencia contem "2024/2025".',
        '7. "férias em curso" = conjunto ferias, status igual "Em Curso". "férias previstas" = status igual "Prevista".',
        '8. Se o pedido não for consulta de dados (saudação, dúvida geral), use conjunto "indefinido" e escreva a resposta em resposta_direta, em linguagem militar respeitosa.',
        '9. Se o pedido citar "planilha" ou "exportar", a consulta continua sendo a mesma: apenas selecione o conjunto e os filtros.',
        '10. Se houver documentos anexados e o pedido tratar do conteúdo deles, use conjunto "indefinido" e escreva em resposta_direta a análise, em linguagem militar respeitosa.',
        historicoTexto ? `Histórico recente da conversa:\n${historicoTexto}` : '',
        conteudoDocumentos ? `Conteúdo dos documentos anexados:\n${conteudoDocumentos}` : '',
        `Pedido do superior: "${pergunta}"`,
      ].filter(Boolean).join('\n\n'),
      response_json_schema: {
        type: 'object',
        properties: {
          conjunto: { type: 'string', description: 'Chave do conjunto ou "indefinido".' },
          filtros: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                campo: { type: 'string' },
                operador: { type: 'string' },
                valor: { type: 'string' },
              },
              required: ['campo', 'operador', 'valor'],
            },
          },
          limite: { type: 'number' },
          resposta_direta: { type: 'string' },
          resumo: { type: 'string' },
        },
        required: ['conjunto'],
      },
    });

    const chave = normalizar(plano?.conjunto).toLowerCase();
    const conjunto = conjuntoPorChave(chave);

    if (!conjunto) {
      return Response.json({
        resposta: normalizar(plano?.resposta_direta)
          || conteudoDocumentos
          || 'Às ordens, Senhor(a). Posso consultar efetivo, férias, períodos aquisitivos, atestados, JISOs, publicações, punições, armamentos, livro, contratos, cursos, promoções e lotações. Determine o dado desejado.',
        resultado: null,
      });
    }

    // Escopo organizacional — verificado no servidor.
    const escopo = descreverEscopo(contexto.acessos, contexto.temAcessoGlobal);
    const militaresPermitidos = await resolverMilitaresPermitidos(base44, escopo);

    if (militaresPermitidos && conjunto.escopo === 'global') {
      return Response.json({
        resposta: `Negativo, Senhor(a). A consulta de ${conjunto.label.toLowerCase()} exige escopo organizacional global, que não consta no seu acesso.`,
        resultado: null,
      });
    }

    const { consulta, aplicados } = montarFiltro(conjunto, plano?.filtros);

    if (militaresPermitidos && conjunto.escopo === 'id') {
      consulta.id = { $in: militaresPermitidos };
    }
    if (militaresPermitidos && conjunto.escopo === 'militar_id') {
      consulta.militar_id = { $in: militaresPermitidos };
    }

    const limitePlano = Number(plano?.limite);
    const limite = Math.min(
      Number.isFinite(limitePlano) && limitePlano > 0 ? Math.floor(limitePlano) : LIMITE_PADRAO,
      LIMITE_MAX,
    );

    const registrosBrutos = (militaresPermitidos && militaresPermitidos.length === 0)
      ? []
      : await base44.asServiceRole.entities[conjunto.entidade].filter(consulta, conjunto.ordenar, limite);

    const registros = (registrosBrutos || []).map((registro: any) => {
      const linha: Record<string, any> = { id: registro?.id };
      conjunto.campos.forEach((campo: any) => {
        linha[campo.campo] = registro?.[campo.campo] ?? null;
      });
      return linha;
    });

    const total = registros.length;
    const amostra = registros.slice(0, MAX_LINHAS_IA).map((registro: any) => {
      const linha: Record<string, any> = {};
      conjunto.campos.forEach((campo: any) => {
        const valor = registro?.[campo.campo];
        if (valor !== null && valor !== undefined && valor !== '') linha[campo.label] = valor;
      });
      return linha;
    });

    let resposta = '';
    try {
      resposta = await base44.integrations.Core.InvokeLLM({
        prompt: [
          'Você é o Soldado Bombeiro "Chamas", assistente de dados do SGP Militar.',
          'Fale com o usuário como seu superior hierárquico: tratamento "Senhor(a)" ou "Comandante", tom militar, respeitoso, objetivo e conciso.',
          'Nunca invente dados: use exclusivamente as informações fornecidas. Nunca sugira alterações no sistema.',
          'Máximo de 70 palavras. Informe o total encontrado e destaque o que for mais relevante da amostra.',
          'Não use markdown (sem asteriscos, sem títulos), não assine a mensagem e não repita os dados em lista: eles já aparecem na tabela.',
          `Pedido do superior: "${pergunta}"`,
          `Conjunto consultado: ${conjunto.label} (${conjunto.entidade})`,
          `Filtros aplicados: ${aplicados.length ? aplicados.map((filtro) => `${filtro.campo} ${filtro.operador} ${filtro.valor}`).join('; ') : 'nenhum'}`,
          `Total de registros encontrados: ${total}${total === limite ? ' (limite de exibição atingido)' : ''}`,
          `Amostra dos registros (JSON): ${JSON.stringify(amostra)}`,
          conteudoDocumentos ? `Conteúdo dos documentos anexados:\n${conteudoDocumentos}` : '',
          total === 0
            ? 'Não há registros: informe que nada foi localizado com esses critérios.'
            : 'Se o superior pediu planilha, confirme que a planilha está disponível no botão abaixo.',
        ].join('\n'),
      });
    } catch (erroIa) {
      console.error('[assistenteMilitar] falha na redação da resposta', erroIa?.message);
      resposta = '';
    }

    return Response.json({
      resposta: normalizar(resposta) || resumoDeterministico(conjunto, total, aplicados),
      resultado: {
        conjunto: conjunto.key,
        conjuntoLabel: conjunto.label,
        total,
        truncado: total >= limite,
        colunas: conjunto.campos.map((campo: any) => ({ campo: campo.campo, label: campo.label })),
        registros,
        filtros: aplicados,
      },
    });
  } catch (error: any) {
    console.error('[assistenteMilitar] erro', error?.message);
    return Response.json({ error: error?.message || 'Falha ao processar a consulta.' }, { status: 500 });
  }
}