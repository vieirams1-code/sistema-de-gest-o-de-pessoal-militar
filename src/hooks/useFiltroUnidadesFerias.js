import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchUnidadesPadraoFerias,
  normalizarUnidades,
  saveUnidadesPadraoFerias,
} from '@/services/preferenciasFiltroFeriasService';

/**
 * Filtro de unidades das telas de Férias.
 *
 * O padrão salvo é carregado uma única vez e aplicado enquanto o usuário não
 * alterar a seleção. Alterar o filtro na tela não altera o padrão salvo.
 */
export default function useFiltroUnidadesFerias(userEmail) {
  const [unidades, setUnidades] = useState([]);
  const [unidadesPadrao, setUnidadesPadrao] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const usuarioAlterouRef = useRef(false);

  useEffect(() => {
    let ativo = true;
    const email = String(userEmail || '').trim().toLowerCase();
    usuarioAlterouRef.current = false;

    if (!email) {
      setCarregando(false);
      return () => { ativo = false; };
    }

    setCarregando(true);
    fetchUnidadesPadraoFerias(email)
      .then((padrao) => {
        if (!ativo) return;
        setUnidadesPadrao(padrao);
        if (!usuarioAlterouRef.current) setUnidades(padrao);
      })
      .catch(() => {})
      .finally(() => { if (ativo) setCarregando(false); });

    return () => { ativo = false; };
  }, [userEmail]);

  const selecionarUnidades = useCallback((selecionadas) => {
    usuarioAlterouRef.current = true;
    setUnidades(normalizarUnidades(selecionadas));
  }, []);

  const salvarPadrao = useCallback(async () => {
    const email = String(userEmail || '').trim().toLowerCase();
    if (!email) return;

    setSalvando(true);
    try {
      const salvas = await saveUnidadesPadraoFerias({ userEmail: email, unidades });
      setUnidadesPadrao(salvas);
    } finally {
      setSalvando(false);
    }
  }, [userEmail, unidades]);

  const padraoAlterado = useMemo(
    () => unidades.join('|') !== unidadesPadrao.join('|'),
    [unidades, unidadesPadrao],
  );

  return {
    unidades,
    selecionarUnidades,
    unidadesPadrao,
    temPadraoSalvo: unidadesPadrao.length > 0,
    padraoAlterado,
    salvarPadrao,
    salvando,
    carregando,
  };
}