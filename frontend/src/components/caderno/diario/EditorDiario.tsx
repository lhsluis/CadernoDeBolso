import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { contarCaracteres, limitarCaracteres } from '../../../lib/textoCaracteres';
import { ApiError } from '../../../api/client';
import { mensagemParaUsuario } from '../../../lib/apiErrors';
import { FRACAO_CONTADOR, LIMITE_CORPO_NOTA, LIMITE_TITULO_NOTA } from './tipos';

export interface DadosEditorDiario {
  titulo: string;
  corpo: string;
}

/** Intervalo entre a última tecla e a gravação do rascunho (ms). */
const ESPERA_RASCUNHO_MS = 400;

export interface EditorDiarioProps {
  /** Data por extenso, no alto da folha. */
  dataTexto: string;
  /** Texto salvo (ao editar). Ausente: a nota é nova. Quem tem o texto do servidor manda aqui. */
  inicial?: DadosEditorDiario;
  /** Rascunho recuperado ao abrir: aparece no lugar do texto salvo, com aviso e a opção de começar em branco. */
  recuperado?: DadosEditorDiario;
  onSalvar: (dados: DadosEditorDiario) => void | Promise<void>;
  /** Cancelar e Esc. Quem chama decide se pergunta antes de descartar. */
  onCancelar: () => void;
  /** Avisa se há texto ainda não salvo. */
  onSujo?: (sujo: boolean) => void;
  /** Rascunho: texto digitado (com pausa curta, ao sair da página e ao desmontar) ou null se não há o que guardar. */
  onRascunho?: (dados: DadosEditorDiario | null) => void;
}

