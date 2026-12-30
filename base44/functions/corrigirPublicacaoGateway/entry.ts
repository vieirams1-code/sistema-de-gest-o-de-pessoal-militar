import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { normalizarNota, validarUnicidadeNotaPublicacao } from '../../shared/publicacoesUnicidade.ts';

// =====================================================================
// corrigirPublicacaoGateway
// ---------------------------------------------------------------------
// Correção de publicações JÁ CADASTRADAS, no mesmo registro, sem excluir
// e recriar. Acesso exclusivo: exige a flag `pode_corrigir_publicacoes`
// no registro User do usuário autenticado (nem administradores comuns
// possuem esse poder).
//
// Ações:
//   corrigir          -> aplica alterações, marca texto corrigido manualmente
//                        e grava o histórico com valor anterior/novo.
//   excluir_duplicata -> exclusão LÓGICA (recuperável) de duplicata.
//   restaurar         -> desfaz a exclusão lógica.
//   historico         -> leitura da trilha (somente leitura).
// =====================================================================

const CAMPOS_CORRIGIVEIS = [
  'tipo', 'data_publicacao', 'status', 'nota_para_bg', 'numero_bg', 'data_bg',
  'texto_publicacao', 'observacoes', 'doems_edicao_numero', 'subtipo_geral',
  'assunto', 'documento', 'data_documento', 'data_fato', 'funcao',
  'data_designacao', 'data_fim_designacao',
  'militar_id', 'militar_nome', 'militar_posto', 'militar_matricula',
  'militar_matricula_atual', 'militar_matricula_vinculo',
  'curso_nome', 'curso_instituicao', 'curso_carga_horaria', 'curso_data_inicio', 'curso_data_fim',
  'trabalho_profissional_titulo', 'folha_oficiais_classificacao', 'folha_oficiais_posto_punicao',
];

const STATUS_VALIDOS = ['Aguardando Nota', 'Aguardando Publicação', 'Publicado'];

const ROTULOS = {
  tipo: 'Tipo da publicação',
  data_publicacao: 'Data da publicação',
  status: 'Status',
  nota_para_bg: 'Nota para BG',
  numero_bg: 'Número do BG/BR',
  data_bg: 'Data do BG',
  texto_publicacao: 'Texto de Publicação',
  observacoes: 'Observações',
  doems_edicao_numero: 'Edição DOEMS',
  subtipo_geral: 'Subtipo',
  assunto: 'Assunto',
  documento: 'Documento',
  data_documento: 'Data do documento',
  data_fato: 'Data do fato',
  funcao: 'Função',
  data_designacao: 'Data da designação',
  data_fim_designacao: 'Fim da designação',
  militar_id: 'Militar vinculado',
  militar_nome: 'Nome do militar',
  militar_posto: 'Posto/graduação do militar',
  militar_matricula: 'Matrícula do militar',
  militar_matricula_atual: 'Matrícula atual',
  militar_matricula_vinculo: 'Matrícula de vínculo',
  curso_nome: 'Nome do curso',
  curso_instituicao: 'Instituição promotora',
  curso_carga_horaria: 'Carga horária',
  curso_data_inicio: 'Início do curso',
  curso_data_fim: 'Término do curso',
  trabalho_profissional_titulo: 'Título do trabalho profissional',
  folha_oficiais_classificacao: 'Enquadramento na folha',
  folha_oficiais_posto_punicao: 'Posto da punição',
};

// Notas geradas pelo template não podem permanecer no texto corrigido.
const PADROES_NOTA_TEMPLATE = [
  /texto\s+derivado\s+do\s+template[^\n]*/gi,
  /gerado\s+via\s+template[^\n]*/gi,
  /gerado\s+pelo\s+template[^\n]*/gi,
  /texto\s+gerado\s+por\s+template[^\n]*/gi,
  /gerado\s+em\s+template[^\n]*/gi,
];

function limparNotasTemplate(valor) {
  let texto = String(valor ?? '');
  PADROES_NOTA_TEMPLATE.forEach((padrao) => {
    texto = texto.replace(padrao, '');
  });
  return texto.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function normalizarComparavel(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'object') return JSON.stringify(valor);
  return String(valor).trim();
}

