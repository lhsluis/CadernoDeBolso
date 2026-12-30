import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmarDiario } from '../../components/caderno/diario/ConfirmarDiario';

/**
 * Texto de nota não salvo: qualquer saída (clique em controle, voltar do navegador, fechar a aba) pergunta antes.
 * A ação de saída roda só depois do "Descartar". A ref é a verdade na hora: os cliques leem a ref, não o estado.
 */
export function useDescarteDiario(aoDescartar?: () => void) {
  // Versão mais nova da função (a que está na tela), usada na hora de descartar.
  const aoDescartarRef = useRef(aoDescartar);
  aoDescartarRef.current = aoDescartar;
  const sujoRef = useRef(false);
  const [sujo, setSujo] = useState(false);
  const [descarte, setDescarte] = useState<(() => void) | null>(null);

  const alterarSujo = useCallback((valor: boolean) => {
    sujoRef.current = valor;
    setSujo(valor);
  }, []);

  const guardarDescarte = useCallback(
    (acao: () => void) => {
      if (!sujoRef.current) {
        acao();
        return;
      }
      setDescarte(() => () => {
        alterarSujo(false);
        // Descartar fecha a folha (e encerra o rascunho), qualquer que seja a ação que pediu a saída.
        aoDescartarRef.current?.();
        acao();
      });
    },
    [alterarSujo],
  );

  // Fechar a aba ou recarregar: o navegador pede confirmação.
  useEffect(() => {
    function aoSair(evento: BeforeUnloadEvent) {
      if (!sujoRef.current) return;
      evento.preventDefault();
      evento.returnValue = '';
    }
    window.addEventListener('beforeunload', aoSair);
    return () => window.removeEventListener('beforeunload', aoSair);
  }, []);

  // Voltar do navegador: a página volta para a entrada atual (go(1)) e pergunta antes de voltar de fato.
  const restaurando = useRef(false);
  useEffect(() => {
    function aoVoltar() {
      if (restaurando.current) {
        restaurando.current = false;
        return;
      }
      if (!sujoRef.current) return;
      restaurando.current = true;
      window.history.go(1);
      guardarDescarte(() => window.history.back());
    }
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, [guardarDescarte]);

  /** Clique com texto não salvo em qualquer controle fora da folha e dos diálogos: pergunta antes e repete o clique. */
  function aoClicar(evento: globalThis.MouseEvent) {
    if (!sujoRef.current) return;
    const alvo = evento.target as Element;
    if (alvo.closest('.diario-folha, .diario-editor, .diario-leitura, dialog, [aria-expanded], [aria-haspopup]')) return;
    const controle = alvo.closest<HTMLElement>('a[href], button, [role="button"]');
    if (!controle || controle.hasAttribute('disabled')) return;
    evento.preventDefault();
    evento.stopPropagation();
    guardarDescarte(() => controle.click());
  }

  // Na fase de captura do documento: cobre o cabeçalho geral (menu Conta) e o caderno inteiro.
  const aoClicarRef = useRef(aoClicar);
  aoClicarRef.current = aoClicar;
  useEffect(() => {
    const ouvinte = (evento: globalThis.MouseEvent) => aoClicarRef.current(evento);
    document.addEventListener('click', ouvinte, true);
    return () => document.removeEventListener('click', ouvinte, true);
  }, []);

  const dialogo = descarte ? (
    <ConfirmarDiario
      rotulo="Descartar a nota"
      pergunta="Descartar o texto que ainda não foi salvo?"
      textoConfirmar="Descartar"
      perigo
      onConfirmar={() => {
        const acao = descarte;
        setDescarte(null);
        acao();
      }}
      onCancelar={() => setDescarte(null)}
    />
  ) : null;

  return { sujo, sujoRef, alterarSujo, guardarDescarte, dialogo };
}
