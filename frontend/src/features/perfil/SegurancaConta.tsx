import { DuasEtapas } from './DuasEtapas';
import { Passkeys } from './Passkeys';
import './Seguranca.css';

/** Seção "Segurança da conta" do Perfil: verificação em duas etapas e passkeys. */
export function SegurancaConta() {
  return (
    <section className="papel folha" aria-labelledby="seguranca-titulo">
      <h2 id="seguranca-titulo" className="titulo-secao titulo-secao--menor">
        Segurança da conta
      </h2>
      <DuasEtapas />
      <Passkeys />
    </section>
  );
}
