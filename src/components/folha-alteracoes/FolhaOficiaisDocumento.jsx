import React from 'react';
import { abreviarPostoGraduacao } from './postoGraduacao';

export default function FolhaOficiaisDocumento({ previa, secoes, impressaoConfig, matricula }) {
  const { militar, periodo } = previa;
  const obm = militar.unidade || militar.unidade_lotacao || militar.lotacao;
  const identificacao = [abreviarPostoGraduacao(militar.posto_graduacao), militar.quadro, militar.nome_completo]
    .filter(Boolean).join(' ');

  return (
    <>
      <header className="text-center uppercase leading-tight">
        <p>Estado de Mato Grosso do Sul</p>
        <p>Secretaria de Estado de Justiça e Segurança Pública</p>
        <p>Corpo de Bombeiros Militar</p>
        <p className="font-bold">{impressaoConfig.cabecalhoLinha4 || obm}</p>
        <h1 className="my-7 text-[13pt] font-bold">Folha de Alteração – Oficiais</h1>
      </header>
      <section className="mb-4">
        <p><strong>REFERENTE:</strong> {periodo.descricaoSelecao}</p>
        <p><strong>POSTO/NOME/MATRÍCULA:</strong> {identificacao}{matricula ? ` / mat.: ${matricula}.` : ''}</p>
      </section>
      <ol className="space-y-2">
        {secoes.map(({ id, titulo, eventos }, index) => (
          <li key={id}>
            <h2 className="inline font-bold uppercase [break-after:avoid]">{index + 1}. {titulo}:</h2>{' '}
            {eventos.length === 0 ? 'Sem Alteração.' : (
              <ul className="mt-1 space-y-2 pl-5">
                {eventos.map((evento, posicao) => (
                  <li key={`${evento.origem}-${evento.id}-${posicao}`}>
                    <p className="whitespace-pre-line">{evento.texto}</p>
                    <p className="text-[10pt]">{evento.referenciaBoletim}</p>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}
