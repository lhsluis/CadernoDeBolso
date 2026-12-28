import type { Item } from '../conteudoAjuda';
import { DiagramaInstalar } from './DiagramaInstalar';
import { DiagramaSemInternet } from './DiagramaSemInternet';

const PREFIXO_OFFLINE = 'Sem internet:';

function Lista({ itens }: { itens: Item[] }) {
  if (itens.length === 0) return null;
  return (
    <dl className="ajuda__itens ajuda__itens--lista">
      {itens.map((item) => (
        <div key={item.titulo} className="ajuda__item">
          <dt>{item.titulo}</dt>
          <dd>{item.texto}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Seção "No celular": as instruções de instalar viram quadros (depois dos três primeiros itens), e os dois
 * itens "Sem internet" viram duas colunas. Os textos são os mesmos itens; nada é reescrito aqui.
 */
export function SecaoCelular({ itens }: { itens: Item[] }) {
  const primeiroOffline = itens.findIndex((item) => item.titulo.startsWith(PREFIXO_OFFLINE));
  const antes = primeiroOffline === -1 ? itens : itens.slice(0, primeiroOffline);
  const offline = primeiroOffline === -1 ? [] : itens.filter((item) => item.titulo.startsWith(PREFIXO_OFFLINE));
  const depois = itens.filter((item) => !antes.includes(item) && !offline.includes(item));
  const funciona = offline.find((item) => item.titulo.endsWith('o que funciona'));
  const naoFunciona = offline.find((item) => item.titulo.endsWith('o que não funciona'));

  return (
    <>
      <Lista itens={antes} />
      <DiagramaInstalar />
      {funciona && naoFunciona && <DiagramaSemInternet funciona={funciona} nao={naoFunciona} />}
      <Lista itens={depois} />
    </>
  );
}
