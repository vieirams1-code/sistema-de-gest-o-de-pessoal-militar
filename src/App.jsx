import './App.css'
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import VisualEditAgent from '@/lib/VisualEditAgent'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import RequireAdmin from '@/components/auth/RequireAdmin';
import RequireModuleAccess from '@/components/auth/RequireModuleAccess';
import RequireAction from '@/components/auth/RequireAction.jsx';
import DiagnosticoAcesso from '@/pages/DiagnosticoAcesso';
import Procedimentos from '@/pages/Procedimentos';
import ConciliacaoDOEMS from '@/pages/ConciliacaoDOEMS';
import FolhaAlteracaoPromocao from '@/pages/FolhaAlteracaoPromocao';
import DescontosFerias from '@/pages/DescontosFerias';
import InativacaoPeriodoLote from '@/pages/InativacaoPeriodoLote';
import SaneamentoCadastral from '@/pages/SaneamentoCadastral';
import PortalApp from '@/portal/PortalApp';
import Chamas from '@/pages/Chamas';
import NotasDuplicadas from '@/pages/NotasDuplicadas';
import { getPageAccessPolicy } from '@/config/pageAccessPolicy';

const { Pages, Layout } = pagesConfig;
const homeRoute = '/VerMilitar';

const adminOnlyPages = new Set([
  // Lote 1D-D: Auditoria de Comportamento — admin only por requisito do lote.
  'AuditoriaComportamento',
  'AntiguidadeConfigQuadros',
  'AntiguidadeImportarPromocoes',
  'AntiguidadePrevia',
  'HistoricoAlteracoesPromocoes',
  'Medicos',
  'SubtiposDOEMS',
  'BackupSistema',
  'DiagnosticoSaldoFerias',
]);


