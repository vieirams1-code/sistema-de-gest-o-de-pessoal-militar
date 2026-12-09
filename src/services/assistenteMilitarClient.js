import { base44 } from '@/api/base44Client';

/**
 * Consulta o assistente Soldado Bombeiro.
 * Toda a autorização e a leitura de dados acontecem no servidor.
 * Os anexos vão como referência privada (file_uri); o servidor é quem os lê.
 */
export async function consultarAssistenteMilitar({ pergunta, historico, arquivos }) {
  const resposta = await base44.functions.invoke('assistenteMilitar', {
    pergunta,
    historico: Array.isArray(historico) ? historico : [],
    arquivos: Array.isArray(arquivos) ? arquivos : [],
  });
  return resposta?.data ?? {};
}