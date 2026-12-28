import { useEffect, useRef, useState, type FormEvent } from 'react';
import { authApi } from '../../api/auth';
import type { TwoFactorProof, TwoFactorSetup } from '../../api/types';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { Campo } from '../../components/ui/Campo';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { ApiError } from '../../api/client';
import { mensagemErro } from '../../lib/apiErrors';
import { copiarTexto } from '../../lib/clipboard';
import { useAuth } from '../auth/AuthContext';

type Passo = 'inicio' | 'senha' | 'qr' | 'desativar' | 'regenerar' | 'codigos';

type Mensagem = { tom: 'sucesso' | 'erro'; texto: string } | null;

/** Só 6 dígitos são código do app; o resto é tratado como código de recuperação. */
function paraProva(valor: string): TwoFactorProof {
  const limpo = valor.trim();
  return /^\d{6}$/.test(limpo) ? { code: limpo } : { recovery_code: limpo };
}

function baixarCodigos(codigos: string[]) {
  const texto = ['Caderno de Bolso: códigos de recuperação', '', ...codigos, '', 'Cada código vale uma vez. Guarde em lugar seguro.', ''].join('\n');
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'caderno-de-bolso-codigos-recuperacao.txt';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** QR code gerado no navegador (biblioteca carregada só ao abrir a ativação). */
async function gerarQr(uri: string): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  return QRCode.toDataURL(uri, { margin: 1, width: 220 });
}

