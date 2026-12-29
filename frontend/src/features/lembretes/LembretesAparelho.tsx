// Seção "Lembretes neste aparelho" do Perfil. Some quando o servidor não tem lembretes ligados.
import { useEffect, useState } from 'react';
import './Lembretes.css';
import { ApiError } from '../../api/client';
import { pushApi, type Aparelho, type ConfigPush } from '../../api/push';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { mensagemErro } from '../../lib/apiErrors';
import { desativarNeste, enderecoDeste, estadoDeste, ativarNeste, fusoDoNavegador, marcaDoEndereco, nomeDoAparelho, type EstadoLembretes } from './navegador';

type Mensagem = { tom: 'sucesso' | 'erro'; texto: string } | null;

const TEXTO_ESTADO: Record<Exclude<EstadoLembretes, 'ativo' | 'inativo'>, string> = {
  nao_suportado: 'Este navegador não oferece lembretes por push.',
  sem_https: 'Lembretes precisam de uma conexão segura (HTTPS). Abra o caderno pelo endereço com cadeado.',
  ios_fora_da_tela_inicial:
    'No iPhone, os lembretes funcionam só com o app instalado na Tela de Início (iOS 16.4 ou mais novo). Toque em Compartilhar, depois em Adicionar à Tela de Início, e abra o caderno por esse ícone.',
  negada:
    'As notificações estão bloqueadas para este site. Para voltar a receber, libere as notificações nas configurações do navegador (ícone de cadeado na barra de endereço) e recarregue a página.',
};

/** Ativar, desativar, teste, lista de aparelhos com remoção e a opção de ocultar o conteúdo na tela bloqueada. */
export function LembretesAparelho() {
  const [config, setConfig] = useState<ConfigPush | null>(null);
  const [estado, setEstado] = useState<EstadoLembretes | null>(null);
  const [aparelhos, setAparelhos] = useState<Aparelho[]>([]);
  const [marcaAtual, setMarcaAtual] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Mensagem>(null);

  async function atualizar() {
    const [novoEstado, lista, endereco] = await Promise.all([estadoDeste(), pushApi.aparelhos(), enderecoDeste()]);
    setEstado(novoEstado);
    setAparelhos(lista);
    setMarcaAtual(endereco ? await marcaDoEndereco(endereco) : null);
  }

  useEffect(() => {
    let cancelado = false;
    pushApi
      .configuracao()
      .then(async (cfg) => {
        if (cancelado || !cfg.enabled) return;
        setConfig(cfg);
        await atualizar();
      })
      .catch(() => setConfig(null));
    return () => {
      cancelado = true;
    };
  }, []);

  if (!config?.enabled) return null;

  async function executar(acao: () => Promise<void>, sucesso?: string) {
    setOcupado(true);
    setAviso(null);
    try {
      await acao();
      await atualizar();
      if (sucesso) setAviso({ tom: 'sucesso', texto: sucesso });
    } catch (falha) {
      if (falha instanceof Error && falha.message === 'permissao-negada') {
        setAviso({ tom: 'erro', texto: 'Sem permissão de notificação, os lembretes não ficam ativos neste aparelho.' });
        await atualizar();
      } else {
        setAviso({ tom: 'erro', texto: falha instanceof ApiError ? mensagemErro(falha) : 'Não consegui concluir. Tente de novo.' });
      }
    } finally {
      setOcupado(false);
    }
  }

  // Clique do usuário: só aqui a permissão do navegador é pedida.
  const ativar = () =>
    executar(async () => {
      if (!config.public_key) throw new Error('sem-chave');
      const inscricao = await ativarNeste(config.public_key);
      await pushApi.inscrever({ ...inscricao, timezone: fusoDoNavegador(), device_name: nomeDoAparelho() });
    }, 'Lembretes ativados neste aparelho.');

  const desativar = () =>
    executar(async () => {
      const endereco = await desativarNeste();
      if (endereco) await pushApi.desinscreverEndereco(endereco);
    }, 'Lembretes desligados neste aparelho.');

  const remover = (aparelho: Aparelho) =>
    executar(async () => {
      await pushApi.remover(aparelho.id);
      if (aparelho.marca === marcaAtual) await desativarNeste();
    }, 'Aparelho removido.');

  const enviarTeste = () =>
    executar(async () => {
      const { enviados, falhas } = await pushApi.enviarTeste();
      if (enviados === 0) throw new Error(falhas > 0 ? 'falha-teste' : 'sem-aparelho');
      setAviso({ tom: 'sucesso', texto: `Teste enviado para ${enviados} ${enviados === 1 ? 'aparelho' : 'aparelhos'}.` });
    });

  const alternarOcultar = (ocultar: boolean) =>
    executar(async () => {
      setConfig(await pushApi.ocultarConteudo(ocultar));
    }, ocultar ? 'O conteúdo some da tela bloqueada.' : 'O conteúdo volta a aparecer na tela bloqueada.');

  const ativo = estado === 'ativo';

  return (
    <section className="papel folha" aria-labelledby="lembretes-titulo">
      <h2 id="lembretes-titulo" className="titulo-secao titulo-secao--menor">
        Lembretes neste aparelho
      </h2>
      <p className="texto-suave">Avisos de horário das atividades, mesmo com o caderno fechado.</p>
      {aviso ? <Aviso tom={aviso.tom === 'erro' ? 'erro' : 'sucesso'}>{aviso.texto}</Aviso> : null}

      {estado && estado !== 'ativo' && estado !== 'inativo' ? <Aviso tom="info">{TEXTO_ESTADO[estado]}</Aviso> : null}

      {estado === 'inativo' ? (
        <>
          <p>Os lembretes deste aparelho estão desligados.</p>
          <Botao onClick={() => void ativar()} carregando={ocupado}>
            Ativar lembretes neste aparelho
          </Botao>
        </>
      ) : null}

      {ativo ? (
        <div className="formulario">
          <p>Este aparelho recebe os lembretes.</p>
          <div>
            <Botao tom="papel" onClick={() => void enviarTeste()} carregando={ocupado}>
              Enviar um teste
            </Botao>{' '}
            <Botao tom="papel" onClick={() => void desativar()} carregando={ocupado}>
              Desativar neste aparelho
            </Botao>
          </div>
        </div>
      ) : null}

      <label className="escolha__opcao">
        <input type="checkbox" checked={config.hide_content} disabled={ocupado} onChange={(e) => void alternarOcultar(e.target.checked)} />
        Ocultar o conteúdo na tela bloqueada (mostra só “Você tem um lembrete”)
      </label>

      {aparelhos.length > 0 ? (
        <>
          <h3 className="titulo-secao titulo-secao--menor">Aparelhos com lembretes ({aparelhos.length} de {config.max_devices})</h3>
          <ul className="lembretes-lista">
            {aparelhos.map((aparelho) => (
              <li key={aparelho.id}>
                <span>{aparelho.device_name}</span>
                {aparelho.marca === marcaAtual && <span className="lembretes-aparelho__marca">este aparelho</span>}
                <button type="button" className="nova__secundario" disabled={ocupado} onClick={() => void remover(aparelho)}>
                  Remover
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
