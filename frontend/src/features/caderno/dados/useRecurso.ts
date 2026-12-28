// Engine comum dos hooks do caderno: lê do armazém, carrega ao trocar a chave, recarrega invalidados e ao voltar o foco.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { deveRelerAoVoltarFoco, type Armazem, type EntradaCache } from './armazem';

export function useRecurso<T>(armazem: Armazem<T>, chave: string, buscar: () => Promise<T>): EntradaCache<T> | undefined {
  const entrada = useSyncExternalStore(
    armazem.assinar,
    () => armazem.ler(chave),
    () => undefined,
  );

  const buscarRef = useRef(buscar);
  useEffect(() => {
    buscarRef.current = buscar;
  });

  const temEntrada = entrada !== undefined;
  const invalido = entrada?.invalido ?? false;

  // Chave visível não sai do cache enquanto o componente estiver montado.
  useEffect(() => armazem.reter(chave), [armazem, chave]);

  // Troca de período (ou primeira carga): mostra o que já há e atualiza.
  useEffect(() => {
    void armazem.carregar(chave, () => buscarRef.current());
  }, [armazem, chave]);

  // Invalidado por uma escrita: relê sem esperar a troca de período.
  useEffect(() => {
    if (temEntrada && invalido) void armazem.carregar(chave, () => buscarRef.current());
  }, [armazem, chave, temEntrada, invalido]);

  // Voltar o foco à aba: no máximo uma releitura a cada 30 s.
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === 'hidden') return;
      const atual = armazem.ler(chave);
      if (!atual || atual.carregando) return;
      if (deveRelerAoVoltarFoco(atual.pedidoEm, Date.now())) void armazem.carregar(chave, () => buscarRef.current());
    };
    window.addEventListener('focus', aoVoltar);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      window.removeEventListener('focus', aoVoltar);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [armazem, chave]);

  return entrada;
}
