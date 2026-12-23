export const permissionStructure = [
  {
    category: 'Gestão de Pessoal',
    modules: [
      {
        key: 'acesso_militares',
        label: 'Militares',
        actions: [
          { key: 'perm_visualizar_militares', label: 'Visualizar Militares' },
          { key: 'perm_ver_dados_sensiveis_militar', label: 'Ver dados sensíveis do militar', sensitive: true },
          { key: 'perm_adicionar_militares', label: 'Adicionar Militares' },
          { key: 'perm_editar_militares', label: 'Editar Militares' },
          { key: 'perm_gerenciar_tags_militar', label: 'Gerenciar Tags de Militares', sensitive: true },
          { key: 'perm_excluir_militares', label: 'Excluir Militares', sensitive: true },
          { key: 'perm_visualizar_contratos_designacao', label: 'Visualizar Contratos de Designação' },
          { key: 'perm_criar_contrato_designacao', label: 'Criar Contrato de Designação', sensitive: true },
          { key: 'perm_encerrar_contrato_designacao', label: 'Encerrar Contrato de Designação', sensitive: true },
          { key: 'perm_cancelar_contrato_designacao', label: 'Cancelar Contrato de Designação', sensitive: true },
          { key: 'perm_excluir_contrato_designacao', label: 'Excluir Contrato de Designação', sensitive: true },
          { key: 'perm_editar_metadados_contrato_designacao', label: 'Editar Contrato de Designação', sensitive: true },
          { key: 'perm_aplicar_transicao_legado_ativa', label: 'Permissão histórica de transição de designação', sensitive: true },
          { key: 'perm_aplicar_transicao_designacao_manual', label: 'Aplicar Transição Manual por Período de Designação', sensitive: true }
        ]
      },
      {
        key: 'acesso_gratificacoes_funcao',
        label: 'Gratificação de Função',
        actions: [
          { key: 'perm_visualizar_gratificacoes_funcao', label: 'Visualizar Gratificação de Função' },
          { key: 'perm_gerir_gratificacoes_funcao', label: 'Gerir Gratificações de Função', sensitive: true },
          { key: 'perm_gerir_cotas_gratificacao_funcao', label: 'Gerir Cotas de Gratificação de Função', sensitive: true }
        ]
      },
      {
        key: 'acesso_grupos_efetivo',
        label: 'Grupos do Efetivo',
        actions: [
          { key: 'perm_visualizar_grupos_efetivo', label: 'Visualizar Grupos do Efetivo' },
          { key: 'perm_criar_grupos_efetivo', label: 'Criar Grupos do Efetivo', sensitive: true },
          { key: 'perm_editar_grupos_efetivo', label: 'Editar/ativar Grupos do Efetivo', sensitive: true },
          { key: 'perm_gerir_membros_grupos_efetivo', label: 'Gerenciar membros dos Grupos do Efetivo', sensitive: true }
        ]
      },
      {
        key: 'acesso_sargenteacao',
        label: 'Sargenteação',
        actions: [
          { key: 'perm_visualizar_sargenteacao', label: 'Visualizar Sargenteação' },
          { key: 'perm_gerir_sargenteacao', label: 'Gerir cadastros da Sargenteação', sensitive: true }
        ]
      },
      {
        key: 'acesso_extracao_efetivo',
        label: 'Extração do Efetivo',
        actions: [
          { key: 'perm_visualizar_extracao_efetivo', label: 'Visualizar Extração do Efetivo' },
          { key: 'perm_exportar_extracao_efetivo', label: 'Exportar registros carregados da Extração do Efetivo', sensitive: true }
        ]
      },
      {
        key: 'acesso_migracao_militares',
        label: 'Migração de Militares',
        actions: [
          { key: 'perm_visualizar_importacao_militares', label: 'Visualizar Importação de Militares' },
          { key: 'perm_importar_militares', label: 'Importar Militares', sensitive: true },
          { key: 'perm_conferir_base_militares', label: 'Conferir Base de Militares', sensitive: true },
          { key: 'perm_ver_historico_importacoes', label: 'Ver Histórico de Importações', sensitive: true }
        ]
      },
      {
        key: 'acesso_migracao_alteracoes_legado',
        label: 'Migração de Alterações Legado',
        actions: [
          { key: 'perm_visualizar_migracao_legado', label: 'Visualizar Migração Legado' },
          { key: 'perm_adicionar_migracao_legado', label: 'Adicionar Migração Legado', sensitive: true },
          { key: 'perm_editar_migracao_legado', label: 'Editar Migração Legado', sensitive: true },
          { key: 'perm_excluir_migracao_legado', label: 'Excluir Migração Legado', sensitive: true },
          { key: 'perm_classificar_legado', label: 'Classificar Pendências do Legado', sensitive: true },
          { key: 'perm_gerir_classificacoes_historicas', label: 'Gerir Classificações Históricas', sensitive: true },
          { key: 'perm_revisar_duplicidades', label: 'Revisar Duplicidades de Militar', sensitive: true },
          { key: 'perm_migrar_alteracoes_legado', label: 'Migrar Alterações Legado', sensitive: true }
        ]
      },
      {
        key: 'acesso_antiguidade',
        label: 'Antiguidade',
        actions: [
          { key: 'perm_visualizar_rastreamento_promocoes', label: 'Visualizar Rastreamento de Promoções' },
          { key: 'perm_reverter_promocao_excepcional', label: 'Reverter Promoção Excepcional (originada de Curso)', sensitive: true }
        ]
      },
      {
        key: 'acesso_folha_alteracoes',
        label: 'Folha de Alterações',
        actions: [
          { key: 'perm_visualizar_folha_alteracoes', label: 'Visualizar Folha de Alterações' },
          { key: 'perm_adicionar_folha_alteracoes', label: 'Adicionar Folha de Alterações' },
          { key: 'perm_editar_folha_alteracoes', label: 'Editar Folha de Alterações' },
          { key: 'perm_excluir_folha_alteracoes', label: 'Excluir Folha de Alterações', sensitive: true }
        ]
      },
      {
        key: 'acesso_acervo_historico',
        label: 'Acervo Funcional Histórico',
        actions: [
          { key: 'perm_visualizar_acervo_historico', label: 'Visualizar Acervo Histórico' },
          { key: 'perm_baixar_acervo_historico', label: 'Baixar Documentos do Acervo', sensitive: true },
          { key: 'perm_gerir_acervo_historico', label: 'Gerir Acervo Histórico', sensitive: true }
        ]
      },
      {
        key: 'acesso_registros_militar',
        label: 'Registros do Militar',
        actions: [
          { key: 'perm_visualizar_registros_militar', label: 'Visualizar Registros do Militar' },
          { key: 'perm_editar_registros_militar', label: 'Editar Registros do Militar', sensitive: true },
          { key: 'perm_excluir_registros_militar', label: 'Excluir Registros do Militar', sensitive: true }
        ]
      },
      {
        key: 'acesso_controle_comportamento',
        label: 'Controle de Comportamento',
        actions: [
          { key: 'perm_visualizar_controle_comportamento', label: 'Visualizar Controle de Comportamento' },
          { key: 'perm_gerar_pendencias_comportamento', label: 'Gerar Pendências de Comportamento', sensitive: true },
          { key: 'perm_aprovar_mudanca_comportamento', label: 'Aprovar Mudança de Comportamento', sensitive: true }
        ]
      },
      {
        key: 'acesso_punicoes',
        label: 'Lançamento de Punições',
        actions: [
          { key: 'perm_visualizar_punicoes', label: 'Visualizar Lançamento de Punições' },
          { key: 'perm_adicionar_punicoes', label: 'Adicionar Punições', sensitive: true },
          { key: 'perm_editar_punicoes', label: 'Editar Punições', sensitive: true },
          { key: 'perm_excluir_punicoes', label: 'Excluir Punições', sensitive: true }
        ]
      },
      {
        key: 'acesso_ferias',
        label: 'Férias',
        actions: [
          { key: 'perm_visualizar_ferias', label: 'Visualizar Férias' },
          { key: 'perm_visualizar_plano_ferias', label: 'Visualizar Plano Anual de Férias' },
          { key: 'perm_visualizar_periodos_aquisitivos', label: 'Visualizar Períodos Aquisitivos' },
          { key: 'perm_gerar_periodos_aquisitivos', label: 'Gerar Períodos Aquisitivos', sensitive: true },
          { key: 'perm_editar_periodo_aquisitivo', label: 'Editar Período Aquisitivo', sensitive: true },
          { key: 'perm_alterar_status_periodo_aquisitivo', label: 'Alterar Status de Período Aquisitivo', sensitive: true },
          { key: 'perm_excluir_periodo_aquisitivo', label: 'Excluir Período Aquisitivo', sensitive: true },
          { key: 'perm_visualizar_creditos_ferias', label: 'Visualizar Créditos de Férias' },
          { key: 'perm_criar_credito_extra_ferias', label: 'Criar Crédito Extraordinário de Férias', sensitive: true },
          { key: 'perm_editar_credito_extra_ferias', label: 'Editar Crédito Extraordinário de Férias', sensitive: true },
          { key: 'perm_vincular_credito_extra_ferias', label: 'Vincular Crédito Extraordinário a Gozo de Férias', sensitive: true },
          { key: 'perm_remover_vinculo_credito_extra_ferias', label: 'Remover Vínculo de Crédito Extraordinário de Férias', sensitive: true },
          { key: 'perm_cancelar_credito_extra_ferias', label: 'Cancelar Crédito Extraordinário de Férias', sensitive: true },
          { key: 'perm_excluir_credito_extra_ferias', label: 'Excluir Crédito Extraordinário de Férias', sensitive: true },
          { key: 'perm_visualizar_ajustes_saldo_ferias', label: 'Visualizar Ajustes de Saldo de Férias' },
          { key: 'perm_criar_ajuste_saldo_ferias', label: 'Criar Ajuste de Saldo de Férias', sensitive: true },
          { key: 'perm_cancelar_ajuste_saldo_ferias', label: 'Cancelar Ajuste de Saldo de Férias', sensitive: true },
          { key: 'perm_adicionar_ferias', label: 'Adicionar Férias' },
          { key: 'perm_criar_ferias', label: 'Criar Férias' },
          { key: 'perm_editar_ferias', label: 'Editar Férias' },
          { key: 'perm_alterar_data_inicio_ferias', label: 'Alterar Data de Início de Férias' },
          { key: 'perm_gerenciar_tags_ferias', label: 'Gerenciar Tags de Férias', sensitive: true },
          { key: 'perm_lancar_inicio_ferias', label: 'Lançar Início de Férias' },
          { key: 'perm_interromper_ferias', label: 'Interromper Férias' },
          { key: 'perm_continuar_ferias', label: 'Continuar Férias' },
          { key: 'perm_lancar_retorno_ferias', label: 'Lançar Retorno de Férias' },
          { key: 'perm_gerir_cadeia_ferias', label: 'Gerir Cadeia de Férias', sensitive: true },
          { key: 'perm_excluir_ferias', label: 'Excluir Férias', sensitive: true },
          { key: 'perm_recalcular_ferias', label: 'Recalcular Férias', sensitive: true }
        ]
      },
      {
        key: 'acesso_livro',
        label: 'Livro',
        actions: [
          { key: 'perm_visualizar_livro', label: 'Visualizar Livro' },
          { key: 'perm_adicionar_livro', label: 'Adicionar Livro' },
          { key: 'perm_editar_livro', label: 'Editar Livro' },
          { key: 'perm_excluir_livro', label: 'Excluir Livro', sensitive: true }
        ]
      },
      {
        key: 'acesso_rp',
        label: 'RP',
        actions: [
          { key: 'perm_visualizar_rp', label: 'Visualizar RP' }
        ]
      },
      {
        key: 'acesso_atestados',
        label: 'Atestados',
        actions: [
          { key: 'perm_visualizar_atestados', label: 'Visualizar Atestados' },
          { key: 'perm_adicionar_atestados', label: 'Adicionar Atestado' },
          { key: 'perm_editar_atestados', label: 'Editar Atestado' },
          { key: 'perm_excluir_atestado', label: 'Excluir Atestado', sensitive: true },
          { key: 'perm_ver_dados_sensiveis_atestado', label: 'Ver dados sensíveis de atestado', sensitive: true },
          { key: 'perm_gerar_relatorio_dp_dintel_atestados', label: 'Gerar relatório DP/DINTEL de atestados', sensitive: true },
          { key: 'perm_gerir_encaminhamento_dp_dintel_atestado', label: 'Gerir encaminhamento DP/DINTEL de atestado', sensitive: true },
          { key: 'perm_baixar_anexos_atestados', label: 'Baixar anexos de atestados', sensitive: true },
          { key: 'perm_baixar_zip_atestados', label: 'Baixar ZIP de anexos de atestados', sensitive: true }
        ]
      },
      {
        key: 'acesso_controle_atestados_temporarios',
        label: 'Controle de Atestados dos Temporários',
        actions: [
          { key: 'perm_visualizar_controle_atestados_temporarios', label: 'Visualizar Controle de Atestados dos Temporários' }
        ]
      },
      {
        key: 'acesso_central_pendencias',
        label: 'Central de Pendências',
        actions: [
          { key: 'perm_visualizar_central_pendencias', label: 'Visualizar Central de Pendências' }
        ]
      },
      {
        key: 'acesso_cursos_formacao',
        label: 'Cursos de Formação',
        actions: [
          { key: 'perm_visualizar_cursos_formacao', label: 'Visualizar Cursos de Formação' },
          { key: 'perm_gerir_cursos_formacao', label: 'Gerir Cursos de Formação', sensitive: true }
        ]
      },
      {
        key: 'acesso_conferencias_militares',
        label: 'Conferência Cadastral de Militar',
        actions: [
          { key: 'perm_visualizar_conferencias_militares', label: 'Visualizar Conferências Militares' },
          { key: 'perm_gerir_conferencias_militares', label: 'Gerir Conferências Militares', sensitive: true }
        ]
      },
      {
        key: 'acesso_central_conferencias',
        label: 'Central de Conferências',
        actions: [
          { key: 'perm_visualizar_central_conferencias', label: 'Visualizar Central de Conferências' },
          { key: 'perm_gerir_central_conferencias', label: 'Criar e revisar conferências', sensitive: true }
        ]
      },
      {
        key: 'acesso_controle_processos',
        label: 'Procedimentos Administrativos',
        actions: [
          { key: 'perm_visualizar_controle_processos', label: 'Visualizar Controle de Processos' },
          { key: 'perm_criar_processo_controle', label: 'Criar Processo de Controle' },
          { key: 'perm_editar_processo_controle', label: 'Editar Processo de Controle' },
          { key: 'perm_tramitar_processo_controle', label: 'Tramitar Processo de Controle' },
          { key: 'perm_arquivar_processo_controle', label: 'Arquivar Processo de Controle' },
          { key: 'perm_gerenciar_caixas_processuais', label: 'Gerenciar Caixas Processuais', sensitive: true },
          { key: 'perm_visualizar_todas_caixas_processuais', label: 'Visualizar Todas as Caixas Processuais', sensitive: true },
          { key: 'perm_excluir_processo_controle', label: 'Excluir Processo de Controle', sensitive: true }
        ]
      }
    ]
  },
  {
    category: 'Publicações e Conteúdo',
    modules: [
      {
        key: 'acesso_publicacoes',
        label: 'Publicações',
        actions: [
          { key: 'perm_visualizar_publicacoes', label: 'Visualizar Publicações' },
          { key: 'perm_editar_publicacoes', label: 'Editar Publicações', sensitive: true },
          { key: 'perm_adicionar_publicacoes', label: 'Adicionar Publicações', sensitive: true },
          { key: 'perm_excluir_publicacoes', label: 'Excluir Publicações', sensitive: true },
          { key: 'perm_publicar_bg', label: 'Publicar em BG', sensitive: true },
          { key: 'perm_tornar_sem_efeito_publicacao', label: 'Tornar s/ Efeito Pub.', sensitive: true },
          { key: 'perm_apostilar_publicacao', label: 'Apostilar Pub.', sensitive: true },
          { key: 'perm_publicar_ata_jiso', label: 'Publicar Ata JISO', sensitive: true },
          { key: 'perm_publicar_homologacao', label: 'Publicar Homologação', sensitive: true },
          { key: 'perm_gerir_jiso', label: 'Gerir JISO', sensitive: true },
          { key: 'perm_registrar_decisao_jiso', label: 'Registrar Decisão JISO', sensitive: true }
        ]
      },
      {
        key: 'acesso_controle_publicacoes',
        label: 'Controle de Publicações',
        actions: [
          { key: 'perm_visualizar_controle_publicacoes', label: 'Visualizar Controle de Publicações' }
        ]
      },
      {
        key: 'acesso_conciliacao_boletim',
        label: 'Conciliação com Boletim',
        actions: [
          { key: 'perm_visualizar_conciliacao_boletim', label: 'Visualizar Conciliação com Boletim' }
        ]
      }
    ]
  },
  {
    category: 'Operações e Recursos',
    modules: [
      {
        key: 'acesso_armamentos',
        label: 'Armamentos',
        actions: [
          { key: 'perm_visualizar_armamentos', label: 'Visualizar Armamentos' },
          { key: 'perm_adicionar_armamentos', label: 'Adicionar Armamentos' },
          { key: 'perm_editar_armamentos', label: 'Editar Armamentos' },
          { key: 'perm_excluir_armamentos', label: 'Excluir Armamentos', sensitive: true }
        ]
      },
      {
        key: 'acesso_medalhas',
        label: 'Medalhas',
        actions: [
          { key: 'perm_visualizar_medalhas', label: 'Visualizar Medalhas' },
          { key: 'perm_adicionar_medalhas', label: 'Adicionar Medalhas', sensitive: true },
          { key: 'perm_editar_medalhas', label: 'Editar Medalhas', sensitive: true },
          { key: 'perm_excluir_medalhas', label: 'Excluir Medalhas', sensitive: true },
          { key: 'perm_indicar_medalhas', label: 'Indicar Medalhas em Fluxos de Apuração', sensitive: true },
          { key: 'perm_conceder_medalhas', label: 'Conceder Medalhas', sensitive: true },
          { key: 'perm_resetar_indicacoes_medalhas', label: 'Resetar Indicações de Medalhas', sensitive: true },
          { key: 'perm_gerir_impedimentos_medalha', label: 'Gerir Impedimentos de Medalha', sensitive: true },
          { key: 'perm_gerir_dom_pedro_ii', label: 'Gerir Fluxo Dom Pedro II', sensitive: true },
          { key: 'perm_exportar_medalhas', label: 'Exportar Medalhas', sensitive: true }
        ]
      },
      {
        key: 'acesso_quadro_operacional',
        label: 'Quadro Operacional',
        actions: [
          { key: 'perm_visualizar_quadro_operacional', label: 'Visualizar Quadro Operacional' },
          { key: 'perm_adicionar_quadro_operacional', label: 'Adicionar Quadro Operacional', sensitive: true },
          { key: 'perm_editar_quadro_operacional', label: 'Editar Quadro Operacional', sensitive: true },
          { key: 'perm_excluir_quadro_operacional', label: 'Excluir Quadro Operacional', sensitive: true },
          { key: 'perm_gerir_quadro', label: 'Gerir Quadro Op.', sensitive: true },
          { key: 'perm_mover_card', label: 'Mover Card', sensitive: true },
          { key: 'perm_gerir_colunas', label: 'Gerir Colunas Quadro', sensitive: true },
          { key: 'perm_arquivar_card', label: 'Arquivar Card', sensitive: true },
          { key: 'perm_gerir_acoes_operacionais', label: 'Gerir Ações Op.', sensitive: true },
          { key: 'perm_excluir_acao_operacional', label: 'Excluir Ação Op.', sensitive: true }
        ]
      }
    ]
  },
  {
    category: 'Campanhas e Autoatendimento',
    modules: [
      {
        key: 'acesso_campanhas_ferias',
        label: 'Campanhas de Férias',
        actions: [
          { key: 'perm_visualizar_campanhas_ferias', label: 'Visualizar campanhas de férias' },
          { key: 'perm_visualizar_respostas_ferias', label: 'Visualizar férias e respostas das campanhas' },
          { key: 'perm_criar_campanhas_ferias', label: 'Criar campanhas de férias', sensitive: true },
          { key: 'perm_admin_campanhas_ferias', label: 'Ativar modo Admin de férias', sensitive: true },
          { key: 'perm_editar_campanhas_ferias', label: 'Editar campanhas de férias', sensitive: true },
          { key: 'perm_excluir_campanhas_ferias', label: 'Excluir campanhas de férias', sensitive: true },
          { key: 'perm_visualizar_planos_ferias', label: 'Visualizar Planos Institucionais de Férias' },
          { key: 'perm_criar_planos_ferias', label: 'Criar planos de férias', sensitive: true },
          { key: 'perm_editar_planos_ferias', label: 'Editar planos de férias', sensitive: true },
          { key: 'perm_excluir_planos_ferias', label: 'Excluir planos de férias', sensitive: true },
          { key: 'perm_aprovar_ferias', label: 'Aprovar respostas e definir escala de férias', sensitive: true },
          { key: 'perm_gerar_ferias_campanhas', label: 'Gerar férias a partir das campanhas', sensitive: true }
        ]
      },
      {
        key: 'acesso_campanhas_gerais',
        label: 'Campanhas gerais',
        actions: [
          { key: 'perm_visualizar_campanhas_gerais', label: 'Visualizar campanhas' },
          { key: 'perm_visualizar_respostas_campanhas', label: 'Visualizar respostas das campanhas' },
          { key: 'perm_exportar_respostas_campanhas', label: 'Exportar respostas das campanhas', sensitive: true },
          { key: 'perm_baixar_anexos_respostas_campanhas', label: 'Baixar anexos das respostas das campanhas', sensitive: true },
          { key: 'perm_visualizar_solicitacoes_cadastrais', label: 'Visualizar solicitações cadastrais do Portal', sensitive: true },
          { key: 'perm_decidir_solicitacoes_cadastrais', label: 'Aprovar ou rejeitar solicitações cadastrais do Portal', sensitive: true },
          { key: 'perm_criar_campanhas', label: 'Criar campanhas', sensitive: true },
          { key: 'perm_admin_campanhas', label: 'Ativar modo Admin de campanhas', sensitive: true },
          { key: 'perm_editar_campanhas', label: 'Editar campanhas', sensitive: true },
          { key: 'perm_excluir_campanhas', label: 'Excluir campanhas', sensitive: true },
          { key: 'perm_aprovar_respostas_campanhas', label: 'Aprovar respostas de campanhas', sensitive: true },
          { key: 'perm_enviar_lembretes_campanhas', label: 'Enviar lembretes de campanhas', sensitive: true },
          { key: 'perm_atribuir_permissoes_campanhas', label: 'Atribuir usuários autorizados nas campanhas', sensitive: true },
          { key: 'perm_configurar_portal', label: 'Configurar regras do Portal', sensitive: true }
        ]
      }
    ]
  },
  {
    category: 'Administração do Sistema',
    modules: [
      {
        key: 'acesso_tags',
        label: 'Tags',
        actions: [
          { key: 'perm_visualizar_tags', label: 'Visualizar catálogo de Tags' },
          { key: 'perm_gerir_tags', label: 'Gerir catálogo de Tags', sensitive: true }
        ]
      },
      {
        key: 'acesso_templates',
        label: 'Templates',
        actions: [{ key: 'perm_gerir_templates', label: 'Gerir Templates', sensitive: true }]
      },
      {
        key: 'acesso_configuracoes',
        label: 'Configurações',
        actions: [
          { key: 'perm_admin_mode', label: 'Pode Ativar Modo Admin', sensitive: true },
          { key: 'perm_gerir_configuracoes', label: 'Gerir Configurações', sensitive: true }
        ]
      },
      {
        key: 'acesso_operacoes_administrativas',
        label: 'Operações Administrativas',
        actions: [
          { key: 'perm_reset_operacional', label: 'Executar Reset Operacional', sensitive: true }
        ]
      },
      {
        key: 'acesso_adicoes_personalizacoes',
        label: 'Adições e Personalizações',
        actions: [
          { key: 'perm_gerir_adicoes_personalizacoes', label: 'Gerir Adições e Personalizações', sensitive: true }
        ]
      },
      {
        key: 'acesso_permissoes_usuarios',
        label: 'Permissões de Usuários',
        actions: [
          { key: 'perm_gerir_permissoes_usuarios', label: 'Gerir Permissões de Usuários', sensitive: true },
          { key: 'perm_excluir_usuarios_acesso', label: 'Excluir Usuários de Acesso', sensitive: true },
          { key: 'perm_gerir_permissoes', label: 'Gerir Permissões (Legado)', sensitive: true }
        ]
      },
      {
        key: 'acesso_perfis_permissao',
        label: 'Perfis de Permissão',
        actions: [
          { key: 'perm_gerir_perfis_permissao', label: 'Gerir Perfis de Permissão', sensitive: true }
        ]
      },
      {
        key: 'acesso_estrutura_organizacional',
        label: 'Estrutura Organizacional',
        actions: [
          { key: 'perm_visualizar_estrutura_organizacional', label: 'Visualizar Estrutura Organizacional' },
          { key: 'perm_gerir_estrutura_organizacional', label: 'Gerir Estrutura Organizacional', sensitive: true },
          { key: 'perm_gerir_estrutura', label: 'Gerir Estrutura Org. (Legado)', sensitive: true }
        ]
      },
      {
        key: 'acesso_lotacao_militares',
        label: 'Lotação de Militares',
        actions: [
          { key: 'perm_visualizar_lotacao_militares', label: 'Visualizar Lotação de Militares' },
          { key: 'perm_gerir_lotacao_militares', label: 'Gerir Lotação de Militares', sensitive: true }
        ]
      },
      {
        key: 'acesso_assistente_militar',
        label: 'Assistente Soldado Bombeiro',
        actions: [
          { key: 'perm_acessar_mascote_dados', label: 'Acessar o Assistente Soldado Bombeiro', sensitive: true }
        ]
      }
    ]
  }
];

