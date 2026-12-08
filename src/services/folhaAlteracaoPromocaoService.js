import { base44 } from '@/api/base44Client';

/**
 * Carrega as folhas de alteração semestrais (praças) montadas no backend,
 * respeitando o escopo de acesso do usuário.
 */
export async function carregarDadosFolhaAlteracao({ semestre, ano }) {
  const resposta = await base44.functions.invoke('folhaAlteracaoPromocaoGateway', { semestre, ano });
  const dados = resposta?.data ?? {};

  if (dados?.error) throw new Error(dados.error);

  return {
    periodo: dados.periodo,
    folhas: dados.folhas || [],
    unidades: dados.unidades || [],
  };
}