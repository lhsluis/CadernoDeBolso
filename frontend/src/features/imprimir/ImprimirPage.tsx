import { useEffect, useMemo, useRef, useState } from 'react';
import { Botao } from '../../components/ui/Botao';
import { Campo } from '../../components/ui/Campo';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import type { InicioSemana } from '../../lib/calendario';
import { chaveDe, itensPorDia } from '../caderno/periodos';
import { useAtividades } from '../caderno/dados/useAtividades';
import { useNotas } from '../caderno/dados/useNotas';
import { feriadosDoAno, indiceFeriados } from '../feriados/feriados';
import { Folha, type OpcoesImpressao } from './Folhas';
import { ehTipoImpressao, faixaImpressao, ORIENTACAO, ROTULO_TIPO, tituloImpressao, type TipoImpressao } from './imprimir';
import './Impressao.css';

/** Prévia de impressão. "Imprimir" abre a janela do navegador (Salvar como PDF); nada é gerado no servidor. */
export default function ImprimirPage() {
  const { user } = useAuth();
  const [params, definirParams] = useSearchParams();
  const inicio: InicioSemana = user?.week_start === 1 ? 1 : 0;
  const hoje = chaveDe(hojeCivil());

  const tipoParam = params.get('visao');
  const tipo: TipoImpressao = ehTipoImpressao(tipoParam) ? tipoParam : 'mes';
  const dataParam = params.get('data');
  const data = dataParam && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) ? dataParam : hoje;

  const [opcoes, setOpcoes] = useState<OpcoesImpressao>({ observacoes: true, postits: true, branco: false });
  const faixa = useMemo(() => faixaImpressao(tipo, data, inicio), [tipo, data, inicio]);
  const atividades = useAtividades(faixa.from, faixa.to);
  const notas = useNotas(faixa.from, faixa.to);
  const itens = useMemo(() => itensPorDia(atividades.itens ?? [], faixa), [atividades.itens, faixa]);

  // Feriados de todos os anos tocados pelo período (grade do mês pode cair em anos vizinhos).
  const feriados = useMemo(() => {
    const anos = [Number(faixa.from.slice(0, 4)), Number(faixa.to.slice(0, 4))];
    const lista = [];
    for (let ano = anos[0]; ano <= anos[1]; ano++) lista.push(...feriadosDoAno(ano, user?.city ?? null));
    return indiceFeriados(lista);
  }, [faixa, user?.city]);

  const titulo = tituloImpressao(tipo, data, inicio);

  // A prévia mostra a folha com a mesma medida da impressão, reduzida (zoom) para caber na largura da tela.
  const area = useRef<HTMLElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const elemento = area.current;
    if (!elemento) return;
    const medir = () => {
      const natural = tipo === 'dia' ? 186 * 3.78 : 273 * 3.78; // mm para px (96 dpi)
      setEscala(Math.min(1, Math.max(0.3, (elemento.clientWidth - 2) / natural)));
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [tipo]);
  // Acompanha a conexão: sem internet, a folha sai com os dados guardados e a tela avisa.
  const [semInternet, setSemInternet] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  useEffect(() => {
    const aoMudar = () => setSemInternet(navigator.onLine === false);
    window.addEventListener('online', aoMudar);
    window.addEventListener('offline', aoMudar);
    return () => {
      window.removeEventListener('online', aoMudar);
      window.removeEventListener('offline', aoMudar);
    };
  }, []);
  const podeImprimir = typeof window !== 'undefined' && typeof window.print === 'function';

  const mudar = (novo: Partial<{ visao: TipoImpressao; data: string }>) => {
    const proximo = new URLSearchParams(params);
    if (novo.visao) proximo.set('visao', novo.visao);
    if (novo.data) proximo.set('data', novo.data);
    definirParams(proximo, { replace: true });
  };

  return (
    <main className="imprimir">
      <div className="imprimir__controles no-print">
        <Link to={`/?visao=${tipo}&data=${data}`} className="botao botao--papel imprimir__voltar">
          Voltar ao caderno
        </Link>
        <h1>Imprimir</h1>

        <fieldset className="imprimir__opcoes" aria-label="Tipo">
          {(['mes', 'semana', 'dia', 'ano'] as TipoImpressao[]).map((valor) => (
            <Botao key={valor} tom={tipo === valor ? 'primario' : 'papel'} aria-pressed={tipo === valor} onClick={() => mudar({ visao: valor })}>
              {ROTULO_TIPO[valor]} {ORIENTACAO[valor] === 'paisagem' ? '(paisagem)' : '(retrato)'}
            </Botao>
          ))}
        </fieldset>

        <Campo rotulo="Período: escolha um dia dentro dele" type="date" value={data} onChange={(e) => e.target.value && mudar({ data: e.target.value })} />

        <fieldset className="imprimir__opcoes" aria-label="Conteúdo">
          <label>
            <input type="checkbox" checked={opcoes.observacoes} disabled={opcoes.branco} onChange={(e) => setOpcoes({ ...opcoes, observacoes: e.target.checked })} /> Com observações
          </label>
          <label>
            <input type="checkbox" checked={opcoes.postits} disabled={opcoes.branco} onChange={(e) => setOpcoes({ ...opcoes, postits: e.target.checked })} /> Com post-its
          </label>
          <label>
            <input type="checkbox" checked={opcoes.branco} onChange={(e) => setOpcoes({ ...opcoes, branco: e.target.checked })} /> Em branco para preencher à mão
          </label>
        </fieldset>

        {semInternet && <p className="imprimir__aviso" role="status">Você está sem internet: esta cópia usa os dados guardados neste aparelho.</p>}
        {!podeImprimir && (
          <p className="imprimir__aviso" role="status">
            Este navegador não abre a impressão aqui. Use o menu do navegador (Compartilhar ou Mais) e escolha Imprimir ou Salvar como PDF.
          </p>
        )}
        <Botao disabled={!podeImprimir} onClick={() => window.print()}>
          Imprimir ou salvar em PDF
        </Botao>
        <p className="imprimir__dica">
          Na janela de impressão, escolha "Salvar como PDF" como destino. Em "Mais definições", desmarque "Cabeçalhos e rodapés". Se a orientação não sair como indicado, confira em "Layout" (paisagem ou retrato).
        </p>
      </div>

      <section ref={area} className="imprimir__folhas" aria-label="Prévia da impressão">
        {atividades.carregando && atividades.itens === undefined && <p className="no-print">Carregando…</p>}
        {atividades.erro && <p className="no-print">{atividades.erro}</p>}
        <div className="imp__escala" style={{ zoom: escala }}>
          <Folha
            tipo={tipo}
            data={data}
            inicio={inicio}
            titulo={titulo}
            itens={itens}
            notas={notas.itens ?? []}
            feriados={feriados}
            opcoes={opcoes}
          />
        </div>
      </section>
    </main>
  );
}

function hojeCivil() {
  const agora = new Date();
  return { ano: agora.getFullYear(), mes: agora.getMonth(), dia: agora.getDate() };
}