// PERM-CORE-003 — descontinuação suave.
// Estas chaves permanecem no contrato canônico e nos perfis físicos por
// compatibilidade/rollback, mas não devem mais ser oferecidas como opções
// concedíveis no painel administrativo porque não possuem consumidor de
// produção identificável. A remoção física fica para uma migração versionada
// posterior, evitando alterar silenciosamente a matriz persistida dos perfis.
export const deprecatedAdminPermissionKeys = new Set([
  'perm_adicionar_folha_alteracoes',
  'perm_editar_folha_alteracoes',
  'perm_excluir_folha_alteracoes',
  'perm_adicionar_migracao_legado',
  'perm_editar_migracao_legado',
  'perm_excluir_migracao_legado',
  'perm_adicionar_quadro_operacional',
  'perm_editar_quadro_operacional',
  'perm_aplicar_transicao_legado_ativa',
  'perm_aplicar_transicao_designacao_manual',
  'perm_excluir_processo_controle',
  'perm_reset_operacional',
  'perm_visualizar_central_pendencias',
]);

// Módulos cujo único propósito era expor uma ação agora descontinuada.
// Mantidos no contrato canônico para leitura de perfis legados, mas ocultos da
// matriz administrativa até a migração física definitiva.
export const deprecatedAdminModuleKeys = new Set([
  'acesso_operacoes_administrativas',
  'acesso_central_pendencias',
]);

export const isPermissionVisibleInAdminMatrix = (actionOrKey) => {
  const key = typeof actionOrKey === 'string' ? actionOrKey : actionOrKey?.key;
  return Boolean(key) && !deprecatedAdminPermissionKeys.has(key);
};

export const isModuleVisibleInAdminMatrix = (moduleOrKey) => {
  const key = typeof moduleOrKey === 'string' ? moduleOrKey : moduleOrKey?.key;
  return Boolean(key) && !deprecatedAdminModuleKeys.has(key);
};

export const modulosList = permissionStructure.flatMap((group) => group.modules.map(({ key, label }) => ({ key, label })));

export const acoesSensiveis = permissionStructure.flatMap((group) =>
  group.modules.flatMap((module) => module.actions.map(({ key, label }) => ({ key, label })))
);