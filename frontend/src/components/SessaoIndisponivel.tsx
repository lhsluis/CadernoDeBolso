import { Aviso } from './ui/Aviso';
import { Botao } from './ui/Botao';
import { useAuth } from '../features/auth/AuthContext';

/** Tela de falha de rede ao consultar a sessão. Não manda ninguém para o login. */
export function SessaoIndisponivel() {
  const { retry } = useAuth();
  return (
    <main className="pagina-central">
      <section className="papel folha-simples" aria-labelledby="sessao-titulo">
        <h1 id="sessao-titulo" className="titulo-secao">Não consegui falar com o servidor</h1>
        <Aviso tom="erro">Verifique sua conexão e tente de novo.</Aviso>
        <Botao onClick={retry}>Tentar de novo</Botao>
      </section>
    </main>
  );
}
