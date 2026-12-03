import { base44 } from '@/api/base44Client';

/**
 * Consulta o assistente Soldado Bombeiro.
 * Toda a autorização e a leitura de dados acontecem no servidor.
 */
export async function consultarAssistenteMilitar({ pergunta, historico }) {
  const resposta = await base44.functions.invoke('assistenteMilitar', {
    pergunta,
    historico: Array.isArray(historico) ? historico : [],
  });
  return resposta?.data ?? {};
}