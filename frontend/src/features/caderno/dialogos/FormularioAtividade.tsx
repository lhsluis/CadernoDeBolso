import { useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '../../../api/client';
import { pushApi } from '../../../api/push';
import type { AtividadeCorpo, Categoria } from '../../../api/types';
import { PopoverCor } from '../../../components/cor/PopoverCor';
import { CORES_PRONTAS } from '../../../components/cor/paleta';
import { Dialogo } from '../../../components/caderno/Dialogo';
import { Adesivo } from '../../../components/caderno/adesivos/Adesivo';
import { SeletorAdesivo } from '../../../components/caderno/adesivos/SeletorAdesivo';
import { limitarCaracteres } from '../../../lib/textoCaracteres';
import { lembretesEscolhidos, opcoesParaAtividade, valorCompativel } from '../../lembretes/opcoes';
import { erroDoCampo, mensagemParaUsuario } from '../../../lib/apiErrors';
import {
  corpoDoRascunho,
  rascunhoDeAtividade,
  rascunhoNovo,
  type CampoRascunho,
  type ErrosRascunho,
  type RascunhoAtividade,
} from '../dados/rascunhoAtividade';
import { camposVisiveis, campoDoServidor, errosDoModo, FREQUENCIAS, type ModoEdicao } from './regrasFormulario';
import './Dialogos.css';

const COR_PADRAO_SEM_CATEGORIA = '#a9c5a0';
const DIAS_CURTOS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;
const NOMES_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;
const UNIDADE_INTERVALO = { daily: 'dias', weekly: 'semanas', monthly: 'meses', yearly: 'anos' } as const;

export interface FormularioAtividadeProps {
  modo: ModoEdicao;
  /** Dia sugerido para uma atividade nova. */
  dataInicial: string;
  categorias: Categoria[];
  /** Cores salvas pelo usuário. */
  cores: string[];
  onSalvarCor: (cor: string) => Promise<void>;
  onRemoverCor: (cor: string) => Promise<void>;
  /** Envia o corpo completo. Lança erro se o servidor recusar; o texto digitado continua na tela. */
  /** Os lembretes (até dois, já compatíveis com o horário) vêm junto; undefined quando a função está desligada. */
  onGuardar: (corpo: AtividadeCorpo, lembretes?: string[]) => Promise<void>;
  onFechar: () => void;
  /** Chegou um lembrete com o formulário aberto: aviso discreto, sem fechar o formulário. */
  avisoLembrete?: { aoAbrir: () => void };
}

function rascunhoInicial(modo: ModoEdicao, dataInicial: string): RascunhoAtividade {
  if (modo.tipo === 'nova') return rascunhoNovo(dataInicial);
  if (modo.tipo === 'serie') return rascunhoDeAtividade(modo.serie);
  return rascunhoDeAtividade(modo.item);
}

function tituloDoFormulario(modo: ModoEdicao): string {
  if (modo.tipo === 'nova') return 'Nova atividade';
  if (modo.tipo === 'serie') return modo.serie.occurrence_date === null && modo.serie.recurrence === null ? 'Editar atividade' : 'Editar a série';
  return 'Editar esta ocorrência';
}

/**
 * Formulário de atividade com todos os campos. Erros aparecem junto ao campo (validação local e
 * campos que o servidor devolve). Numa ocorrência só, categoria, repetição e período não aparecem.
 */
export function FormularioAtividade({
  modo,
  dataInicial,
  categorias,
  cores,
  onSalvarCor,
  onRemoverCor,
  onGuardar,
  onFechar,
  avisoLembrete,
}: FormularioAtividadeProps) {
  const idBase = useId();
  const [r, setR] = useState<RascunhoAtividade>(() => rascunhoInicial(modo, dataInicial));
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [errosServidor, setErrosServidor] = useState<ErrosRascunho>({});
  const [escolhendoAdesivo, setEscolhendoAdesivo] = useState(false);
  // Lembretes por push: só aparecem se o servidor tem a função ligada. Série e ocorrência usam a mesma série.
  const idAtividade = modo.tipo === 'nova' ? null : modo.tipo === 'serie' ? modo.serie.id : modo.item.id;
  const [lembretesAtivos, setLembretesAtivos] = useState(false);
  const [avisos, setAvisos] = useState<string[]>(['', '']);
  const visiveis = camposVisiveis(modo);
  const temHorario = r.horaInicio.trim() !== '';
  const avisosEfetivos = avisos.map((valor) => valorCompativel(valor, temHorario));
  const erros: ErrosRascunho = { ...(tentou ? errosDoModo(r, modo) : {}), ...errosServidor };

  useEffect(() => {
    let cancelado = false;
    pushApi
      .configuracao()
      .then(async (cfg) => {
        if (cancelado || !cfg.lembretes_enabled) return;
        setLembretesAtivos(true);
        if (idAtividade !== null) {
          const { leads } = await pushApi.lembretesDaAtividade(idAtividade);
          if (!cancelado) setAvisos([leads[0] ?? '', leads[1] ?? '']);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [idAtividade]);

  const escolherAviso = (indice: number, valor: string) => {
    setAvisos((anteriores) => {
      const novo = [...anteriores];
      novo[indice] = valor;
      if (indice === 0 && valor === '') novo[1] = '';
      return novo;
    });
  };

  const atualizar = (parcial: Partial<RascunhoAtividade>) => {
    setR((anterior) => ({ ...anterior, ...parcial }));
    setErrosServidor({});
  };

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setTentou(true);
    setErroGeral(null);
    setErrosServidor({});
    if (Object.keys(errosDoModo(r, modo)).length > 0) return;

    setEnviando(true);
    try {
      await onGuardar(corpoDoRascunho(r), lembretesAtivos ? lembretesEscolhidos(avisosEfetivos) : undefined);
    } catch (falha) {
      setEnviando(false);
      setErroGeral(mensagemParaUsuario(falha));
      if (falha instanceof ApiError) {
        const porCampo: ErrosRascunho = {};
        for (const campo of Object.keys(falha.fields)) {
          const destino = campoDoServidor(campo);
          const texto = erroDoCampo(falha, campo);
          if (destino && texto) porCampo[destino] = texto;
        }
        setErrosServidor(porCampo);
      }
    }
  }

  async function salvarCor(cor: string) {
    setErroGeral(null);
    try {
      await onSalvarCor(cor);
    } catch (falha) {
      setErroGeral(mensagemParaUsuario(falha));
    }
  }

  const campo = (nome: CampoRascunho) => (erros[nome] ? { 'aria-invalid': true, 'aria-describedby': `${idBase}-${nome}-erro` } : {});
  const erroDo = (nome: CampoRascunho) =>
    erros[nome] ? (
      <p className="nova__erro-campo" id={`${idBase}-${nome}-erro`}>
        {erros[nome]}
      </p>
    ) : null;

  const corEfetiva = r.cor ?? COR_PADRAO_SEM_CATEGORIA;
  const ehOcorrencia = modo.tipo === 'ocorrencia';
  const textoHerdar = ehOcorrencia ? 'Cor da série' : 'Cor da categoria';
  const repete = r.repeticao !== 'nenhuma';

  return (
    <Dialogo rotulo={tituloDoFormulario(modo)} onFechar={onFechar}>
      <form className="nova nova--atividade" aria-labelledby={`${idBase}-titulo`} onSubmit={(e) => void enviar(e)} noValidate>
        <header className="nova__cabecalho">
          <h2 id={`${idBase}-titulo`} className="nova__titulo">
            {tituloDoFormulario(modo)}
          </h2>
          <button type="button" className="nova__fechar" onClick={onFechar} disabled={enviando}>
            Fechar
          </button>
        </header>

        {avisoLembrete && (
          <div className="lembrete-pendente" role="status">
            <span>Chegou um lembrete. O que você escreveu continua aqui.</span>{' '}
            <button type="button" className="nova__secundario" onClick={avisoLembrete.aoAbrir}>
              Abrir lembrete
            </button>
          </div>
        )}
        <div className="nova__campos">
          <label className="nova__campo nova__campo--largo">
            <span>Título</span>
            <input
              className="nova__input"
              type="text"
              value={r.titulo}
              autoFocus
              onChange={(e) => atualizar({ titulo: limitarCaracteres(e.target.value, 120) })}
              {...campo('title')}
            />
            {erroDo('title')}
          </label>

          <label className="nova__campo">
            <span>Data</span>
            <input className="nova__input" type="date" value={r.data} onChange={(e) => atualizar({ data: e.target.value })} {...campo('date')} />
            {erroDo('date')}
          </label>

          {visiveis.periodo && !repete && (
            <label className="nova__campo">
              <span>Termina em (opcional)</span>
              <input className="nova__input" type="date" value={r.dataFim} onChange={(e) => atualizar({ dataFim: e.target.value })} {...campo('end_date')} />
              {erroDo('end_date')}
            </label>
          )}

          <label className="nova__campo">
            <span>Hora de início</span>
            <input className="nova__input" type="time" value={r.horaInicio} onChange={(e) => atualizar({ horaInicio: e.target.value })} {...campo('start_time')} />
            {erroDo('start_time')}
          </label>

          <label className="nova__campo">
            <span>Hora de fim</span>
            <input className="nova__input" type="time" value={r.horaFim} onChange={(e) => atualizar({ horaFim: e.target.value })} {...campo('end_time')} />
            {erroDo('end_time')}
          </label>

          {visiveis.categoria && (
            <label className="nova__campo">
              <span>Categoria</span>
              <select
                className="nova__input"
                value={r.categoriaId === null ? '' : String(r.categoriaId)}
                onChange={(e) => atualizar({ categoriaId: e.target.value === '' ? null : Number(e.target.value) })}
              >
                <option value="">Sem categoria</option>
                {categorias.map((categoria) => (
                  <option key={categoria.id} value={categoria.id}>
                    {categoria.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {visiveis.repeticao && (
            <label className="nova__campo">
              <span>Repetição</span>
              <select
                className="nova__input"
                value={r.repeticao}
                onChange={(e) => atualizar({ repeticao: e.target.value as RascunhoAtividade['repeticao'] })}
              >
                {FREQUENCIAS.map((item) => (
                  <option key={item.valor} value={item.valor}>
                    {item.rotulo}
                  </option>
                ))}
              </select>
            </label>
          )}

          {visiveis.repeticao && repete && (
            <>
              <label className="nova__campo">
                <span>A cada</span>
                <span className="intervalo-campo">
                  <input
                    className="nova__input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={52}
                    value={r.intervalo}
                    onChange={(e) => atualizar({ intervalo: e.target.value })}
                    {...campo('interval')}
                  />
                  <span>{UNIDADE_INTERVALO[r.repeticao as keyof typeof UNIDADE_INTERVALO]}</span>
                </span>
                {erroDo('interval')}
              </label>

              {r.repeticao === 'weekly' && (
                <fieldset className="nova__campo nova__campo--largo dias-semana">
                  <legend>Dias da semana (vazio = o dia da data)</legend>
                  <div className="dias-semana__lista">
                    {DIAS_CURTOS.map((letra, dia) => (
                      <button
                        key={dia}
                        type="button"
                        className="dias-semana__dia"
                        aria-label={NOMES_DIAS[dia]}
                        aria-pressed={r.diasSemana.includes(dia)}
                        onClick={() =>
                          atualizar({
                            diasSemana: r.diasSemana.includes(dia) ? r.diasSemana.filter((d) => d !== dia) : [...r.diasSemana, dia],
                          })
                        }
                      >
                        {letra}
                      </button>
                    ))}
                  </div>
                  {erroDo('weekdays')}
                </fieldset>
              )}

              <label className="nova__campo">
                <span>Até (opcional)</span>
                <input className="nova__input" type="date" value={r.ate} onChange={(e) => atualizar({ ate: e.target.value })} {...campo('until')} />
                {erroDo('until')}
              </label>
            </>
          )}

          <fieldset className="nova__campo nova__campo--largo cores-form">
            <legend>Cor</legend>
            <button
              type="button"
              className="cores-form__herdar"
              aria-pressed={r.cor === null}
              onClick={() => atualizar({ cor: null })}
            >
              {textoHerdar}
            </button>

            <div className="cores-form__amostras" role="group" aria-label="Cores prontas">
              {CORES_PRONTAS.map((cor) => (
                <button
                  key={cor.hex}
                  type="button"
                  className="cores-form__amostra"
                  style={{ backgroundColor: cor.hex }}
                  aria-label={cor.nome}
                  aria-pressed={r.cor?.toLowerCase() === cor.hex}
                  onClick={() => atualizar({ cor: cor.hex })}
                />
              ))}
            </div>

            {cores.length > 0 && (
              <div className="cores-form__amostras" role="group" aria-label="Minhas cores">
                {cores.map((hex) => (
                  <span key={hex} className="cores-form__salva">
                    <button
                      type="button"
                      className="cores-form__amostra"
                      style={{ backgroundColor: hex }}
                      aria-label={`Minha cor ${hex}`}
                      aria-pressed={r.cor?.toLowerCase() === hex}
                      onClick={() => atualizar({ cor: hex })}
                    />
                    <button
                      type="button"
                      className="cores-form__remover"
                      aria-label={`Remover ${hex} das minhas cores`}
                      onClick={() => void onRemoverCor(hex).catch((falha: unknown) => setErroGeral(mensagemParaUsuario(falha)))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="cores-form__acoes">
              <PopoverCor
                nomeTarefa={r.titulo.trim() || 'atividade'}
                value={corEfetiva}
                onChange={(hex) => atualizar({ cor: hex })}
                minhasCores={cores}
                onSalvarCor={(hex) => void salvarCor(hex)}
                onRemoverCor={(hex) => void onRemoverCor(hex).catch((falha: unknown) => setErroGeral(mensagemParaUsuario(falha)))}
              />
              <span>Outra cor</span>
              {r.cor !== null && !cores.includes(r.cor.toLowerCase()) && cores.length < 24 && (
                <button type="button" className="cores-form__guardar" onClick={() => void salvarCor(r.cor as string)}>
                  Guardar esta cor
                </button>
              )}
            </div>
            {erroDo('color')}
          </fieldset>

          <fieldset className="nova__campo nova__campo--largo adesivo-form">
            <legend>Adesivo</legend>
            <div className="adesivo-form__linha">
              {r.adesivo ? (
                <span className="adesivo-form__amostra">
                  <Adesivo emoji={r.adesivo} tamanho="grande" chave={idBase} />
                </span>
              ) : (
                <span className="adesivo-form__vazio">Nenhum adesivo</span>
              )}
              <button type="button" className="nova__secundario" aria-expanded={escolhendoAdesivo} onClick={() => setEscolhendoAdesivo((aberto) => !aberto)}>
                {r.adesivo ? 'Trocar adesivo' : 'Escolher adesivo'}
              </button>
              {r.adesivo && (
                <button type="button" className="nova__secundario" onClick={() => atualizar({ adesivo: null })}>
                  {ehOcorrencia ? 'Usar o da série' : 'Tirar adesivo'}
                </button>
              )}
            </div>
            {escolhendoAdesivo && (
              <SeletorAdesivo
                onEscolher={(emoji) => {
                  atualizar({ adesivo: emoji });
                  setEscolhendoAdesivo(false);
                }}
                onFechar={() => setEscolhendoAdesivo(false)}
              />
            )}
            {erroDo('sticker')}
          </fieldset>

          {lembretesAtivos && (
            <fieldset className="nova__campo nova__campo--largo adesivo-form">
              <legend>Lembrar</legend>
              <div className="adesivo-form__linha">
                <label className="lembretes-form__campo">
                  <span>Primeiro aviso</span>
                  <select className="nova__input" value={avisosEfetivos[0]} onChange={(e) => escolherAviso(0, e.target.value)}>
                    {opcoesParaAtividade(temHorario).map((opcao) => (
                      <option key={opcao.valor} value={opcao.valor}>
                        {opcao.rotulo}
                      </option>
                    ))}
                  </select>
                </label>
                {avisosEfetivos[0] !== '' && (
                  <label className="lembretes-form__campo">
                    <span>Segundo aviso</span>
                    <select className="nova__input" value={avisosEfetivos[1]} onChange={(e) => escolherAviso(1, e.target.value)}>
                      {opcoesParaAtividade(temHorario).map((opcao) => (
                        <option key={opcao.valor} value={opcao.valor}>
                          {opcao.rotulo}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {(ehOcorrencia || repete) && (
                <p className="texto-suave">{ehOcorrencia ? 'Vale para a série inteira.' : 'Vale para cada ocorrência da série.'}</p>
              )}
            </fieldset>
          )}

          <label className="nova__campo nova__campo--largo">
            <span>Observação</span>
            <textarea
              className="nova__input nova__texto"
              rows={3}
              value={r.nota}
              onChange={(e) => atualizar({ nota: limitarCaracteres(e.target.value, 2000) })}
              {...campo('note')}
            />
            {erroDo('note')}
          </label>
        </div>

        {erroGeral && (
          <p className="nova__erro" role="alert">
            {erroGeral}
          </p>
        )}

        <footer className="nova__acoes">
          <button type="button" className="nova__secundario" onClick={onFechar} disabled={enviando}>
            Cancelar
          </button>
          <button type="submit" className="nova__principal" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar'}
          </button>
        </footer>
      </form>
    </Dialogo>
  );
}
