import { base44 } from '@/api/base44Client';

async function invocar(payload) {
  const resposta = await base44.functions.invoke('diasNaoUteisGateway', payload);
  const corpo = resposta?.data ?? resposta;
  if (corpo?.error) throw new Error(corpo.error);
  return corpo;
}

export async function listarDiasNaoUteis() {
  const corpo = await invocar({ action: 'listar' });
  return corpo?.dias || [];
}

export async function criarDiaNaoUtil({ data, tipo, descricao }) {
  const corpo = await invocar({ action: 'criar', data: { data, tipo, descricao } });
  return corpo?.dia || null;
}

export async function excluirDiaNaoUtil(id) {
  return invocar({ action: 'excluir', id: String(id) });
}