import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../api/client';
import { EditorDiario } from '../../components/caderno/diario/EditorDiario';
import { LeituraDiario } from '../../components/caderno/diario/LeituraDiario';
import { notaDaApi } from '../../components/caderno/diario/mapeamento';
import {
  apagarRascunhoDiario,
  encerrarRascunhoDiario,
  gravarRascunhoDiario,
  lerRascunhoDiario,
  reabrirRascunhoDiario,
  type AlvoRascunho,
} from '../../components/caderno/diario/rascunho';
import { mensagemParaUsuario } from '../../lib/apiErrors';
import { dataPorExtenso } from '../../lib/calendario';
import { useAuth } from '../auth/AuthContext';
import { dataDeChave } from './periodos';
import type { DiarioCompleto } from '../../api/types';
import type { EscritasDiario } from './dados/useDiario';
import { useDiarioNota } from './dados/useDiario';

/** O que a folha mostra: escrever nota nova no dia, ler uma nota ou editá-la. */
export type ModoFolha = { tipo: 'nova'; chave: string } | { tipo: 'ler'; id: number } | { tipo: 'editar'; id: number };

/** Alvo do rascunho de uma folha (ler não tem rascunho). */
export function alvoDoModo(modo: ModoFolha): AlvoRascunho | null {
  if (modo.tipo === 'nova') return { tipo: 'nova', chave: modo.chave };
  if (modo.tipo === 'editar') return { tipo: 'editar', id: modo.id };
  return null;
}

export interface FolhaDiarioProps {
  modo: ModoFolha;
  /** "Voltar" no caderno; "Voltar às notas" na lista. */
  rotuloVoltar: string;
  escritas: EscritasDiario;
  /** Texto ainda não salvo (true) ou salvo/vazio (false). */
  onSujo: (sujo: boolean) => void;
  /** Troca de modo, ou fecha a folha (null). Quem chama confirma o descarte antes, se houver texto não salvo. */
  onMudar: (modo: ModoFolha | null) => void;
  /** Link extra na leitura (ex.: "Ver o dia" nas Notas), recebe o dia AAAA-MM-DD da nota. */
  linkDoDia?: (data: string) => ReactNode;
}

/** Texto de erro de uma escrita. A folha mantém o que foi digitado. */
function mensagemDeEscrita(falha: unknown): string {
  if (falha instanceof ApiError && falha.status === 404) {
    return 'Esta nota não existe mais (pode ter sido apagada em outro aparelho). O texto continua aqui: copie o que precisar.';
  }
  if (falha instanceof ApiError) return mensagemParaUsuario(falha);
  return 'Não foi possível salvar agora. Tente de novo.';
}

/** Folha de escrita, leitura ou edição de uma nota (ocupa a página da direita, ou a lista inteira nas Notas). */
export function FolhaDiario({ modo, rotuloVoltar, escritas, onSujo, onMudar, linkDoDia }: FolhaDiarioProps) {
  if (modo.tipo === 'nova') {
    return <FolhaNova chave={modo.chave} escritas={escritas} onSujo={onSujo} onMudar={onMudar} />;
  }
  return <FolhaDeNota key={`${modo.tipo}-${modo.id}`} id={modo.id} editar={modo.tipo === 'editar'} rotuloVoltar={rotuloVoltar} escritas={escritas} onSujo={onSujo} onMudar={onMudar} linkDoDia={linkDoDia} />;
}