const moduleGuardByPage = {
  Home: { moduleKey: 'militares', moduleName: 'Dashboard' },
  AgendarJISO: { moduleKey: 'atestados', moduleName: 'Atestados' },
  AgendaJISO: { moduleKey: 'atestados', moduleName: 'Atestados' }, // alias legado
  EditarJISO: { moduleKey: 'atestados', moduleName: 'Atestados' },
  EditarJiso: { moduleKey: 'atestados', moduleName: 'Atestados' }, // alias legado
  Atestados: { moduleKey: 'atestados', moduleName: 'Atestados' },
  ConferenciasMilitares: { moduleKey: 'acesso_conferencias_militares', actionKey: 'perm_visualizar_conferencias_militares', moduleName: 'Conferência Cadastral' },
  CentralConferencias: { moduleKey: 'central_conferencias', actionKey: 'visualizar_central_conferencias', moduleName: 'Central de Conferências' },
  CadastrarAtestado: { moduleKey: 'atestados', moduleName: 'Atestados' },
  VerAtestado: { moduleKey: 'atestados', moduleName: 'Atestados' },
  Medicos: { moduleKey: 'atestados', moduleName: 'Atestados' },
  ControleAtestadosTemporarios: { moduleKey: 'controle_atestados_temporarios', actionKey: 'visualizar_controle_atestados_temporarios', moduleName: 'Controle de Atestados' },
  Ferias: { moduleKey: 'ferias', moduleName: 'Férias' },
  Militares: { moduleKey: 'militares', moduleName: 'Efetivo' },
  VisualizacaoGestorEfetivo: { moduleKey: 'militares', actionKey: 'visualizar_militares', moduleName: 'Efetivo' },
  ContratosDesignacao: { moduleKey: 'militares', actionKeys: ['visualizar_contratos_designacao'], moduleName: 'Contratos de Designação' },
  Armamentos: { moduleKey: 'armamentos', moduleName: 'Armamentos' },
  Medalhas: { moduleKey: 'medalhas', moduleName: 'Medalhas' },
  GratificacoesFuncao: { actionKey: 'visualizar_gratificacoes_funcao', moduleName: 'Gratificação de Função' },
  ApuracaoMedalhasTempoServico: { moduleKey: 'medalhas', moduleName: 'Medalhas' },
  AntiguidadeConfigQuadros: { moduleKey: 'antiguidade', moduleName: 'Antiguidade' },
  SubtiposDOEMS: { moduleKey: 'rp', moduleName: 'Registro de Publicações' },
  AntiguidadeImportarPromocoes: { moduleKey: 'antiguidade', moduleName: 'Antiguidade' },
  AntiguidadePrevia: { moduleKey: 'antiguidade', moduleName: 'Antiguidade' },
  RastreamentoPromocoes: { moduleKey: 'antiguidade', actionKey: 'visualizar_rastreamento_promocoes', moduleName: 'Antiguidade' },
  HistoricoAlteracoesPromocoes: { moduleKey: 'antiguidade', actionKey: 'visualizar_rastreamento_promocoes', moduleName: 'Antiguidade' },
  Promocoes: { moduleKey: 'antiguidade', actionKey: 'visualizar_rastreamento_promocoes', moduleName: 'Antiguidade' },
  DetalhePromocao: { moduleKey: 'antiguidade', actionKey: 'visualizar_rastreamento_promocoes', moduleName: 'Antiguidade' },
  IndicacoesDomPedroII: { moduleKey: 'medalhas', moduleName: 'Medalhas' },
  QuadroOperacional: { moduleKey: 'quadro_operacional', moduleName: 'Quadro Operacional' },
  AgendaAcoesOperacionais: { moduleKey: 'quadro_operacional', moduleName: 'Quadro Operacional' },
  LotacaoMilitares: { moduleKey: 'lotacao_militares', moduleName: 'Lotação de Militares' },
  EstruturaOrganizacional: { moduleKey: 'estrutura_organizacional', moduleName: 'Estrutura Organizacional' },
  CadastrarArmamento: { moduleKey: 'armamentos', moduleName: 'Armamentos' },
  CadastrarMilitar: { moduleKey: 'militares', moduleName: 'Efetivo' },
  VerMilitar: { moduleKey: 'militares', actionKey: 'visualizar_militares', moduleName: 'Efetivo' },
  FichaMilitar: { moduleKey: 'militares', moduleName: 'Efetivo' },
  CadastrarFerias: { moduleKey: 'ferias', moduleName: 'Férias' },
  PlanoAnualFerias: { moduleKey: 'ferias', actionKey: 'visualizar_plano_ferias', moduleName: 'Férias' },
  PeriodosAquisitivos: { moduleKey: 'ferias', actionKey: 'visualizar_periodos_aquisitivos', moduleName: 'Férias' },
  CreditosExtraordinariosFerias: { moduleKey: 'ferias', actionKey: 'visualizar_creditos_ferias', moduleName: 'Férias' },
  AjustesSaldoFerias: { moduleKey: 'ferias', actionKey: 'visualizar_ajustes_saldo_ferias', moduleName: 'Férias' },
  DiagnosticoSaldoFerias: { moduleKey: 'ferias', moduleName: 'Férias' },
  CadastrarRegistroLivro: { moduleKey: 'livro', moduleName: 'Livro de Registros' },
  Livro: { moduleKey: 'livro', moduleName: 'Livro de Registros' },
  RP: { moduleKey: 'rp', moduleName: 'Registro de Publicações' },
  CadastrarRegistroRP: { moduleKeys: ['controle_publicacoes', 'rp'], actionKeys: ['adicionar_publicacoes', 'editar_publicacoes', 'apostilar_publicacao', 'tornar_sem_efeito_publicacao'], moduleName: 'Registro de Publicações' },
  AvaliacaoComportamento: { moduleKey: 'controle_comportamento', moduleName: 'Controle de Comportamento' },
  DetalheComportamento: { moduleKey: 'controle_comportamento', moduleName: 'Controle de Comportamento' },
  FolhaAlteracoes: { moduleKey: 'folha_alteracoes', moduleName: 'Folha de Alterações' },
  CadastrarMedalha: { moduleKey: 'medalhas', moduleName: 'Medalhas' },
  Punicoes: { moduleKey: 'punicoes', moduleName: 'Lançamento de Punições' },
  CadastrarPunicao: { moduleKey: 'punicoes', moduleName: 'Lançamento de Punições' },
  RegistrosMilitar: { moduleKey: 'registros_militar', moduleName: 'Registros do Militar' },
  TiposMedalha: { moduleKey: 'medalhas', moduleName: 'Medalhas' },
  Configuracoes: { moduleKeys: ['configuracoes', 'adicoes_personalizacoes'], actionKeys: ['gerir_configuracoes', 'gerir_adicoes_personalizacoes'], moduleName: 'Configurações' },
  Tags: { moduleKey: 'tags', actionKey: 'visualizar_tags', moduleName: 'Tags' },
  GruposEfetivo: { moduleKey: 'grupos_efetivo', actionKey: 'visualizar_grupos_efetivo', moduleName: 'Grupos do Efetivo' },
  Sargenteacao: { moduleKey: 'sargenteacao', actionKey: 'visualizar_sargenteacao', moduleName: 'Sargenteação' },
  PermissoesUsuarios: { moduleKeys: ['permissoes_usuarios'], actionKeys: ['gerir_permissoes_usuarios'], moduleName: 'Permissões de Usuários' },
  PerfisPermissao: { moduleKeys: ['perfis_permissao'], actionKeys: ['gerir_perfis_permissao'], moduleName: 'Perfis de Permissão' },
  Publicacoes: { moduleKey: 'controle_publicacoes', moduleName: 'Controle de Publicações' },
  CadastrarPublicacao: { moduleKey: 'controle_publicacoes', moduleName: 'Controle de Publicações' },
  ConciliacaoBoletim: { moduleKey: 'conciliacao_boletim', moduleName: 'Conciliação com Boletim' },
  TemplatesTexto: { moduleKey: 'templates', actionKey: 'gerir_templates', moduleName: 'Templates de Texto' },
  MigracaoMilitares: { moduleKeys: ['migracao_militares'], actionKeys: ['visualizar_importacao_militares'], moduleName: 'Migração de Militares' },
  HistoricoImportacoesMilitares: { moduleKeys: ['migracao_militares'], actionKeys: ['ver_historico_importacoes'], moduleName: 'Migração de Militares' },
  ImportarMedalhaDomPedroII: { moduleKey: 'migracao_alteracoes_legado', moduleName: 'Migração de Alterações Legado' },
  ImportarMedalhaTempoServico: { moduleKey: 'migracao_alteracoes_legado', moduleName: 'Migração de Alterações Legado' },
  MigracaoAlteracoesLegado: { moduleKeys: ['migracao_alteracoes_legado'], actionKeys: ['visualizar_migracao_legado'], moduleName: 'Migração de Alterações Legado' },
  ClassificacaoPendentesLegado: { moduleKeys: ['migracao_alteracoes_legado'], actionKeys: ['classificar_legado'], moduleName: 'Migração de Alterações Legado' },
  ClassificacoesHistoricasAlteracoes: { moduleKeys: ['migracao_alteracoes_legado'], actionKeys: ['gerir_classificacoes_historicas'], moduleName: 'Migração de Alterações Legado' },
  RevisaoDuplicidadesMilitar: { moduleKeys: ['migracao_alteracoes_legado'], actionKeys: ['revisar_duplicidades'], moduleName: 'Migração de Alterações Legado' },
  BackupSistema: { moduleName: 'Backup do Sistema' },
  DashboardAcervo: { actionKey: 'visualizar_acervo_historico', moduleName: 'Documentos Históricos' },
  CursosFormacao: { moduleKey: 'cursos_formacao', actionKey: 'visualizar_cursos_formacao', moduleName: 'Cursos de Formação' },
};

