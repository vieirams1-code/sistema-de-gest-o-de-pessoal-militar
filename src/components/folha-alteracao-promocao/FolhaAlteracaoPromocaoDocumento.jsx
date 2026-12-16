import React from 'react';
import { formatarDataExtenso } from '@/utils/folhaAlteracaoPromocao/semestreFolhaAlteracao';
import { normalizarTextoFolha } from '@/utils/folhaAlteracaoPromocao/normalizarTextoFolha';
import { abreviarPostoGraduacao } from '@/components/folha-alteracoes/postoGraduacao';

function normalizarConteudo(conteudo = []) {
  return conteudo.map((texto) => normalizarTextoFolha(texto)).filter(Boolean);
}

function montarItens(folha) {
  if (folha.modelo === 'oficiais') return [
    { numero: 1, rotulo: 'TRABALHOS PROFISSIONAIS DE INTERESSE DA CORPORAÇÃO', conteudo: normalizarConteudo(folha.trabalhosProfissionais) },
    { numero: 2, rotulo: 'PUNIÇÕES DISCIPLINARES COMO OFICIAL BM', conteudo: normalizarConteudo(folha.punicoes) },
    { numero: 3, rotulo: 'ELOGIOS POR AÇÃO DE BRAVURA OU AÇÃO MERITÓRIA', conteudo: normalizarConteudo(folha.elogios) },
    { numero: 4, rotulo: 'CURSOS PROFISSIONAIS DE EXTENSÃO OU ESPECIALIZAÇÃO', conteudo: normalizarConteudo(folha.cursosExtensao) },
  ];
  return [
    { numero: 1, rotulo: 'COMPORTAMENTO', conteudo: normalizarConteudo([`“${folha.comportamento}”`]), inline: true },
    { numero: 2, rotulo: 'PUNIÇÕES DISCIPLINARES COMO SARGENTO BM', conteudo: normalizarConteudo(folha.punicoes) },
    { numero: 3, rotulo: 'ELOGIOS POR AÇÃO BRAVURA OU AÇÃO MERITÓRIA', conteudo: normalizarConteudo(folha.elogios) },
    { numero: 4, rotulo: 'CURSOS PROFISSIONAIS DE EXTENSÃO OU ESPECIALIZAÇÃO', conteudo: normalizarConteudo(folha.cursosExtensao) },
    { numero: 5, rotulo: 'CURSOS DE GRADUAÇÃO E PÓS-GRADUAÇÃO', conteudo: normalizarConteudo(folha.cursosGraduacao) },
  ];
}

function ItemFolha({ item, oficiais }) {
  const semRegistro = item.conteudo.length === 1 && item.conteudo[0] === 'NÃO HOUVE';

  return (
    <div className="fap-item">
      <p className="fap-item-rotulo">
        <span className="font-bold">{item.numero}. {item.rotulo}:</span>
        {semRegistro && <span className="ml-1 font-bold">NÃO HOUVE</span>}
        {oficiais && item.conteudo.length === 0 && <span className="ml-1">Sem Alteração.</span>}
        {item.inline && <span className="ml-1 font-bold">{item.conteudo[0]}</span>}
      </p>
      {!semRegistro && !item.inline && item.conteudo.map((texto, indice) => (
        <p key={indice} className="fap-item-texto text-justify [text-justify:inter-word]">{texto}</p>
      ))}
    </div>
  );
}

export default function FolhaAlteracaoPromocaoDocumento({ folha, periodo, assinatura, className = '' }) {
  if (!folha || !periodo) return null;

  const itens = montarItens(folha);
  const oficiais = folha.modelo === 'oficiais';
  const matriculaMilitar = String(folha.militar?.matricula || '').trim();
  const local = String(assinatura?.local || '').trim();
  const dataAssinatura = formatarDataExtenso(assinatura?.data);
  const nomeAssinante = String(assinatura?.nome || '').trim();
  const postoQuadroAssinante = String(assinatura?.posto_quadro || '').trim().toUpperCase()
    || [
      abreviarPostoGraduacao(assinatura?.posto),
      String(assinatura?.quadro || '').trim().toUpperCase(),
    ].filter(Boolean).join(' ');
  const matriculaAssinante = String(assinatura?.matricula || '').trim();
  const funcaoAssinante = String(assinatura?.funcao || '').trim();

  return (
    <article className={`fap-sheet bg-white text-[10.5pt] leading-[1.38] text-[#111827] ${oficiais ? 'fap-oficiais font-sans' : 'font-serif'} ${className}`}>
      <header className="text-center uppercase leading-[1.3]">
        <p className="font-semibold">ESTADO DE MATO GROSSO DO SUL</p>
        <p className="font-semibold">SECRETARIA DE ESTADO DE JUSTIÇA E SEGURANÇA PÚBLICA</p>
        <p className="font-semibold">CORPO DE BOMBEIROS MILITAR</p>
        {folha.unidade && <p>{folha.unidade}</p>}
      </header>

      <h1 className="mt-5 text-center text-[12pt] font-bold uppercase">
        {oficiais ? 'Folha de Alteração – Oficiais' : 'Folha de Alteração Fins Promoção - Praças'}
      </h1>

      <div className="mt-4 uppercase">
        <p>REFERENTE: {periodo.referencia}</p>
        <p>{oficiais ? 'POSTO/NOME/MATRÍCULA' : 'GRAD/NOME'}: {folha.identificacao}
          {oficiais && matriculaMilitar ? ` / mat.: ${matriculaMilitar}.` : ''}
        </p>
      </div>

      <div className="mt-4 space-y-3">
        {itens.map((item) => <ItemFolha key={item.numero} item={item} oficiais={oficiais} />)}
      </div>

      <footer className="mt-10 text-center leading-[1.5]">
        <p className={oficiais ? 'fap-emissao text-right' : undefined}>{[local, dataAssinatura].filter(Boolean).join(', ')}{dataAssinatura ? '.' : ''}</p>
        {(nomeAssinante || postoQuadroAssinante) && (
          <p className="mt-16">
            {nomeAssinante && <span className="font-bold">{nomeAssinante}</span>}
            {postoQuadroAssinante && `${nomeAssinante ? ' – ' : ''}${postoQuadroAssinante}`}
          </p>
        )}
        {matriculaAssinante && <p>Matrícula {matriculaAssinante}</p>}
        {funcaoAssinante && <p>{funcaoAssinante}</p>}
      </footer>
    </article>
  );
}
