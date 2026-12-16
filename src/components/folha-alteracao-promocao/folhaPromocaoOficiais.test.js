import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POSTOS_CONSULTA_OFICIAIS, abreviarPostoOficial, buscarAtosParaOficiais, montarSecoesOficiais,
} from '../../../base44/shared/folhaPromocaoOficiais.mjs';

const periodo = { inicio: '2026-07-01', fim: '2026-12-31' };
const emissao = '2027-01-05';
const id = 'militar';

function bg(ato, tipo, campos = {}) {
  return { id: ato, militar_id: id, tipo, numero_bg: '200', data_bg: '2026-07-01', texto_publicacao: ato, ...campos };
}

test('a folha de promoção de oficiais agrupa o semestre pela data oficial do BG ou DOEMS', () => {
  const resultado = montarSecoesOficiais(id, [
    bg('ato de reconhecimento', 'Trabalho Profissional de Interesse da Corporação', { trabalho_profissional_titulo: 'Estudo técnico' }),
    bg('conclusão de curso', 'Curso de Extensão ou Especialização', { curso_data_fim: '2026-06-01' }),
    bg('somente cadastrado', 'Curso de Extensão ou Especialização', { data_bg: '', data_publicacao: '2026-07-02' }),
    bg('conclusão publicada antes', 'Curso de Extensão ou Especialização', { data_bg: '2026-06-30', curso_data_fim: '2026-08-01' }),
    bg('elogio oficial', 'Registro de Publicação DOEMS', {
      folha_oficiais_classificacao: 'elogio_bravura', doems_edicao_numero: 'DOEMS nº 12.345',
      data_publicacao: '2026-12-31', data_bg: '2027-01-02',
    }),
    bg('sem data oficial', 'Registro de Publicação DOEMS', {
      folha_oficiais_classificacao: 'elogio_meritorio', doems_edicao_numero: '12.345', data_registro: '2026-12-01',
    }),
    bg('elogio genérico', 'Elogio Individual'),
    bg('graduação genérica', 'Curso de Graduação ou Pós-Graduação'),
    bg('ato de outro militar', 'Trabalho Profissional de Interesse da Corporação', { militar_id: 'outro' }),
  ], [], periodo, emissao);

  assert.deepEqual(resultado.trabalhosProfissionais, ['BG nº 200, de 01/07/2026 — Estudo técnico — ato de reconhecimento']);
  assert.deepEqual(resultado.cursosExtensao, ['BG nº 200, de 01/07/2026 — conclusão de curso']);
  assert.deepEqual(resultado.elogios, ['DOEMS nº 12.345, de 31/12/2026 — elogio oficial']);
  assert.equal(resultado.pendencias.length, 2);
});

test('Aspirante conta e as punições usam posto na punição e data da publicação', () => {
  assert.equal(abreviarPostoOficial('Aspirante a Oficial'), 'ASP');
  assert.ok(POSTOS_CONSULTA_OFICIAIS.includes('Aspirante'));
  const resultado = montarSecoesOficiais(id, [
    bg('punição aplicada como Aspirante', 'Punição', { militar_posto: 'Aspirante' }),
    bg('punição aplicada como praça', 'Punição', { militar_posto: 'Aspirante', folha_oficiais_posto_punicao: 'Subtenente' }),
    bg('punição com posto a conferir', 'Punição'),
  ], [
    { militar_id: id, posto_graduacao: 'Aspirante', tipo_punicao: 'Repreensão', data_punicao: '2026-06-10', boletim_data: '2026-07-07', boletim_numero: '201' },
    { militar_id: id, posto_graduacao: 'Major', tipo_punicao: 'Advertência', data_punicao: '2026-07-10', boletim_data: '2026-06-30', boletim_numero: '190' },
    { militar_id: id, posto_graduacao: 'Major', tipo_punicao: 'Advertência', data_punicao: '2026-07-10', boletim_numero: '202' },
  ], periodo, emissao);
  assert.deepEqual(resultado.punicoes, [
    'BG nº 200, de 01/07/2026 — punição aplicada como Aspirante',
    'BG nº 201, de 07/07/2026 — Repreensão',
  ]);
  assert.match(resultado.pendencias[0], /informe o posto/);
});

test('aplica apostilas publicadas até a emissão e exclui atos tornados sem efeito', () => {
  const resultado = montarSecoesOficiais(id, [
    bg('Elogio a corrigir', 'Elogio Individual', { folha_oficiais_classificacao: 'elogio_meritorio' }),
    bg('trabalho revogado', 'Trabalho Profissional de Interesse da Corporação'),
    bg('ato a corrigir depois', 'Curso de Extensão ou Especialização'),
    bg('apostila válida', 'Apostila', { numero_bg: '10', data_bg: '2027-01-03', publicacao_referencia_id: 'Elogio a corrigir', texto_errado: 'a corrigir', texto_novo: 'corrigido' }),
    bg('apostila futura', 'Apostila', { numero_bg: '20', data_bg: '2027-01-10', publicacao_referencia_id: 'ato a corrigir depois', texto_errado: 'a corrigir depois', texto_novo: 'corrigido' }),
    bg('cancelamento', 'Tornar sem Efeito', { numero_bg: '201', data_bg: '2026-08-03', publicacao_referencia_id: 'trabalho revogado' }),
  ], [], periodo, emissao);
  assert.deepEqual(resultado.trabalhosProfissionais, []);
  assert.deepEqual(resultado.elogios, ['BG nº 200, de 01/07/2026. Apostila no BG nº 10, de 03/01/2027 — Elogio corrigido']);
  assert.deepEqual(resultado.cursosExtensao, ['BG nº 200, de 01/07/2026 — ato a corrigir depois']);
});

test('a consulta de atos limita as publicações aos militares retornados pelo escopo e distribui vínculos coletivos', async () => {
  const chamadas = [];
  const entidade = (nome, resposta) => ({
    filter: async (filtro) => { chamadas.push({ nome, filtro }); return resposta; },
  });
  const registro = bg('ato coletivo', 'Elogio Coletivo', {
    militar_id: '', coletiva: true, militares_ids: [id, 'outro'], folha_oficiais_classificacao: 'elogio_meritorio',
  });
  const dados = await buscarAtosParaOficiais({
    PublicacaoExOfficio: entidade('PublicacaoExOfficio', [registro]),
    RegistroLivro: entidade('RegistroLivro', []),
    PunicaoDisciplinar: entidade('PunicaoDisciplinar', []),
  }, [{ id }], periodo, emissao);
  assert.deepEqual(dados.registrosPorMilitar.get(id), [registro]);
  assert.equal(dados.registrosPorMilitar.has('outro'), false);
  assert.ok(chamadas.every(({ filtro }) => JSON.stringify(filtro).includes(id)));
});
