import { useCallback, useEffect, useRef, useState } from 'react';

const MARGEM = 8;
const LIMITE_CLIQUE = 4;

/**
 * Mantém um elemento flutuante arrastável, com posição lembrada entre sessões.
 * `chave` identifica o elemento no armazenamento local.
 */
export default function usePosicaoArrastavel(chave, { largura = 240, altura = 60 } = {}) {
  const [posicao, setPosicao] = useState(null);
  const [arrastando, setArrastando] = useState(false);
  const inicioRef = useRef(null);
  const moveuRef = useRef(false);

  const limitar = useCallback((x, y) => {
    const larguraEfetiva = Math.min(largura, Math.max(0, window.innerWidth - MARGEM * 2));
    const alturaEfetiva = Math.min(altura, Math.max(0, window.innerHeight - MARGEM * 2));
    const maxX = Math.max(MARGEM, window.innerWidth - larguraEfetiva - MARGEM);
    const maxY = Math.max(MARGEM, window.innerHeight - alturaEfetiva - MARGEM);
    return { x: Math.min(Math.max(MARGEM, x), maxX), y: Math.min(Math.max(MARGEM, y), maxY) };
  }, [largura, altura]);

  useEffect(() => {
    try {
      const salvo = JSON.parse(window.localStorage.getItem(chave) || 'null');
      if (salvo && Number.isFinite(salvo.x) && Number.isFinite(salvo.y)) {
        setPosicao(limitar(salvo.x, salvo.y));
      }
    } catch {
      // posição inválida é ignorada
    }
  }, [chave, limitar]);

  useEffect(() => {
    const aoRedimensionar = () => {
      setPosicao((atual) => (atual ? limitar(atual.x, atual.y) : atual));
    };
    window.addEventListener('resize', aoRedimensionar);
    return () => window.removeEventListener('resize', aoRedimensionar);
  }, [limitar]);

  const iniciar = useCallback((event) => {
    if (event.button && event.button !== 0) return;
    const caixa = event.currentTarget.getBoundingClientRect();
    inicioRef.current = { px: event.clientX, py: event.clientY, x: caixa.left, y: caixa.top };
    moveuRef.current = false;
    setArrastando(true);
  }, []);

  useEffect(() => {
    if (!arrastando) return undefined;

    const mover = (event) => {
      if (!inicioRef.current) return;
      const dx = event.clientX - inicioRef.current.px;
      const dy = event.clientY - inicioRef.current.py;
      if (Math.abs(dx) > LIMITE_CLIQUE || Math.abs(dy) > LIMITE_CLIQUE) moveuRef.current = true;
      setPosicao(limitar(inicioRef.current.x + dx, inicioRef.current.y + dy));
    };

    const soltar = () => {
      setArrastando(false);
      inicioRef.current = null;
      setPosicao((atual) => {
        if (atual) {
          try {
            window.localStorage.setItem(chave, JSON.stringify(atual));
          } catch {
            // sem persistência disponível
          }
        }
        return atual;
      });
    };

    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
    };
  }, [arrastando, chave, limitar]);

  const estilo = posicao ? { left: posicao.x, top: posicao.y, right: 'auto', bottom: 'auto' } : undefined;

  return { estilo, iniciar, arrastando, houveArraste: () => moveuRef.current };
}