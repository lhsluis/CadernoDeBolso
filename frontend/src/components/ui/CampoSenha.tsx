import { useState, type ComponentProps } from 'react';
import { Campo } from './Campo';

type PropsCampoSenha = Omit<ComponentProps<typeof Campo>, "type" | "acao">;

/** Campo de senha com botão para mostrar/ocultar (alvo de 44 px). */
export function CampoSenha(props: PropsCampoSenha) {
  const [visivel, setVisivel] = useState(false);
  const { rotulo } = props;

  return (
    <Campo
      {...props}
      type={visivel ? 'text' : 'password'}
      autoComplete={props.autoComplete ?? 'current-password'}
      spellCheck={false}
      autoCapitalize="none"
      acao={
        <button type="button" className="campo__mostrar" aria-pressed={visivel} aria-label={`${visivel ? 'Ocultar' : 'Mostrar'} ${rotulo.toLowerCase()}`} onClick={() => setVisivel((v) => !v)}>
          {visivel ? 'Ocultar' : 'Mostrar'}
        </button>
      }
    />
  );
}
