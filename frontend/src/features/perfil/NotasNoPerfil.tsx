import { Link } from 'react-router-dom';
import { useDiarioTodas } from '../caderno/dados/useDiario';
import '../../components/caderno/diario/diario.css';

/** Cartão "Notas" do Perfil: quantas notas há e o link para a lista. */
export function NotasNoPerfil() {
  const todas = useDiarioTodas();
  const total = todas.itens?.length;
  let texto: string;
  if (todas.erro && todas.itens === undefined) texto = 'Não deu para contar as notas agora.';
  else if (total === undefined) texto = 'Carregando…';
  else if (total === 0) texto = 'Nenhuma nota ainda.';
  else texto = total === 1 ? '1 nota no seu diário.' : `${total} notas no seu diário.`;

  return (
    <section className="papel folha" aria-labelledby="notas-titulo">
      <h2 id="notas-titulo" className="titulo-secao titulo-secao--menor">
        Notas
      </h2>
      <p className="texto-suave">{texto}</p>
      <Link to="/notas" className="diario-botao diario-botao--principal">
        Ver as notas
      </Link>
    </section>
  );
}
