import { useCallback, useMemo, useState } from 'react';
import { consultarAssistenteMilitar } from '@/services/assistenteMilitarClient';

const SAUDACAO = 'Às ordens. Sou o Soldado Bombeiro Chamas, assistente de dados do sistema.\n'
  + 'Posso consultar o efetivo, férias, períodos aquisitivos, atestados, publicações, punições, JISOs, armamentos, cursos e demais registros a que o Senhor(a) tem acesso — e montar a planilha quando determinar.\n'
  + 'Também posso receber arquivos e imagens para analisar e executar a tarefa com base neles.';

const ERRO_PADRAO = 'Não consegui concluir a consulta, Senhor(a). Tente novamente ou reformule o pedido.';

const PEDIDO_SO_ANEXO = 'Analise os documentos anexados e apresente o que for relevante.';

export default function useAssistenteMilitar() {
  const [mensagens, setMensagens] = useState([
    { id: 'saudacao', autor: 'mascote', texto: SAUDACAO },
  ]);
  const [enviando, setEnviando] = useState(false);

  const historico = useMemo(
    () => mensagens
      .filter((mensagem) => !mensagem.pensando && !String(mensagem.id).startsWith('saudacao'))
      .slice(-6)
      .map((mensagem) => ({ autor: mensagem.autor, texto: mensagem.texto })),
    [mensagens],
  );

  const enviar = useCallback(async (textoBruto, anexos = []) => {
    const anexosValidos = (Array.isArray(anexos) ? anexos : []).filter((anexo) => anexo?.file_uri);
    const pergunta = String(textoBruto || '').trim() || (anexosValidos.length ? PEDIDO_SO_ANEXO : '');
    if (!pergunta || enviando) return;

    const idUsuario = `u-${Date.now()}`;
    const idPensando = `p-${Date.now()}`;

    setMensagens((atuais) => [
      ...atuais,
      { id: idUsuario, autor: 'usuario', texto: pergunta, anexos: anexosValidos },
      { id: idPensando, autor: 'mascote', pensando: true },
    ]);
    setEnviando(true);

    try {
      const dados = await consultarAssistenteMilitar({ pergunta, historico, arquivos: anexosValidos });
      const texto = dados?.resposta || ERRO_PADRAO;
      const erro = dados?.error || null;
      setMensagens((atuais) => atuais.map((mensagem) => (
        mensagem.id === idPensando
          ? { ...mensagem, pensando: false, texto: erro ? (dados?.resposta || 'Negativo.') : texto, erro, resultado: dados?.resultado || null }
          : mensagem
      )));
    } catch (error) {
      const detalhe = error?.response?.data?.error || ERRO_PADRAO;
      setMensagens((atuais) => atuais.map((mensagem) => (
        mensagem.id === idPensando
          ? { ...mensagem, pensando: false, texto: 'Missão não cumprida.', erro: detalhe }
          : mensagem
      )));
    } finally {
      setEnviando(false);
    }
  }, [enviando, historico]);

  const limpar = useCallback(() => {
    setMensagens([{ id: `saudacao-${Date.now()}`, autor: 'mascote', texto: SAUDACAO }]);
  }, []);

  return { mensagens, enviando, enviar, limpar };
}