const moduleGuardByPageNormalized = Object.entries(moduleGuardByPage).reduce((acc, [pageKey, guard]) => {
  acc[pageKey.toLowerCase()] = guard;
  return acc;
}, {});

const getModuleGuardByPage = (pageKey) => moduleGuardByPageNormalized[pageKey.toLowerCase()] || null;

// Guardas explícitos de páginas com capacidades de entrada bem definidas.
// Desde o F8-L06, RequireModuleAccess também aplica AND entre módulo e ação;
// este mapa permanece para páginas que possuem política funcional própria.
const actionGuardByPage = {
  Militares: { moduleKey: 'militares', actionKey: 'visualizar_militares', moduleName: 'Efetivo' },
  CadastrarMilitar: { moduleKey: 'militares', actionKeys: ['adicionar_militares', 'editar_militares'], moduleName: 'Efetivo' },
  Ferias: { moduleKey: 'ferias', actionKey: 'visualizar_ferias', moduleName: 'Férias' },
  PlanoAnualFerias: { moduleKey: 'ferias', actionKey: 'visualizar_plano_ferias', moduleName: 'Férias' },
  PeriodosAquisitivos: { moduleKey: 'ferias', actionKey: 'visualizar_periodos_aquisitivos', moduleName: 'Férias' },
  CreditosExtraordinariosFerias: { moduleKey: 'ferias', actionKey: 'visualizar_creditos_ferias', moduleName: 'Férias' },
  AjustesSaldoFerias: { moduleKey: 'ferias', actionKey: 'visualizar_ajustes_saldo_ferias', moduleName: 'Férias' },
  Atestados: { moduleKey: 'atestados', actionKey: 'visualizar_atestados', moduleName: 'Atestados' },
  ExtratoAtestadosMedicos: { moduleKey: 'atestados', actionKey: 'visualizar_atestados', moduleName: 'Atestados' },
  GerirCampanhasPortal: {
    moduleKey: 'campanhas_gerais',
    actionKeys: ['visualizar_campanhas_gerais', 'criar_campanhas', 'editar_campanhas', 'excluir_campanhas'],
    moduleName: 'Gestão de Campanhas',
  },
  PlanosFerias: {
    moduleKey: 'campanhas_ferias',
    actionKeys: ['visualizar_planos_ferias', 'visualizar_campanhas_ferias', 'criar_planos_ferias', 'editar_planos_ferias', 'excluir_planos_ferias'],
    moduleName: 'Planos de Férias',
  },
  ConfigurarCampanhaFerias: {
    moduleKey: 'campanhas_ferias',
    actionKey: 'visualizar_planos_ferias',
    moduleName: 'Configuração de Campanha de Férias',
  },
  PainelPlanoFerias: {
    moduleKey: 'campanhas_ferias',
    actionKeys: ['visualizar_respostas_ferias', 'aprovar_ferias', 'gerar_ferias_campanhas'],
    moduleName: 'Respostas e Escalação de Férias',
  },
  PainelPlanoFeriasV2: {
    moduleKey: 'campanhas_ferias',
    actionKeys: ['visualizar_respostas_ferias', 'aprovar_ferias', 'gerar_ferias_campanhas'],
    moduleName: 'Painel Plano de Férias',
  },
  CentralRespostasCampanhas: {
    moduleKey: 'campanhas_gerais',
    actionKeys: ['visualizar_respostas_campanhas', 'exportar_respostas_campanhas', 'baixar_anexos_respostas_campanhas', 'aprovar_respostas_campanhas'],
    moduleName: 'Respostas de Campanhas',
  },
  ConfiguracoesPortal: {
    moduleKey: 'campanhas_gerais',
    actionKey: 'configurar_portal',
    moduleName: 'Configurações do Portal',
  },
  SolicitacoesAtualizacao: {
    moduleKey: 'campanhas_gerais',
    actionKeys: ['visualizar_solicitacoes_cadastrais', 'decidir_solicitacoes_cadastrais'],
    moduleName: 'Solicitações Cadastrais',
  },
};

