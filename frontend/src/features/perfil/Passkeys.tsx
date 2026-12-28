import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { authApi } from '../../api/auth';
import type { Passkey } from '../../api/types';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { Campo } from '../../components/ui/Campo';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { mensagemErro } from '../../lib/apiErrors';
import { criarCredencial, ehContextoSeguro, navegadorSuportaPasskeys } from '../../lib/webauthn';
import { useAuth } from '../auth/AuthContext';

const NOME_MAXIMO = 60;
const formatoDataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function formatarData(iso: string | null): string {
  if (!iso) return 'nunca';
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? '-' : formatoDataHora.format(data);
}

/** Nome sugerido para o aparelho atual, pelo navegador. */
function nomeDoAparelho(): string {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android';
  return 'Computador';
}

type Passo = 'lista' | 'cadastro' | { remover: number };

/** Passkeys no Perfil: listar, cadastrar este aparelho (com senha) e remover (com senha). */
export function Passkeys() {
  const { refreshUser } = useAuth();
  const [suportado, setSuportado] = useState<boolean | null>(null);
  const [lista, setLista] = useState<Passkey[] | null>(null);
  const [passo, setPasso] = useState<Passo>('lista');
  const [nome, setNome] = useState(nomeDoAparelho);
  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const secaoRef = useRef<HTMLElement>(null);
  const primeiraVez = useRef(true);

  // Só funciona com o servidor configurado (capabilities) e o navegador com WebAuthn.
  useEffect(() => {
    let ativo = true;
    if (!navegadorSuportaPasskeys()) {
      setSuportado(false);
      return;
    }
    authApi
      .capabilities()
      .then((caps) => {
        if (!ativo || !caps.passkeys) {
          if (ativo) setSuportado(false);
          return;
        }
        setSuportado(true);
        return authApi.listPasskeys().then((itens) => {
          if (ativo) setLista(itens);
        });
      })
      .catch(() => {
        if (ativo) setSuportado(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  // Foco vai para o primeiro campo de cada passo novo.
  useEffect(() => {
    if (primeiraVez.current) {
      primeiraVez.current = false;
      return;
    }
    secaoRef.current?.querySelector<HTMLElement>('[data-foco]')?.focus();
  }, [passo]);

  const irPara = (novo: Passo) => {
    setSenha('');
    setErroSenha(undefined);
    setErro(null);
    setPasso(novo);
  };

  const recarregar = async () => {
    setLista(await authApi.listPasskeys());
    void refreshUser().catch(() => undefined);
  };

  const cadastrar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!senha) {
      setErroSenha('Informe a senha atual.');
      return;
    }
    setBusy(true);
    setErro(null);
    try {
      const opcoes = await authApi.passkeyRegisterOptions(senha);
      const credencial = await criarCredencial(opcoes);
      await authApi.passkeyRegisterVerify(credencial, nome.trim() || undefined);
      setAviso('Passkey cadastrada.');
      setSenha('');
      setPasso('lista');
      await recarregar();
    } catch (err) {
      setSenha('');
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setErro('Cadastro cancelado no aparelho. Nada foi salvo.');
      } else if (err instanceof Error && err.name === 'InvalidStateError') {
        setErro('Este aparelho já tem uma passkey cadastrada.');
      } else if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') {
        setErroSenha('A senha atual está incorreta.');
      } else {
        setErro(mensagemErro(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const remover = async (evento: FormEvent<HTMLFormElement>, id: number) => {
    evento.preventDefault();
    if (!senha) {
      setErroSenha('Informe a senha atual.');
      return;
    }
    setBusy(true);
    setErro(null);
    try {
      await authApi.deletePasskey(id, senha);
      setAviso('Passkey removida.');
      setSenha('');
      setPasso('lista');
      await recarregar();
    } catch (err) {
      setSenha('');
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') setErroSenha('A senha atual está incorreta.');
      else setErro(mensagemErro(err));
    } finally {
      setBusy(false);
    }
  };

  if (suportado === null) return null;

  return (
    <section ref={secaoRef} className="seguranca__bloco" aria-labelledby="passkeys-titulo">
      <h3 id="passkeys-titulo" className="seguranca__subtitulo">
        Digital ou rosto (passkeys)
      </h3>

      {suportado === false ? (
        <p className="texto-suave">
          {ehContextoSeguro()
            ? 'Passkeys não estão disponíveis neste servidor ou neste navegador.'
            : 'Passkeys exigem HTTPS ou localhost: neste endereço (IP da rede, em http) a digital e o rosto não funcionam. Use a senha e o código do app.'}
        </p>
      ) : null}

      {suportado && aviso && passo === 'lista' ? <Aviso tom="sucesso">{aviso}</Aviso> : null}

      {suportado && passo === 'lista' ? (
        <>
          <p className="texto-suave">Entre sem senha com a digital ou o rosto deste aparelho. Cadastre um aparelho de cada vez.</p>
          {lista === null ? (
            <p className="texto-suave">Carregando passkeys…</p>
          ) : lista.length === 0 ? (
            <p className="texto-suave">Nenhuma passkey cadastrada.</p>
          ) : (
            <ul className="seguranca__passkeys" aria-label="Passkeys cadastradas">
              {lista.map((item) => (
                <li key={item.id} className="seguranca__passkey">
                  <div className="seguranca__passkey-dados">
                    <strong>{item.name}</strong>
                    <span className="texto-suave">
                      Criada em {formatarData(item.created_at)} · último uso: {formatarData(item.last_used_at)}
                    </span>
                  </div>
                  <Botao tom="papel" onClick={() => irPara({ remover: item.id })} aria-label={`Remover passkey ${item.name}`}>
                    Remover
                  </Botao>
                </li>
              ))}
            </ul>
          )}
          <div className="seguranca__acoes">
            <Botao onClick={() => irPara('cadastro')}>Cadastrar este aparelho</Botao>
          </div>
        </>
      ) : null}

      {suportado && passo === 'cadastro' ? (
        <form className="formulario" onSubmit={(e) => void cadastrar(e)} noValidate>
          <p className="texto-suave">Confirme sua senha. Depois, o aparelho pede a digital ou o rosto.</p>
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          <Campo
            rotulo="Nome do aparelho (opcional)"
            name="passkey_name"
            autoComplete="off"
            maxLength={NOME_MAXIMO}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            data-foco
          />
          <CampoSenha rotulo="Senha atual" name="current_password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} erro={erroSenha} />
          <div className="seguranca__acoes">
            <Botao type="submit" carregando={busy}>
              Cadastrar
            </Botao>
            <Botao tom="papel" onClick={() => irPara('lista')} disabled={busy}>
              Cancelar
            </Botao>
          </div>
        </form>
      ) : null}

      {suportado && typeof passo === 'object' ? (
        <form className="formulario" onSubmit={(e) => void remover(e, passo.remover)} noValidate>
          <p className="texto-suave">Remover esta passkey? Você pode cadastrá-la de novo depois. Confirme com sua senha.</p>
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          <CampoSenha rotulo="Senha atual" name="current_password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} erro={erroSenha} data-foco />
          <div className="seguranca__acoes">
            <Botao type="submit" tom="perigo" carregando={busy} disabled={!senha}>
              Remover passkey
            </Botao>
            <Botao tom="papel" onClick={() => irPara('lista')} disabled={busy}>
              Cancelar
            </Botao>
          </div>
        </form>
      ) : null}
    </section>
  );
}
