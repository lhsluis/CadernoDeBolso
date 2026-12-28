import { useCallback, useSyncExternalStore } from 'react';

// Evento não padronizado de Chrome, Edge e Android. O Safari do iOS não o dispara.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installedFlag = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

// Captura ao carregar o módulo (importado pelo menu Conta), para não perder o evento antes do primeiro render.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installedFlag = true;
    emit();
  });
}

/** Aberto como app instalado (tela cheia sem a barra do navegador). */
export function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}

/** iPhone, iPod e iPad. O iPadOS 13+ se diz Mac, então também checa o suporte a toque. */
export function isIosDevice(): boolean {
  const nav = window.navigator;
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getDeferred() {
  return deferred;
}

function getInstalled() {
  return installedFlag || isStandalone();
}

/**
 * Estado da instalação:
 * - canPromptInstall: o navegador ofereceu a instalação (o botão abre o prompt nativo).
 * - showIosInstructions: iPhone/iPad fora do app instalado (o botão mostra o passo a passo do Compartilhar).
 * Ambos ficam falsos quando o app já está instalado.
 */
export function usePwaInstall() {
  const event = useSyncExternalStore(subscribe, getDeferred, () => null);
  const installed = useSyncExternalStore(subscribe, getInstalled, () => false);

  const promptInstall = useCallback(async () => {
    const current = deferred;
    if (!current) return;
    // O evento só serve uma vez: some do menu assim que o prompt abre.
    deferred = null;
    emit();
    await current.prompt();
    await current.userChoice.catch(() => undefined);
  }, []);

  return {
    installed,
    canPromptInstall: !installed && event !== null,
    showIosInstructions: !installed && event === null && isIosDevice(),
    promptInstall,
  };
}