function normalizarTexto(valor) {
  return String(valor ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

async function possuiPermissaoCorrecao(base44, email) {
  const usuarios = await base44.asServiceRole.entities.User
    .filter({ email }, undefined, 1, 0, ['id', 'email', 'pode_corrigir_publicacoes'])
    .catch(() => []);
  return usuarios?.[0]?.pode_corrigir_publicacoes === true;
}

async function buscarPublicacao(base44, publicacaoId) {
  return base44.asServiceRole.entities.PublicacaoExOfficio
    .get(publicacaoId)
    .catch((e) => (e?.status === 404 ? null : Promise.reject(e)));
}

async function registrarHistorico(base44, registro) {
  return base44.asServiceRole.entities.PublicacaoCorrecaoHistorico.create(registro);
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Não autenticado.' }, { status: 401 });

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action || 'corrigir').trim().toLowerCase();
    const publicacaoId = String(payload?.publicacaoId || '').trim();

    if (!publicacaoId) {
      return Response.json({ error: 'publicacaoId é obrigatório.' }, { status: 400 });
    }

    if (action === 'historico') {
      const registros = await base44.asServiceRole.entities.PublicacaoCorrecaoHistorico
        .filter({ publicacao_id: publicacaoId }, '-registrado_em', 200, 0)
        .catch(() => []);
      return Response.json({ ok: true, historico: registros || [] });
    }

    const autorizado = await possuiPermissaoCorrecao(base44, user.email);
    if (!autorizado) {
      return Response.json(
        {
          error: 'Acesso negado: a correção de publicações é exclusiva do usuário autorizado.',
          requiredPermission: 'pode_corrigir_publicacoes',
        },
        { status: 403 },
      );
    }

    const publicacao = await buscarPublicacao(base44, publicacaoId);
    if (!publicacao) return Response.json({ error: 'Publicação não encontrada.' }, { status: 404 });

    const motivo = String(payload?.motivo || '').trim();

    if (action === 'corrigir') {
      if (motivo.length < 5) {
        return Response.json({ error: 'Informe o motivo da correção (mínimo 5 caracteres).' }, { status: 400 });
      }
      if (publicacao.excluida_logicamente === true) {
        return Response.json({ error: 'A publicação está excluída logicamente. Restaure antes de corrigir.' }, { status: 409 });
      }

      const alteracoesRecebidas = payload?.alteracoes && typeof payload.alteracoes === 'object' ? payload.alteracoes : {};
      const alteracoes = {};
      for (const campo of CAMPOS_CORRIGIVEIS) {
        if (!Object.prototype.hasOwnProperty.call(alteracoesRecebidas, campo)) continue;
        let valor = alteracoesRecebidas[campo];
        if (campo === 'texto_publicacao' || campo === 'observacoes') valor = limparNotasTemplate(valor);
        if (valor === null || valor === undefined) valor = '';
        alteracoes[campo] = valor;
      }

      if (Object.prototype.hasOwnProperty.call(alteracoes, 'status') && !STATUS_VALIDOS.includes(String(alteracoes.status))) {
        return Response.json({ error: 'Status inválido para publicação.' }, { status: 400 });
      }

      // Trava de unicidade: alterar a nota para um número já usado é bloqueado.
      if (Object.prototype.hasOwnProperty.call(alteracoes, 'nota_para_bg')
        && normalizarNota(alteracoes.nota_para_bg) !== normalizarNota(publicacao.nota_para_bg)) {
        const unicidade = await validarUnicidadeNotaPublicacao({
          base44,
          entityName: 'PublicacaoExOfficio',
          nota: alteracoes.nota_para_bg,
          registroAtual: publicacao,
          usuario: user,
          operacao: 'update',
          origem: 'correcao_publicacao',
        });
        if (!unicidade.ok) {
          return Response.json(
            { error: unicidade.mensagem, code: unicidade.code, existente: unicidade.existente },
            { status: 409 },
          );
        }
      }

      const militarIdNovo = Object.prototype.hasOwnProperty.call(alteracoes, 'militar_id')
        ? String(alteracoes.militar_id || '').trim()
        : null;

      if (militarIdNovo !== null && militarIdNovo !== String(publicacao.militar_id || '')) {
        if (militarIdNovo) {
          const militar = await base44.asServiceRole.entities.Militar
            .get(militarIdNovo)
            .catch((e) => (e?.status === 404 ? null : Promise.reject(e)));
          if (!militar) return Response.json({ error: 'Militar informado não encontrado.' }, { status: 404 });
          alteracoes.militar_nome = militar.nome_completo || '';
          alteracoes.militar_posto = militar.posto_graduacao || '';
          alteracoes.militar_matricula = militar.matricula || '';
        } else {
          alteracoes.militar_nome = '';
          alteracoes.militar_posto = '';
          alteracoes.militar_matricula = '';
        }
      }

      const camposAlterados = {};
      const diff = [];
      for (const [campo, valorNovo] of Object.entries(alteracoes)) {
        const valorAnterior = publicacao[campo];
        if (normalizarComparavel(valorAnterior) === normalizarComparavel(valorNovo)) continue;
        camposAlterados[campo] = valorNovo;
        diff.push({
          campo,
          rotulo: ROTULOS[campo] || campo,
          valor_anterior: normalizarComparavel(valorAnterior),
          valor_novo: normalizarComparavel(valorNovo),
        });
      }

      if (diff.length === 0) {
        return Response.json({ error: 'Nenhuma alteração foi detectada nesta correção.' }, { status: 409 });
      }

      const agora = new Date().toISOString();
      const atualizacao = { ...camposAlterados };
      if (Object.prototype.hasOwnProperty.call(camposAlterados, 'texto_publicacao')) {
        atualizacao.texto_corrigido_manualmente = true;
      }
      atualizacao.correcao_manual = {
        em: agora,
        por: user.email,
        motivo,
        campos: diff.map((item) => item.campo),
      };

      const resultado = await base44.asServiceRole.entities.PublicacaoExOfficio.update(publicacaoId, atualizacao);

      await registrarHistorico(base44, {
        publicacao_id: publicacaoId,
        publicacao_tipo: String(resultado?.tipo || publicacao.tipo || ''),
        publicacao_nota: String(resultado?.nota_para_bg || publicacao.nota_para_bg || ''),
        publicacao_numero_bg: String(resultado?.numero_bg || publicacao.numero_bg || ''),
        militar_id: String(resultado?.militar_id || publicacao.militar_id || ''),
        militar_nome: String(resultado?.militar_nome || publicacao.militar_nome || ''),
        acao: 'correcao',
        motivo,
        usuario_email: user.email,
        usuario_nome: user.full_name || '',
        registrado_em: agora,
        campos_alterados: diff,
        snapshot_anterior: { texto_publicacao: publicacao.texto_publicacao || '', nota_para_bg: publicacao.nota_para_bg || '', numero_bg: publicacao.numero_bg || '', data_bg: publicacao.data_bg || '', tipo: publicacao.tipo || '', status: publicacao.status || '' },
        snapshot_novo: { texto_publicacao: resultado?.texto_publicacao || '', nota_para_bg: resultado?.nota_para_bg || '', numero_bg: resultado?.numero_bg || '', data_bg: resultado?.data_bg || '', tipo: resultado?.tipo || '', status: resultado?.status || '' },
      });

      return Response.json({ ok: true, data: resultado, alteracoes: diff });
    }

    if (action === 'excluir_duplicata') {
      if (motivo.length < 5) {
        return Response.json({ error: 'Informe o motivo da exclusão (mínimo 5 caracteres).' }, { status: 400 });
      }
      if (publicacao.excluida_logicamente === true) {
        return Response.json({ error: 'Esta publicação já está excluída logicamente.' }, { status: 409 });
      }

      const nota = normalizarTexto(publicacao.nota_para_bg);
      const numeroBg = normalizarTexto(publicacao.numero_bg);
      const confirmacao = normalizarTexto(payload?.confirmacao);

      if (!nota && !numeroBg) {
        return Response.json({ error: 'A publicação não possui nota nem número de BG para confirmação.' }, { status: 400 });
      }
      const confere = (nota && (nota === confirmacao || nota.includes(confirmacao)))
        || (numeroBg && numeroBg === confirmacao);
      if (!confirmacao || !confere) {
        return Response.json({ error: 'A confirmação não corresponde ao número da nota desta publicação.' }, { status: 400 });
      }

      const agora = new Date().toISOString();
      const resultado = await base44.asServiceRole.entities.PublicacaoExOfficio.update(publicacaoId, {
        excluida_logicamente: true,
        excluida_em: agora,
        excluida_por_email: user.email,
        motivo_exclusao: motivo,
      });

      await registrarHistorico(base44, {
        publicacao_id: publicacaoId,
        publicacao_tipo: String(publicacao.tipo || ''),
        publicacao_nota: String(publicacao.nota_para_bg || ''),
        publicacao_numero_bg: String(publicacao.numero_bg || ''),
        militar_id: String(publicacao.militar_id || ''),
        militar_nome: String(publicacao.militar_nome || ''),
        acao: 'exclusao_duplicata',
        motivo,
        usuario_email: user.email,
        usuario_nome: user.full_name || '',
        registrado_em: agora,
        campos_alterados: [{ campo: 'excluida_logicamente', rotulo: 'Excluída logicamente', valor_anterior: 'false', valor_novo: 'true' }],
        snapshot_anterior: { texto_publicacao: publicacao.texto_publicacao || '', nota_para_bg: publicacao.nota_para_bg || '', numero_bg: publicacao.numero_bg || '' },
        snapshot_novo: { texto_publicacao: resultado?.texto_publicacao || '', nota_para_bg: resultado?.nota_para_bg || '', numero_bg: resultado?.numero_bg || '' },
      });

      return Response.json({ ok: true, data: resultado });
    }

    if (action === 'restaurar') {
      if (motivo.length < 5) {
        return Response.json({ error: 'Informe o motivo da restauração (mínimo 5 caracteres).' }, { status: 400 });
      }
      // Restaurar devolve a nota ao uso: se outra publicação ativa já detém o
      // mesmo número, a restauração recriaria a duplicidade e é bloqueada.
      if (normalizarNota(publicacao?.nota_para_bg)) {
        const unicidade = await validarUnicidadeNotaPublicacao({
          base44,
          entityName: 'PublicacaoExOfficio',
          nota: publicacao.nota_para_bg,
          registroAtual: publicacao,
          usuario: user,
          operacao: 'restaurar',
          origem: 'corrigirPublicacaoGateway',
        });
        if (!unicidade.ok) {
          return Response.json({ error: unicidade.mensagem, code: unicidade.code, existente: unicidade.existente }, { status: 409 });
        }
      }
      const agora = new Date().toISOString();
      const resultado = await base44.asServiceRole.entities.PublicacaoExOfficio.update(publicacaoId, {
        excluida_logicamente: false,
        excluida_em: '',
        excluida_por_email: '',
        motivo_exclusao: '',
      });

      await registrarHistorico(base44, {
        publicacao_id: publicacaoId,
        publicacao_tipo: String(publicacao.tipo || ''),
        publicacao_nota: String(publicacao.nota_para_bg || ''),
        publicacao_numero_bg: String(publicacao.numero_bg || ''),
        militar_id: String(publicacao.militar_id || ''),
        militar_nome: String(publicacao.militar_nome || ''),
        acao: 'restauracao',
        motivo,
        usuario_email: user.email,
        usuario_nome: user.full_name || '',
        registrado_em: agora,
        campos_alterados: [{ campo: 'excluida_logicamente', rotulo: 'Excluída logicamente', valor_anterior: 'true', valor_novo: 'false' }],
        snapshot_anterior: null,
        snapshot_novo: null,
      });

      return Response.json({ ok: true, data: resultado });
    }

    return Response.json({ error: `Ação "${action}" inválida.` }, { status: 400 });
  } catch (error) {
    if (error?.status === 429) {
      const { headers } = error.originalError?.response ?? error.response ?? error;
      return Response.json(
        { error: error.message },
        { status: 429, headers: { 'Retry-After': headers?.get?.('retry-after') ?? '60' } },
      );
    }
    console.error('[corrigirPublicacaoGateway] erro', { message: error?.message, status: error?.status });
    return Response.json({ error: error?.message || 'Erro interno na correção de publicação.' }, { status: error?.status || 500 });
  }
}