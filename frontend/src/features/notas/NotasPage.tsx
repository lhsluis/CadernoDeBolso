import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { encerrarRascunhoDiario } from '../../components/caderno/diario/rascunho';
import { Link, useSearchParams } from 'react-router-dom';
import { ListaDiario } from '../../components/caderno/diario/ListaDiario';
import { resumoDaApi } from '../../components/caderno/diario/mapeamento';
import { alvoDoModo, FolhaDiario, type ModoFolha } from '../caderno/FolhaDiario';
import { useDescarteDiario } from '../caderno/useDescarteDiario';
import { useDiarioTodas, useEscritasDiario } from '../caderno/dados/useDiario';
import { useUltimo } from '../caderno/useUltimo';
import '../../components/caderno/diario/diario.css';

/** Número da página na URL (?pagina=, a partir de 1). Qualquer valor inválido vira a primeira. */
function paginaDaUrl(texto: string | null): number {
  const numero = Number(texto);
  return Number.isInteger(numero) && numero > 0 ? numero : 1;
}

/** Todas as notas do diário, em duas páginas como o caderno. Ler, editar e excluir aqui; o link leva ao dia. */
export function NotasPage() {
  const { user } = useAuth();
  const todas = useDiarioTodas();
  const lidas = useUltimo(todas.itens);
  const escritas = useEscritasDiario();
  const [folha, setFolha] = useState<ModoFolha | null>(null);
  // Descartar fecha a folha e encerra o rascunho da nota aberta.
  const folhaRef = useRef<ModoFolha | null>(null);
  folhaRef.current = folha;
  const { sujo, alterarSujo, guardarDescarte, dialogo } = useDescarteDiario(() => {
    const aberta = folhaRef.current;
    const alvo = aberta ? alvoDoModo(aberta) : null;
    if (alvo && user) encerrarRascunhoDiario(user.id, alvo);
    setFolha(null);
  });
  const [params, setParams] = useSearchParams();
  const notas = (lidas ?? []).map(resumoDaApi);
  const pagina = paginaDaUrl(params.get('pagina'));

  function mudarPagina(primeira: number) {
    // A lista mede a altura; a página na URL é a primeira folha visível, a partir de 1.
    setParams(primeira <= 0 ? {} : { pagina: String(primeira + 1) }, { replace: false });
  }

  function mudarFolha(novo: ModoFolha | null) {
    guardarDescarte(() => setFolha(novo));
  }

  // Altura do cabeçalho do app (muda no celular e ao girar): a tela de Notas ocupa o que sobra.
  const [alturaCabecalho, setAlturaCabecalho] = useState(80);
  useEffect(() => {
    const cabecalho = document.querySelector<HTMLElement>('.cabecalho');
    if (!cabecalho) return;
    const observador = new ResizeObserver(() => setAlturaCabecalho(cabecalho.offsetHeight));
    observador.observe(cabecalho);
    setAlturaCabecalho(cabecalho.offsetHeight);
    return () => observador.disconnect();
  }, []);

  const erroLista = todas.erro && lidas === undefined ? todas.erro : null;
  let conteudo: ReactNode;  // Lista (com a folha aberta no lugar da página da direita)
  if (erroLista) {
    conteudo = (
      <div className="caderno__estado caderno__estado--erro" role="alert">
        <p>{erroLista}</p>
        <button type="button" className="botao-tentar" onClick={() => void todas.recarregar()}>
          Tentar de novo
        </button>
      </div>
    );
  } else if (lidas === undefined) {
    conteudo = (
      <p className="caderno__estado" aria-live="polite">
        Carregando…
      </p>
    );
  } else {
    conteudo = (
      <ListaDiario
        notas={notas}
        titulo="h1"
        pagina={pagina - 1}
        onMudarPagina={mudarPagina}
        onAbrirNota={(id) => guardarDescarte(() => setFolha({ tipo: 'ler', id: Number(id) }))}
        folhaAberta={
          folha ? (
            <FolhaDiario
              modo={folha}
              rotuloVoltar="Voltar às notas"
              escritas={escritas}
              onSujo={alterarSujo}
              onMudar={mudarFolha}
              linkDoDia={(data) => (
                <Link className="diario-botao" to={`/?visao=dia&data=${data}`}>
                  Ver o dia
                </Link>
              )}
            />
          ) : undefined
        }
      />
    );
  }

  return (
    <main className="amostra caderno-real notas-real" style={{ '--cabecalho-altura': `${alturaCabecalho}px` } as CSSProperties} data-sujo={sujo ? 'sim' : undefined}>
      <div className="amostra__conteudo">
        <div className="notas-real__barra">
          <Link to="/" className="diario-botao">
            Voltar ao caderno
          </Link>
        </div>
        <div className="amostra__mesa entra notas-real__mesa">{conteudo}</div>
      </div>
      {dialogo}
    </main>
  );
}
