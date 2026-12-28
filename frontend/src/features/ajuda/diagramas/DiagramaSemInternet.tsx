import type { Item } from '../conteudoAjuda';

function Marca({ tipo }: { tipo: 'sim' | 'nao' }) {
  return (
    <svg className={`sem-internet__marca sem-internet__marca--${tipo}`} viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      {tipo === 'sim' ? (
        <path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      )}
    </svg>
  );
}

/**
 * Sem internet, em duas colunas: o que funciona e o que não funciona. O sinal (check ou x) repete
 * o sentido da coluna, então não depende só da cor. Os textos são os mesmos itens da Ajuda.
 */
export function DiagramaSemInternet({ funciona, nao }: { funciona: Item; nao: Item }) {
  return (
    <div className="sem-internet">
      <div className="sem-internet__coluna sem-internet__coluna--sim">
        <Marca tipo="sim" />
        <dl>
          <dt>{funciona.titulo}</dt>
          <dd>{funciona.texto}</dd>
        </dl>
      </div>
      <div className="sem-internet__coluna sem-internet__coluna--nao">
        <Marca tipo="nao" />
        <dl>
          <dt>{nao.titulo}</dt>
          <dd>{nao.texto}</dd>
        </dl>
      </div>
    </div>
  );
}
