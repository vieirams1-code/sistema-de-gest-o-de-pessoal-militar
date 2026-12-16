import { base44 } from '@/api/base44Client';

/**
 * Carrega as folhas de alteração semestrais montadas no backend,
 * respeitando o escopo de acesso do usuário.
 */
export async function carregarDadosFolhaAlteracao({ semestre, ano, publico, dataEmissao }) {
  const resposta = await base44.functions.invoke('folhaAlteracaoPromocaoGateway', {
    semestre, ano, ...(publico === 'oficiais' ? { publico, dataEmissao } : {}),
  });
  const dados = resposta?.data ?? {};

  if (dados?.error) throw new Error(dados.error);
  if (publico === 'oficiais' && dados.publico !== 'oficiais') {
    throw new Error('A folha de oficiais ainda não foi disponibilizada pelo servidor.');
  }

  return {
    periodo: dados.periodo,
    folhas: dados.folhas || [],
    unidades: dados.unidades || [],
  };
}