/** Folha de escrita da nota: título grande e corpo sobre a pauta, que rola junto com o texto. */
export function EditorDiario({ dataTexto, inicial, recuperado, onSalvar, onCancelar, onSujo, onRascunho }: EditorDiarioProps) {
  const raiz = useRef<HTMLFormElement>(null);
  const campoTitulo = useRef<HTMLTextAreaElement>(null);
  const campoCorpo = useRef<HTMLTextAreaElement>(null);
  const idBase = useId();
  const base = { titulo: inicial?.titulo ?? '', corpo: inicial?.corpo ?? '' };
  const [titulo, setTitulo] = useState(recuperado?.titulo ?? base.titulo);
  const [corpo, setCorpo] = useState(recuperado?.corpo ?? base.corpo);
  const [salvando, setSalvando] = useState(false);
  /** Falha ao salvar: a mensagem aparece na folha e o texto digitado continua aqui. */
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<'recuperado' | 'mudou' | null>(recuperado ? 'recuperado' : null);

  const sujo = titulo !== base.titulo || corpo !== base.corpo;
  const valido = titulo.trim() !== '' && corpo.trim() !== '';

  // Texto atual para as gravações assíncronas (timer, saída da página, desmontagem).
  const atual = useRef({ titulo, corpo, sujo });
  atual.current = { titulo, corpo, sujo };
  const gravarRef = useRef(onRascunho);
  gravarRef.current = onRascunho;

  // Título em campo que quebra linha: cresce em múltiplos de 32 px (uma linha por pauta).
  useLayoutEffect(() => {
    const campo = campoTitulo.current;
    if (!campo) return;
    campo.style.height = 'auto';
    campo.style.height = `${Math.max(1, Math.ceil(campo.scrollHeight / 32)) * 32}px`;
  }, [titulo]);

  useEffect(() => {
    onSujo?.(sujo);
  }, [sujo, onSujo]);

  useEffect(() => () => onSujo?.(false), [onSujo]);

  // Rascunho: grava pouco depois de cada tecla; ao sair da página (ou esconder a aba) grava na hora; ao desmontar também.
  const timer = useRef<number | undefined>(undefined);
  function gravarAgora() {
    window.clearTimeout(timer.current);
    const { titulo: t, corpo: c, sujo: s } = atual.current;
    gravarRef.current?.(s ? { titulo: t, corpo: c } : null);
  }
  useEffect(() => {
    if (!sujo && !recuperado) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(gravarAgora, ESPERA_RASCUNHO_MS);
  }, [titulo, corpo]);
  useEffect(() => {
    // Esconder a aba grava; sair da página (pagehide) grava sempre.
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') gravarAgora();
    };
    const aoSair = () => gravarAgora();
    document.addEventListener('visibilitychange', aoEsconder);
    window.addEventListener('pagehide', aoSair);
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder);
      window.removeEventListener('pagehide', aoSair);
      gravarAgora();
      window.clearTimeout(timer.current);
    };
    // Só na montagem e na desmontagem: as gravações de cada tecla estão no efeito acima.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cópia antiga: se a nota muda em outro aparelho, o texto novo entra quando ainda não foi digitado;
  // se já foi, o texto digitado fica e o aviso diz que a nota mudou.
  const anterior = useRef(base);
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = base;
    if (antes.titulo === base.titulo && antes.corpo === base.corpo) return;
    if (inicial === undefined) return;
    const digitou = atual.current.titulo !== antes.titulo || atual.current.corpo !== antes.corpo;
    if (!digitou) {
      setTitulo(base.titulo);
      setCorpo(base.corpo);
    } else {
      setAviso('mudou');
    }
    // Só quando o texto salvo chega do servidor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base.titulo, base.corpo]);

  // Foco no título ao abrir. No celular e no tablet de uma coluna, a tela rola para o topo da folha.
  useEffect(() => {
    campoTitulo.current?.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 1023px)').matches) raiz.current?.scrollIntoView({ block: 'start' });
  }, []);

  function aoTeclar(evento: KeyboardEvent<HTMLFormElement>) {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      onCancelar();
    }
  }

  /** Enter no título leva o foco ao corpo (o título não tem quebra de linha). */
  function aoTeclarTitulo(evento: KeyboardEvent<HTMLTextAreaElement>) {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      campoCorpo.current?.focus();
    }
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!valido || salvando) return;
    setSalvando(true);
    setErro(null);
    try {
      await onSalvar({ titulo: titulo.trim(), corpo: corpo.trim() });
    } catch (falha) {
      // Nunca descarta o texto: a folha continua aberta com a mensagem.
      setErro(falha instanceof ApiError ? mensagemParaUsuario(falha) : falha instanceof Error ? falha.message : 'Não foi possível salvar. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  function comecarEmBranco() {
    setTitulo(base.titulo);
    setCorpo(base.corpo);
    setAviso(null);
    gravarRef.current?.(null);
  }

  const contadorTitulo = contarCaracteres(titulo);
  const contadorCorpo = contarCaracteres(corpo);

  return (
    <form ref={raiz} className="diario-editor caderno-virar" onSubmit={enviar} onKeyDown={aoTeclar}>
      <div className="diario-folha diario-folha--nota diario-folha--escrita">
        <p className="diario-folha__data">{dataTexto}</p>
        {aviso === 'recuperado' && (
          <div className="diario-aviso" role="status">
            <p>Recuperamos o que você estava escrevendo.</p>
            <div className="diario-acoes">
              <button type="button" className="diario-botao" onClick={() => setAviso(null)}>
                Usar o texto salvo
              </button>
              <button type="button" className="diario-botao" onClick={comecarEmBranco}>
                Começar em branco
              </button>
            </div>
          </div>
        )}
        {aviso === 'mudou' && (
          <div className="diario-aviso" role="status">
            <p>Esta nota mudou em outro aparelho. Seu texto continua aqui; salve para substituir ou cancele para ver a versão nova.</p>
            <div className="diario-acoes">
              <button type="button" className="diario-botao" onClick={() => setAviso(null)}>
                Entendi
              </button>
            </div>
          </div>
        )}
        <label className="sr-only" htmlFor={`${idBase}-titulo`}>
          Título da nota
        </label>
        <textarea
          ref={campoTitulo}
          id={`${idBase}-titulo`}
          className="diario-editor__titulo"
          rows={1}
          placeholder="Título"
          value={titulo}
          onKeyDown={aoTeclarTitulo}
          onChange={(evento) => setTitulo(limitarCaracteres(evento.target.value, LIMITE_TITULO_NOTA))}
          aria-describedby={contadorTitulo >= LIMITE_TITULO_NOTA * FRACAO_CONTADOR ? `${idBase}-contador-titulo` : undefined}
        />
        <label className="sr-only" htmlFor={`${idBase}-corpo`}>
          Texto da nota
        </label>
        <textarea
          ref={campoCorpo}
          id={`${idBase}-corpo`}
          className="diario-editor__corpo"
          placeholder="Escreva sobre o seu dia…"
          value={corpo}
          onChange={(evento) => setCorpo(limitarCaracteres(evento.target.value, LIMITE_CORPO_NOTA))}
          aria-describedby={contadorCorpo >= LIMITE_CORPO_NOTA * FRACAO_CONTADOR ? `${idBase}-contador-corpo` : undefined}
        />
      </div>

      <div className="diario-editor__rodape">
        <div className="diario-editor__avisos">
          {contadorTitulo >= LIMITE_TITULO_NOTA * FRACAO_CONTADOR && (
            <p id={`${idBase}-contador-titulo`} className="diario-contador">
              Título: {contadorTitulo} de {LIMITE_TITULO_NOTA}
            </p>
          )}
          {contadorCorpo >= LIMITE_CORPO_NOTA * FRACAO_CONTADOR && (
            <p id={`${idBase}-contador-corpo`} className="diario-contador">
              Texto: {contadorCorpo} de {LIMITE_CORPO_NOTA}
            </p>
          )}
          {!valido && <p className="diario-editor__dica">Para salvar, escreva um título e o texto da nota.</p>}
        </div>
        {erro && (
          <p className="diario-editor__erro" role="alert">
            {erro}
          </p>
        )}
        <div className="diario-acoes">
          <button type="button" className="diario-botao" onClick={onCancelar}>
            Cancelar
          </button>
          <button type="submit" className="diario-botao diario-botao--principal" disabled={!valido || salvando}>
            Salvar nota
          </button>
        </div>
      </div>
    </form>
  );
}
