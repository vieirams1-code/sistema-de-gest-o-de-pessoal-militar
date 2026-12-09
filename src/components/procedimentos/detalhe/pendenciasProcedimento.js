import { TIPOS_RP_PROCEDIMENTO, ROTULOS_PUBLICACAO_PROCEDIMENTO } from '@/components/procedimentos/procedimentoPublicacao';
import { formatarData } from '@/components/procedimentos/procedimentoConfig';

export function montarPendencias({ procedimento, prazos = [], publicacoes = [], statusPublicacao, temPublicacao }) {
  if (!procedimento) return [];
  const pendencias = [];

  if (!procedimento.numero_procedimento) {
    pendencias.push({
      id: 'nup',
      nivel: 'info',
      titulo: 'Número do procedimento (NUP) não informado',
      descricao: 'Informe o NUP assim que o processo for autuado para padronizar as notas do BG.',
      rotulo: 'Informar NUP',
      acao: 'editar',
    });
  }

  if (!procedimento.encarregado_nome) {
    pendencias.push({
      id: 'encarregado',
      nivel: 'info',
      titulo: 'Encarregado da apuração não definido',
      descricao: 'Selecione o militar que conduz o procedimento.',
      rotulo: 'Definir encarregado',
      acao: 'editar',
    });
  }

  if (procedimento.numero_portaria && !temPublicacao(TIPOS_RP_PROCEDIMENTO.instauracao)) {
    pendencias.push({
      id: 'instauracao',
      nivel: 'warning',
      titulo: 'Instauração sem publicação no BG',
      descricao: `A portaria ${procedimento.numero_portaria} ainda não gerou nota para o Boletim Geral.`,
      rotulo: 'Gerar nota de instauração',
      acao: 'publicar',
      tipo: TIPOS_RP_PROCEDIMENTO.instauracao,
    });
  }

  prazos
    .filter((prazo) => prazo.tipo === 'Prorrogação' && !temPublicacao(TIPOS_RP_PROCEDIMENTO.prorrogacao, prazo.id))
    .forEach((prazo) => {
      pendencias.push({
        id: `prazo-${prazo.id}`,
        nivel: 'warning',
        titulo: `Prorrogação de ${prazo.dias || 0} dias sem nota no BG`,
        descricao: `Novo prazo até ${formatarData(prazo.data_fim)}. Gere a nota da prorrogação.`,
        rotulo: 'Gerar nota BG agora',
        acao: 'publicar',
        tipo: TIPOS_RP_PROCEDIMENTO.prorrogacao,
        prazo,
      });
    });

  if (procedimento.status === 'Solucionado' && !temPublicacao(TIPOS_RP_PROCEDIMENTO.solucao)) {
    pendencias.push({
      id: 'solucao',
      nivel: 'warning',
      titulo: 'Solução sem publicação no BG',
      descricao: 'O procedimento está solucionado, mas a solução ainda não foi publicada.',
      rotulo: 'Gerar nota de solução',
      acao: 'publicar',
      tipo: TIPOS_RP_PROCEDIMENTO.solucao,
    });
  }

  publicacoes.forEach((publicacao) => {
    const status = statusPublicacao(publicacao);
    if (status === 'Publicado') return;
    pendencias.push({
      id: `publicacao-${publicacao.id}`,
      nivel: status === 'Aguardando Publicação' ? 'info' : 'warning',
      titulo: `${ROTULOS_PUBLICACAO_PROCEDIMENTO[publicacao.tipo] || publicacao.tipo} — ${status}`,
      descricao: 'Finalize o texto, informe a nota ou registre o número do BG publicado.',
      rotulo: 'Abrir / atualizar nota',
      acao: 'abrir-publicacao',
      publicacao,
    });
  });

  return pendencias;
}