/** Verificação em duas etapas no Perfil: ativar, desativar e gerar novos códigos de recuperação. */
export function DuasEtapas() {
  const { user, refreshUser } = useAuth();
  const [passo, setPasso] = useState<Passo>('inicio');
  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | undefined>(undefined);
  const [prova, setProva] = useState('');
  const [codigoApp, setCodigoApp] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const [origemCodigos, setOrigemCodigos] = useState<'ativacao' | 'regeneracao'>('ativacao');
  const [guardou, setGuardou] = useState(false);
  const [copiado, setCopiado] = useState<'ok' | 'falhou' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Mensagem>(null);
  const [busy, setBusy] = useState(false);
  const secaoRef = useRef<HTMLElement>(null);
  const primeiraVez = useRef(true);

  // Foco vai para o primeiro campo (ou o título dos códigos) de cada passo novo.
  useEffect(() => {
    if (primeiraVez.current) {
      primeiraVez.current = false;
      return;
    }
    secaoRef.current?.querySelector<HTMLElement>('[data-foco]')?.focus();
  }, [passo]);

  if (!user) return null;
  const ativa = user.two_factor_enabled;

  const limparCampos = () => {
    setSenha('');
    setProva('');
    setCodigoApp('');
    setErro(null);
    setErroSenha(undefined);
  };

  const irPara = (novo: Passo) => {
    limparCampos();
    setPasso(novo);
  };

  const cancelar = () => {
    setSetup(null);
    setQr(null);
    irPara('inicio');
  };

  const pedirSenhaParaAtivar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!senha) {
      setErroSenha('Informe a senha atual.');
      return;
    }
    setBusy(true);
    setErro(null);
    try {
      const resultado = await authApi.twoFactorSetup(senha);
      setSetup(resultado);
      setSenha('');
      setQr(await gerarQr(resultado.otpauth_uri).catch(() => null));
      setPasso('qr');
    } catch (err) {
      setSenha('');
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') setErroSenha('A senha atual está incorreta.');
      else setErro(mensagemErro(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmarAtivacao = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const valor = codigoApp.trim();
    if (!/^\d{6}$/.test(valor)) {
      setErro('O código do app tem 6 dígitos.');
      return;
    }
    setBusy(true);
    setErro(null);
    try {
      const resultado = await authApi.twoFactorEnable(valor);
      setSetup(null);
      setQr(null);
      setCodigoApp('');
      setCodigos(resultado.recovery_codes);
      setOrigemCodigos('ativacao');
      setGuardou(false);
      setCopiado(null);
      setPasso('codigos');
      void refreshUser().catch(() => undefined);
    } catch (err) {
      setCodigoApp('');
      if (err instanceof ApiError && err.code === 'TWO_FACTOR_SETUP_REQUIRED') {
        setSetup(null);
        setQr(null);
        setPasso('inicio');
        setAviso({ tom: 'erro', texto: mensagemErro(err) });
      } else {
        setErro(mensagemErro(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const enviarProva = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!senha) {
      setErroSenha('Informe a senha atual.');
      return;
    }
    if (!prova.trim()) {
      setErro('Informe o código do app ou um código de recuperação.');
      return;
    }
    setBusy(true);
    setErro(null);
    setErroSenha(undefined);
    const payload = { password: senha, ...paraProva(prova) };
    try {
      if (passo === 'desativar') {
        await authApi.twoFactorDisable(payload);
        setAviso({ tom: 'sucesso', texto: 'Verificação em duas etapas desativada. As outras sessões foram encerradas.' });
        setPasso('inicio');
        limparCampos();
        void refreshUser().catch(() => undefined);
      } else {
        const resultado = await authApi.twoFactorRegenerate(payload);
        setCodigos(resultado.recovery_codes);
        setOrigemCodigos('regeneracao');
        setGuardou(false);
        setCopiado(null);
        limparCampos();
        setPasso('codigos');
      }
    } catch (err) {
      setSenha('');
      setProva('');
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') setErroSenha('A senha atual está incorreta.');
      else setErro(mensagemErro(err));
    } finally {
      setBusy(false);
    }
  };

  const copiarSegredo = async () => {
    if (!setup) return;
    if (!(await copiarTexto(setup.secret))) setErro('Não consegui copiar a chave. Selecione o texto da chave e copie manualmente.');
  };

  const copiarCodigos = async () => {
    if (!codigos) return;
    setCopiado((await copiarTexto(codigos.join('\n'))) ? 'ok' : 'falhou');
  };

  const concluirCodigos = () => {
    setCodigos(null);
    setGuardou(false);
    setCopiado(null);
    setPasso('inicio');
    setAviso({
      tom: 'sucesso',
      texto: origemCodigos === 'ativacao' ? 'Verificação em duas etapas ativada. As outras sessões foram encerradas.' : 'Novos códigos de recuperação gerados. Os antigos deixaram de valer.',
    });
  };

  return (
    <section ref={secaoRef} className="seguranca__bloco" aria-labelledby="duas-etapas-titulo">
      <h3 id="duas-etapas-titulo" className="seguranca__subtitulo">
        Verificação em duas etapas
        <span className={`seguranca__selo ${ativa ? 'seguranca__selo--on' : ''}`}>{ativa ? 'Ativa' : 'Desligada'}</span>
      </h3>

      {aviso && passo === 'inicio' ? <Aviso tom={aviso.tom === 'erro' ? 'erro' : 'sucesso'}>{aviso.texto}</Aviso> : null}

      {passo === 'inicio' ? (
        <>
          <p className="texto-suave">Pede um código do seu app de autenticação além da senha ao entrar.</p>
          {ativa ? (
            <p className="texto-suave">Ativar ou desativar encerra as outras sessões: só este aparelho continua conectado.</p>
          ) : null}
          <div className="seguranca__acoes">
            {ativa ? (
              <>
                <Botao tom="papel" onClick={() => irPara('regenerar')}>
                  Gerar novos códigos de recuperação
                </Botao>
                <Botao tom="perigo" onClick={() => irPara('desativar')}>
                  Desativar
                </Botao>
              </>
            ) : (
              <Botao onClick={() => irPara('senha')}>Ativar verificação em duas etapas</Botao>
            )}
          </div>
        </>
      ) : null}

      {passo === 'senha' ? (
        <form className="formulario" onSubmit={(e) => void pedirSenhaParaAtivar(e)} noValidate>
          <p className="texto-suave">Para começar, confirme sua senha. Ativar encerra as outras sessões: só este aparelho continua conectado.</p>
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          <CampoSenha
            rotulo="Senha atual"
            name="current_password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            erro={erroSenha}
            data-foco
          />
          <div className="seguranca__acoes">
            <Botao type="submit" carregando={busy}>
              Continuar
            </Botao>
            <Botao tom="papel" onClick={cancelar} disabled={busy}>
              Cancelar
            </Botao>
          </div>
        </form>
      ) : null}

      {passo === 'qr' && setup ? (
        <form className="formulario" onSubmit={(e) => void confirmarAtivacao(e)} noValidate>
          <p className="texto-suave">Leia o QR code com o app de autenticação (Google Authenticator, Microsoft Authenticator, 1Password e similares).</p>
          {qr ? <img className="seguranca__qr" src={qr} alt="QR code para o app de autenticação" width={220} height={220} /> : null}
          <p className="texto-suave">Não consegue ler o QR? Digite esta chave no app:</p>
          <div className="seguranca__segredo">
            <code>{setup.secret}</code>
            <Botao tom="papel" onClick={() => void copiarSegredo()}>
              Copiar chave
            </Botao>
          </div>
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          <Campo
            rotulo="Código de 6 dígitos do app"
            name="one-time-code"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            value={codigoApp}
            onChange={(e) => setCodigoApp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            dica="Digite o código que o app mostra agora."
            data-foco
          />
          <div className="seguranca__acoes">
            <Botao type="submit" carregando={busy} disabled={codigoApp.length !== 6}>
              Ativar
            </Botao>
            <Botao tom="papel" onClick={cancelar} disabled={busy}>
              Cancelar
            </Botao>
          </div>
        </form>
      ) : null}

      {passo === 'desativar' || passo === 'regenerar' ? (
        <form className="formulario" onSubmit={(e) => void enviarProva(e)} noValidate>
          <p className="texto-suave">
            {passo === 'desativar'
              ? 'Para desativar, confirme a senha e um código do app (ou um código de recuperação). Desativar encerra as outras sessões.'
              : 'Os códigos antigos deixam de valer. Confirme a senha e um código do app (ou de recuperação).'}
          </p>
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          <CampoSenha rotulo="Senha atual" name="current_password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} erro={erroSenha} data-foco />
          <Campo
            rotulo="Código do app ou de recuperação"
            name="one-time-code"
            autoComplete="one-time-code"
            spellCheck={false}
            autoCapitalize="none"
            value={prova}
            onChange={(e) => setProva(e.target.value)}
          />
          <div className="seguranca__acoes">
            <Botao type="submit" carregando={busy} tom={passo === 'desativar' ? 'perigo' : 'primario'} disabled={!senha || !prova}>
              {passo === 'desativar' ? 'Desativar' : 'Gerar novos códigos'}
            </Botao>
            <Botao tom="papel" onClick={cancelar} disabled={busy}>
              Cancelar
            </Botao>
          </div>
        </form>
      ) : null}

      {passo === 'codigos' && codigos ? (
        <div className="seguranca__codigos-painel">
          <h4 className="seguranca__subtitulo seguranca__subtitulo--menor" tabIndex={-1} data-foco>
            {origemCodigos === 'ativacao' ? 'Guarde seus códigos de recuperação' : 'Seus novos códigos de recuperação'}
          </h4>
          <p className="texto-suave">
            Use um código se perder o app: cada um vale uma vez. Eles aparecem só agora. Guarde-os em lugar seguro.
          </p>
          <ul className="seguranca__codigos">
            {codigos.map((codigo) => (
              <li key={codigo}>
                <code>{codigo}</code>
              </li>
            ))}
          </ul>
          <div className="seguranca__acoes">
            <Botao tom="papel" onClick={() => void copiarCodigos()}>
              Copiar códigos
            </Botao>
            <Botao tom="papel" onClick={() => baixarCodigos(codigos)}>
              Baixar arquivo
            </Botao>
            {copiado ? (
              <span role="status" className="texto-suave">
                {copiado === 'ok' ? 'Códigos copiados.' : 'Não consegui copiar. Selecione os códigos na lista e copie manualmente.'}
              </span>
            ) : null}
          </div>
          <label className="escolha__opcao">
            <input type="checkbox" checked={guardou} onChange={(e) => setGuardou(e.target.checked)} />
            Guardei estes códigos em um lugar seguro
          </label>
          <div className="seguranca__acoes">
            <Botao onClick={concluirCodigos} disabled={!guardou}>
              Concluir
            </Botao>
          </div>
        </div>
      ) : null}
    </section>
  );
}
