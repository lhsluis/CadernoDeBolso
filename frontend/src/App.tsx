import { lazy, Suspense, useEffect } from 'react';
import { Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { GuestOnly } from './components/GuestOnly';
import { Layout } from './components/Cabecalho';
import { RequireAuth } from './components/RequireAuth';
import { CadastroPage } from './features/auth/CadastroPage';
import { EntradaPage } from './features/auth/EntradaPage';
import { RedefinirSenhaPage } from './features/auth/RedefinirSenhaPage';
import { TrocarSenhaPage } from './features/auth/TrocarSenhaPage';
import { ConvitesPage } from './features/convites/ConvitesPage';
import { CadernoPage } from './features/caderno/CadernoPage';
import { PerfilPage } from './features/perfil/PerfilPage';
import { NotasPage } from './features/notas/NotasPage';
import { PwaAtualizacao } from './features/pwa/PwaAtualizacao';
import { ouvirAberturaDeLembrete } from './features/lembretes/abrirLembrete';
import { ouvirRenovacaoDeAparelho } from './features/lembretes/renovacao';
import './App.css';

// Página pública de amostra do caderno, carregada sob demanda e fora de RequireAuth.
const AmostraPage = lazy(() => import('./features/amostra/AmostraPage'));
// Ajuda carregada sob demanda; o chunk dela entra no precache (ver vite.config.ts) para abrir sem internet.
const AjudaPage = lazy(() => import('./features/ajuda/AjudaPage'));
// Prévia de impressão (folha própria; sai pelo window.print do navegador).
const ImprimirPage = lazy(() => import('./features/imprimir/ImprimirPage'));

function NaoEncontrado() {
  return (
    <main className="caderno">
      <h1 className="caderno__titulo">Página não encontrada</h1>
    </main>
  );
}

export default function App() {
  const navegar = useNavigate();
  useEffect(() => ouvirRenovacaoDeAparelho(), []);
  useEffect(() => ouvirAberturaDeLembrete((url) => navegar(url)), [navegar]);
  return (
    <>
    <Routes>
      <Route
        path="/amostra"
        element={
          <Suspense fallback={null}>
            <AmostraPage />
          </Suspense>
        }
      />
      {/* Pública e fora do GuestOnly: abre mesmo com alguém logado; não mexe na sessão. */}
      <Route path="/redefinir-senha" element={<RedefinirSenhaPage />} />
      <Route element={<GuestOnly><Outlet /></GuestOnly>}>
        <Route path="/entrar" element={<EntradaPage />} />
        <Route path="/cadastro" element={<CadastroPage />} />
      </Route>
      <Route
        path="/trocar-senha"
        element={
          <RequireAuth trocaSenha>
            <TrocarSenhaPage />
          </RequireAuth>
        }
      />
      <Route
        path="/imprimir"
        element={
          <RequireAuth>
            <Suspense fallback={null}>
              <ImprimirPage />
            </Suspense>
          </RequireAuth>
        }
      />
      {/* O caderno tem cabeçalho próprio (sem a barra do Layout). */}
      <Route
        path="/"
        element={
          <RequireAuth>
            <CadernoPage />
          </RequireAuth>
        }
      />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route path="/perfil" element={<PerfilPage />} />
        <Route path="/notas" element={<NotasPage />} />
        <Route path="/convites" element={<ConvitesPage />} />
        <Route
          path="/ajuda"
          element={
            <Suspense fallback={null}>
              <AjudaPage />
            </Suspense>
          }
        />
      </Route>
      <Route path="*" element={<NaoEncontrado />} />
    </Routes>
    <PwaAtualizacao />
    </>
  );
}
