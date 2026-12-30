import { base44 } from '@/api/base44Client';

async function invocar(payload) {
  const resposta = await base44.functions.invoke('corrigirPublicacaoGateway', payload);
  const dados = resposta?.data ?? resposta;
  if (!dados || dados.error) {
    throw new Error(dados?.error || 'Falha ao executar a operação na publicação.');
  }
  return dados;
}

export function corrigirPublicacao({ publicacaoId, motivo, alteracoes }) {
  return invocar({ action: 'corrigir', publicacaoId, motivo, alteracoes });
}

export function excluirDuplicataPublicacao({ publicacaoId, motivo, confirmacao }) {
  return invocar({ action: 'excluir_duplicata', publicacaoId, motivo, confirmacao });
}

export function restaurarPublicacaoCorrigida({ publicacaoId, motivo }) {
  return invocar({ action: 'restaurar', publicacaoId, motivo });
}

export async function listarHistoricoCorrecaoPublicacao(publicacaoId) {
  const dados = await invocar({ action: 'historico', publicacaoId });
  return dados?.historico || [];
}