/** Rascunho guardado da conta para este alvo, pronto para a folha (ou undefined). */
function useRascunhoDoAlvo(alvo: AlvoRascunho) {
  const { user } = useAuth();
  const usuarioId = user?.id ?? null;
  const [recuperado] = useState(() => (usuarioId === null ? null : lerRascunhoDiario(usuarioId, alvo)));
  // Abrir a nota de novo volta a aceitar gravações dela nesta página.
  const chave = alvo.tipo === 'nova' ? alvo.chave : alvo.id;
  useEffect(() => {
    if (usuarioId !== null) reabrirRascunhoDiario(usuarioId, alvo);
    // Só ao abrir: o alvo é fixo para esta folha.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuarioId, chave]);
  return { usuarioId, recuperado };
}

/** Grava o rascunho da folha (vazio apaga). Sem conta na tela, não grava. */
function rascunhoDaFolha(usuarioId: number | null, alvo: AlvoRascunho) {
  return (dados: { titulo: string; corpo: string } | null) => {
    if (usuarioId === null) return;
    if (dados) gravarRascunhoDiario(usuarioId, alvo, dados);
    else apagarRascunhoDiario(usuarioId, alvo);
  };
}

function FolhaNova({ chave, escritas, onSujo, onMudar }: Pick<FolhaDiarioProps, 'escritas' | 'onSujo' | 'onMudar'> & { chave: string }) {
  const alvo: AlvoRascunho = { tipo: 'nova', chave };
  const { usuarioId, recuperado } = useRascunhoDoAlvo(alvo);
  return (
    <EditorDiario
      key={`nova-${chave}`}
      dataTexto={dataPorExtenso(dataDeChave(chave))}
      recuperado={recuperado ?? undefined}
      onRascunho={rascunhoDaFolha(usuarioId, alvo)}
      onSalvar={async (dados) => {
        try {
          await escritas.criar({ date: chave, title: dados.titulo, body: dados.corpo });
        } catch (falha) {
          throw new Error(mensagemDeEscrita(falha));
        }
        if (usuarioId !== null) encerrarRascunhoDiario(usuarioId, alvo);
        onSujo(false);
        onMudar(null);
      }}
      onCancelar={() => onMudar(null)}
      onSujo={onSujo}
    />
  );
}

interface FolhaDeNotaProps extends Pick<FolhaDiarioProps, 'rotuloVoltar' | 'escritas' | 'onSujo' | 'onMudar' | 'linkDoDia'> {
  id: number;
  editar: boolean;
}

function FolhaDeNota({ id, editar, rotuloVoltar, escritas, onSujo, onMudar, linkDoDia }: FolhaDeNotaProps) {
  const alvo: AlvoRascunho = { tipo: 'editar', id };
  const { nota, erroCru, erro, recarregar } = useDiarioNota(id);
  const { usuarioId, recuperado } = useRascunhoDoAlvo(alvo);
  const [aviso, setAviso] = useState<string | null>(null);
  // Última versão lida: se uma releitura falhar com a nota já aberta, o editor continua com o texto.
  const ultima = useRef<DiarioCompleto | undefined>(undefined);
  if (nota) ultima.current = nota;
  const naoExiste = erroCru instanceof ApiError && erroCru.status === 404;
  const base = nota ?? (editar ? ultima.current : undefined);

  // Editando: a nota segue na tela mesmo se sumiu em outro aparelho; o aviso diz isso e o texto não se perde.
  if (editar && base) {
    return (
      <EditorDiario
        key={`editar-${id}`}
        dataTexto={dataPorExtenso(dataDeChave(base.date))}
        inicial={{ titulo: base.title, corpo: base.body }}
        recuperado={recuperado ?? undefined}
        onRascunho={rascunhoDaFolha(usuarioId, alvo)}
        onSalvar={async (dados) => {
          try {
            await escritas.editar(id, { title: dados.titulo, body: dados.corpo }, base.date);
          } catch (falha) {
            throw new Error(mensagemDeEscrita(falha));
          }
          if (usuarioId !== null) encerrarRascunhoDiario(usuarioId, alvo);
          onSujo(false);
          onMudar({ tipo: 'ler', id });
        }}
        onCancelar={() => onMudar({ tipo: 'ler', id })}
        onSujo={onSujo}
      />
    );
  }

  if (naoExiste) {
    return (
      <div className="diario-folha diario-folha--nota diario-aviso-folha">
        <p role="alert" className="diario-editor__erro">
          Esta nota não existe mais. Ela pode ter sido apagada em outro aparelho.
        </p>
        <div className="diario-acoes">
          <button type="button" className="diario-botao diario-botao--principal" onClick={() => onMudar(null)}>
            {rotuloVoltar}
          </button>
        </div>
      </div>
    );
  }

  if (!base) {
    if (erro) {
      return (
        <div className="caderno__estado caderno__estado--erro" role="alert">
          <p>{erro}</p>
          <div className="diario-acoes">
            <button type="button" className="botao-tentar" onClick={() => void recarregar()}>
              Tentar de novo
            </button>
            <button type="button" className="diario-botao" onClick={() => onMudar(null)}>
              {rotuloVoltar}
            </button>
          </div>
        </div>
      );
    }
    return (
      <p className="caderno__estado" aria-live="polite">
        Carregando…
      </p>
    );
  }

  const completa = notaDaApi(base);
  const dataTexto = dataPorExtenso(dataDeChave(base.date));

  return (
    <>
      {aviso && (
        <p role="alert" className="diario-editor__erro">
          {aviso}
        </p>
      )}
      <LeituraDiario
        nota={completa}
        dataTexto={dataTexto}
        rotuloVoltar={rotuloVoltar}
        onVoltar={() => onMudar(null)}
        acaoExtra={linkDoDia?.(base.date)}
        onEditar={() => onMudar({ tipo: 'editar', id })}
        onExcluir={async () => {
          try {
            await escritas.excluir(id, base.date);
            if (usuarioId !== null) encerrarRascunhoDiario(usuarioId, alvo);
            onMudar(null);
          } catch (falha) {
            setAviso(mensagemDeEscrita(falha));
          }
        }}
      />
    </>
  );
}
