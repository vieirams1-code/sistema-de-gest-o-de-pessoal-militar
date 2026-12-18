/**
 * Propagação de posto/graduação e quadro do cadastro do militar.
 *
 * Várias entidades operacionais guardam snapshots denormalizados do posto
 * (militar_posto, encarregado_posto, posto...). Esses snapshots alimentam
 * listas, cards, documentos e a geração dos textos das notas. Quando o posto
 * do militar muda na ficha, os snapshots precisam acompanhar — senão o resto
 * do sistema continua tratando o militar pelo posto antigo.
 *
 * Documentos históricos (publicações já emitidas, livro, punições, medalhas)
 * NÃO são reescritos: o ato publicado preserva o posto da época.
 */

export interface AlvoPostoMilitar {
  entidade: string;
  campoChave: string;
  campo: string;
  campoQuadro?: string;
}

export const ALVOS_POSTO_MILITAR: AlvoPostoMilitar[] = [
  { entidade: 'Ferias', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'PeriodoAquisitivo', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'OpcaoFeriasMilitar', campoChave: 'militar_id', campo: 'militar_posto', campoQuadro: 'militar_quadro' },
  { entidade: 'PlanoFerias', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'CreditoExtraFerias', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'DescontoFerias', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'Atestado', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'JISO', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'PublicacaoJISO', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'ContratoConvocacao', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'EscalaMilitar', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'Armamento', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'Demanda', campoChave: 'militar_id', campo: 'militar_posto_snapshot' },
  { entidade: 'Processo', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'SolicitacaoAtualizacao', campoChave: 'militar_id', campo: 'militar_posto' },
  { entidade: 'RespostaCampanhaPersonalizada', campoChave: 'militar_id', campo: 'militar_posto' },
  // Conferências cadastrais guardam o posto como prova de auditoria da época: não são reescritas.
  { entidade: 'ProcedimentoProcesso', campoChave: 'encarregado_id', campo: 'encarregado_posto', campoQuadro: 'encarregado_quadro' },
  { entidade: 'ProcedimentoEnvolvido', campoChave: 'militar_id', campo: 'posto', campoQuadro: 'quadro' },
];

const texto = (valor: unknown) => String(valor ?? '').trim();

export interface ResultadoPropagacaoPosto {
  militar_id: string;
  posto: string;
  atualizados: Record<string, number>;
  erros: Array<{ entidade: string; erro: string }>;
}

/**
 * Atualiza os snapshots de posto/quadro do militar nas entidades operacionais.
 * Nunca lança: falhas por entidade são reportadas em `erros`.
 */
export async function propagarPostoMilitar(
  base44: any,
  { militarId, posto, quadro }: { militarId: string; posto: string; quadro?: string },
): Promise<ResultadoPropagacaoPosto> {
  const resultado: ResultadoPropagacaoPosto = {
    militar_id: militarId,
    posto: texto(posto),
    atualizados: {},
    erros: [],
  };

  if (!militarId || !resultado.posto) return resultado;

  const entidades = base44?.asServiceRole?.entities;
  if (!entidades) return resultado;

  await Promise.all(ALVOS_POSTO_MILITAR.map(async (alvo) => {
    const entidade = entidades[alvo.entidade];
    if (!entidade || typeof entidade.updateMany !== 'function') return;

    const set: Record<string, string> = { [alvo.campo]: resultado.posto };
    if (alvo.campoQuadro && texto(quadro)) set[alvo.campoQuadro] = texto(quadro);

    try {
      let total = 0;
      let hasMore = true;
      let guarda = 0;
      while (hasMore && guarda < 20) {
        const resposta = await entidade.updateMany(
          { [alvo.campoChave]: militarId, [alvo.campo]: { $ne: resultado.posto } },
          { $set: set },
        );
        total += Number(resposta?.updated || 0);
        hasMore = resposta?.has_more === true;
        guarda += 1;
      }
      if (total > 0) resultado.atualizados[alvo.entidade] = total;
    } catch (erro: any) {
      resultado.erros.push({ entidade: alvo.entidade, erro: erro?.message || String(erro) });
    }
  }));

  return resultado;
}