const actionGuardByPageNormalized = Object.entries(actionGuardByPage).reduce((acc, [pageKey, guard]) => {
  acc[pageKey.toLowerCase()] = guard;
  return acc;
}, {});

const getActionGuardByPage = (pageKey) => actionGuardByPageNormalized[pageKey.toLowerCase()] || null;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const AuthenticatedAppWrapper = ({ children, currentPageName, semLayout = false }) => {
  const { isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Se o usuário não está autenticado no SGP, redireciona para a tela de login do SGP
  if (!isAuthenticated) {
    navigateToLogin();
    return null;
  }

  if (semLayout) return <>{children}</>;

  return (
    <LayoutWrapper currentPageName={currentPageName}>
      {children}
    </LayoutWrapper>
  );
};


const RootRoute = () => {
  return <Navigate to={homeRoute} replace />;
};

function App() {
  return (
    <QueryClientProvider client={queryClientInstance}>
      <Router>
        <AuthProvider>
          <NavigationTracker />
          <Routes>
            {/* Rotas Públicas e Seguras do Portal do Militar */}
            <Route path="/portal/*" element={<PortalApp />} />
            <Route path="/portal" element={<PortalApp />} />
            <Route path="/Portal/*" element={<PortalApp />} />
            <Route path="/Portal" element={<PortalApp />} />
            <Route path="/autoatendimento/*" element={<Navigate to="/portal" replace />} />
            <Route path="/autoatendimento" element={<Navigate to="/portal" replace />} />

            {/* Redirecionamento Inteligente da Raiz */}
            <Route path="/" element={<RootRoute />} />
            {Object.entries(Pages).map(([path, Page]) => {
              let pageContent = <Page />;

              if (adminOnlyPages.has(path)) {
                pageContent = (
                  <RequireAdmin>
                    {pageContent}
                  </RequireAdmin>
                );
              }

              // F8-L06: páginas com política canônica usam a mesma fonte do menu.
              const pageActionGuard = getPageAccessPolicy(path) || getActionGuardByPage(path);

              if (pageActionGuard) {
                const { moduleKey, moduleKeys, actionKey, actionKeys, moduleName } = pageActionGuard;
                pageContent = (
                  <RequireAction
                    moduleKey={moduleKey}
                    moduleKeys={moduleKeys}
                    actionKey={actionKey}
                    actionKeys={actionKeys}
                    moduleName={moduleName}
                  >
                    {pageContent}
                  </RequireAction>
                );
              } else {
                const pageModuleGuard = getModuleGuardByPage(path);

                if (pageModuleGuard) {
                  const { moduleKey, moduleKeys, actionKey, actionKeys, moduleName } = pageModuleGuard;
                  pageContent = (
                    <RequireModuleAccess
                      moduleKey={moduleKey}
                      moduleKeys={moduleKeys}
                      actionKey={actionKey}
                      actionKeys={actionKeys}
                      moduleName={moduleName}
                    >
                      {pageContent}
                    </RequireModuleAccess>
                  );
                }
              }

              const isPortalPage = ['Portal', 'PortalFerias', 'PortalCadastro'].includes(path);

              if (isPortalPage) {
                return (
                  <Route
                    key={path}
                    path={`/${path}`}
                    element={pageContent}
                  />
                );
              }

              return (
                <Route
                  key={path}
                  path={`/${path}`}
                  element={
                    <AuthenticatedAppWrapper currentPageName={path}>
                      {pageContent}
                    </AuthenticatedAppWrapper>
                  }
                />
              );
            })}
            {/* Fase 1 — Descontos em Férias (gateway). Rota explícita garantida (admin-only). */}
            <Route
              path="/DescontosFerias"
              element={
                <AuthenticatedAppWrapper currentPageName="DescontosFerias">
                  <RequireAdmin>
                    <DescontosFerias />
                  </RequireAdmin>
                </AuthenticatedAppWrapper>
              }
            />
            {/* Inativação em lote do período 24/25 (Nova Alvorada do Sul e Sidrolândia). Admin-only. */}
            <Route
              path="/InativacaoPeriodoLote"
              element={
                <AuthenticatedAppWrapper currentPageName="InativacaoPeriodoLote">
                  <RequireAdmin>
                    <InativacaoPeriodoLote />
                  </RequireAdmin>
                </AuthenticatedAppWrapper>
              }
            />
            {/* Saneamento assistido de matrícula divergente e de opções de férias órfãs. Admin-only. */}
            <Route
              path="/SaneamentoCadastral"
              element={
                <AuthenticatedAppWrapper currentPageName="SaneamentoCadastral">
                  <RequireAdmin>
                    <SaneamentoCadastral />
                  </RequireAdmin>
                </AuthenticatedAppWrapper>
              }
            />
            {/* P1.2-A2: rota administrativa de diagnóstico (mirror/read-only), fora do menu */}
            <Route
              path="/DiagnosticoAcesso"
              element={
                <AuthenticatedAppWrapper currentPageName="DiagnosticoAcesso">
                  <RequireAdmin>
                    <DiagnosticoAcesso />
                  </RequireAdmin>
                </AuthenticatedAppWrapper>
              }
            />
            {/* Procedimentos Administrativos (PAD, Inquérito Técnico, Sindicância, IPM) */}
            <Route
              path="/Procedimentos"
              element={
                <AuthenticatedAppWrapper currentPageName="Procedimentos">
                  <RequireAction
                    moduleKey="controle_processos"
                    actionKey="visualizar_controle_processos"
                    moduleName="Procedimentos Administrativos"
                  >
                    <Procedimentos />
                  </RequireAction>
                </AuthenticatedAppWrapper>
              }
            />
            {/* Conciliação de Diário Oficial (DOEMS) — fluxo separado do BG/BGR */}
            <Route
              path="/ConciliacaoDOEMS"
              element={
                <AuthenticatedAppWrapper currentPageName="ConciliacaoDOEMS">
                  <RequireAction
                    moduleKey="conciliacao_boletim"
                    actionKey="visualizar_conciliacao_boletim"
                    moduleName="Conciliação de Documentos"
                  >
                    <ConciliacaoDOEMS />
                  </RequireAction>
                </AuthenticatedAppWrapper>
              }
            />
            {/* Folha de Alteração para Fins de Promoção (Praças) — dentro do Efetivo */}
            <Route
              path="/FolhaAlteracaoPromocao"
              element={
                <AuthenticatedAppWrapper currentPageName="FolhaAlteracaoPromocao">
                  <RequireAction
                    moduleKey="militares"
                    actionKeys={['visualizar_militares', 'adicionar_militares', 'editar_militares']}
                    moduleName="Efetivo"
                  >
                    <FolhaAlteracaoPromocao />
                  </RequireAction>
                </AuthenticatedAppWrapper>
              }
            />
            {/* Assistente Sd BM Chamas em página inteira (aberto em nova aba) */}
            <Route
              path="/Chamas"
              element={
                <AuthenticatedAppWrapper currentPageName="Chamas" semLayout>
                  <Chamas />
                </AuthenticatedAppWrapper>
              }
            />
            {/* Auditoria de notas duplicadas (Relatório de numeração das publicações) */}
            <Route
              path="/NotasDuplicadas"
              element={
                <AuthenticatedAppWrapper currentPageName="NotasDuplicadas">
                  <RequireAction
                    moduleKey="controle_publicacoes"
                    actionKey="visualizar_controle_publicacoes"
                    moduleName="Controle de Publicações"
                  >
                    <NotasDuplicadas />
                  </RequireAction>
                </AuthenticatedAppWrapper>
              }
            />
            {/* Alias e redirecionamento para evitar 404 em acessos legados/manuais */}
            <Route path="/templates" element={<Navigate to="/TemplatesTexto" replace />} />
            <Route path="/controle-processos" element={<Navigate to="/Procedimentos" replace />} />
            <Route path="/ControleProcessos" element={<Navigate to="/Procedimentos" replace />} />
            <Route path="*" element={<PageNotFound />} />
          </Routes>
        </AuthProvider>
        <Toaster />
        <VisualEditAgent />
      </Router>
    </QueryClientProvider>
  );
}

export default App;