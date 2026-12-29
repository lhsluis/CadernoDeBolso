import { useCallback, useEffect, useState } from 'react';
import { invitesApi } from '../../api/invites';
import type { Invite, InviteStatus, InviteUsuario } from '../../api/types';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { Dialogo } from '../../components/ui/Dialogo';
import { mensagemErro } from '../../lib/apiErrors';
import { copiarTexto } from '../../lib/clipboard';
import { formatInviteCode } from '../../lib/inviteCode';
import { useAuth } from '../auth/AuthContext';
import { RedefinirSenha } from './RedefinirSenha';

const MINUTOS_DE_UM_DIA = 1440;
const MINUTOS_DE_SETE_DIAS = 10080;
const TEMPO_DE_COPIA_MS = 2000;

const STATUS_TEXTO: Record<InviteStatus, string> = {
  pending: 'Pendente',
  used: 'Usado',
  expired: 'Expirado',
  revoked: 'Revogado',
};

function dataCurta(iso: string | null): string {
  if (!iso) return '—';
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '—';
  return data.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function nomeCompleto(usuario: InviteUsuario): string {
  return [usuario.first_name, usuario.last_name].filter(Boolean).join(' ');
}

/** Link de cadastro com o código no fragmento (não vai aos logs do servidor). */
function linkDeCadastro(codigo: string): string {
  return `${window.location.origin}/cadastro#convite=${codigo}`;
}

/** Convites: gerar (1 ou 7 dias), copiar, listar com status e revogar. Só admin. */
export function ConvitesPage() {
  const { user } = useAuth();
  const [lista, setLista] = useState<Invite[] | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [validadeMinutos, setValidadeMinutos] = useState(MINUTOS_DE_SETE_DIAS);
  const [gerando, setGerando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [recemCriado, setRecemCriado] = useState<Invite | null>(null);
  const [copiado, setCopiado] = useState<'codigo' | 'link' | null>(null);
  const [paraRevogar, setParaRevogar] = useState<Invite | null>(null);
  const [revogando, setRevogando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setLista(await invitesApi.list());
      setErroLista(null);
    } catch (err) {
      setErroLista(mensagemErro(err));
    }
  }, []);

  useEffect(() => {
    if (user?.is_admin) void carregar();
  }, [carregar, user?.is_admin]);

  useEffect(() => {
    if (!copiado) return;
    const timer = window.setTimeout(() => setCopiado(null), TEMPO_DE_COPIA_MS);
    return () => window.clearTimeout(timer);
  }, [copiado]);

  if (!user?.is_admin) {
    return (
      <main className="pagina">
        <section className="papel folha">
          <h1 className="titulo-secao">Convites</h1>
          <Aviso tom="erro">Apenas administradores podem gerar convites.</Aviso>
        </section>
      </main>
    );
  }

  const gerar = async () => {
    setGerando(true);
    setErroAcao(null);
    setCopiado(null);
    try {
      const [criado] = await invitesApi.create({ count: 1, minutes: validadeMinutos });
      setRecemCriado(criado ?? null);
      await carregar();
    } catch (err) {
      setErroAcao(mensagemErro(err));
    } finally {
      setGerando(false);
    }
  };

  const copiar = async (valor: string, tipo: 'codigo' | 'link') => {
    if (await copiarTexto(valor)) setCopiado(tipo);
    else setErroAcao('Não consegui copiar. Selecione o texto e copie manualmente.');
  };

  const confirmarRevogacao = async () => {
    if (!paraRevogar) return;
    setRevogando(true);
    setErroAcao(null);
    try {
      await invitesApi.revoke(paraRevogar.id);
      if (recemCriado?.id === paraRevogar.id) setRecemCriado(null);
      setParaRevogar(null);
      await carregar();
    } catch (err) {
      setParaRevogar(null);
      setErroAcao(mensagemErro(err));
    } finally {
      setRevogando(false);
    }
  };

  return (
    <main className="pagina">
      <section className="papel folha" aria-labelledby="convites-titulo">
        <h1 id="convites-titulo" className="titulo-secao">
          Convites
        </h1>
        <p className="texto-suave">Cada convite serve para um cadastro. Envie o link ou o código.</p>

        <div className="linha-acoes">
          <label className="campo">
            <span className="campo__rotulo">Validade</span>
            <select className="campo__input campo__select" value={validadeMinutos} disabled={gerando} onChange={(e) => setValidadeMinutos(Number(e.target.value))}>
              <option value={MINUTOS_DE_UM_DIA}>1 dia</option>
              <option value={MINUTOS_DE_SETE_DIAS}>7 dias</option>
            </select>
          </label>
          <Botao carregando={gerando} onClick={() => void gerar()}>
            Gerar convite
          </Botao>
        </div>

        {erroAcao ? <Aviso tom="erro">{erroAcao}</Aviso> : null}

        {recemCriado ? (
          <div className="convite-novo" aria-live="polite">
            <p className="texto-suave">Convite gerado</p>
            <p className="convite-novo__codigo">{formatInviteCode(recemCriado.code)}</p>
            <div className="linha-acoes">
              <Botao tom="papel" onClick={() => void copiar(formatInviteCode(recemCriado.code), 'codigo')}>
                {copiado === 'codigo' ? 'Código copiado' : 'Copiar código'}
              </Botao>
              <Botao tom="papel" onClick={() => void copiar(linkDeCadastro(recemCriado.code), 'link')}>
                {copiado === 'link' ? 'Link copiado' : 'Copiar link'}
              </Botao>
            </div>
          </div>
        ) : null}
      </section>

      <section className="papel folha" aria-labelledby="lista-convites">
        <h2 id="lista-convites" className="titulo-secao titulo-secao--menor">
          Seus convites
        </h2>
        {erroLista ? <Aviso tom="erro">{erroLista}</Aviso> : null}
        {lista === null && !erroLista ? <p className="texto-suave" role="status">Carregando convites…</p> : null}
        {lista && lista.length === 0 ? <p className="texto-suave">Nenhum convite ainda.</p> : null}
        {lista && lista.length > 0 ? (
          <ul className="lista-convites">
            {lista.map((convite) => (
              <li key={convite.id} className="lista-convites__item">
                <div>
                  <p className="lista-convites__codigo">{formatInviteCode(convite.code)}</p>
                  <p className="texto-suave">
                    {STATUS_TEXTO[convite.status]} · criado em {dataCurta(convite.created_at)}
                    {convite.expires_at ? ` · expira em ${dataCurta(convite.expires_at)}` : ''}
                  </p>
                  {convite.used_by ? (
                    <p className="texto-suave" data-testid="usado-por">
                      Usado por {nomeCompleto(convite.used_by)} ({convite.used_by.email}) em {dataCurta(convite.used_at)}
                    </p>
                  ) : null}
                </div>
                {convite.status === 'pending' ? (
                  <Botao tom="perigo" onClick={() => setParaRevogar(convite)}>
                    Revogar
                  </Botao>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <RedefinirSenha />

      <Dialogo
        aberto={paraRevogar !== null}
        titulo="Revogar este convite?"
        onFechar={() => {
          if (!revogando) setParaRevogar(null);
        }}
        acoes={
          <>
            <Botao tom="papel" onClick={() => setParaRevogar(null)} disabled={revogando}>
              Cancelar
            </Botao>
            <Botao tom="perigo" carregando={revogando} onClick={() => void confirmarRevogacao()}>
              Revogar
            </Botao>
          </>
        }
      >
        <p>
          O código <strong>{paraRevogar ? formatInviteCode(paraRevogar.code) : ''}</strong> deixa de funcionar. Essa ação não pode ser desfeita.
        </p>
      </Dialogo>
    </main>
  );
}
