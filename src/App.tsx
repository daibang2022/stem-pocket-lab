import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type { Lens, LensResult } from './core/lensTypes';
import { decodeToCanvas, thumbnailDataUrl, type ImageSource } from './core/imagePrep';
import { clearHistory, loadHistory, pushHistory, removeHistory, type HistoryItem } from './core/history';
import { useHashRoute, lensHash, HOME_HASH } from './hooks/useHashRoute';
import { useInstallPrompt, useToast } from './hooks/useInstallPrompt';
import { usePasteListener } from './hooks/usePasteListener';
import { usePrefState } from './hooks/usePrefState';
import { useRuntime } from './hooks/useRuntime';
import { useServiceWorker } from './hooks/useServiceWorker';
import { useTheme } from './hooks/useTheme';
import { findLens, findMode } from './lenses/registry';
import { Header } from './components/Header';
import { ToolBar } from './components/ToolBar';
import { HomePage } from './components/HomePage';
import { LensPage, type WorkImage } from './components/LensPage';
import { SettingsDrawer } from './components/SettingsDrawer';
import { Banner, Button } from './components/ui';

// The diagnostics page pulls in every sample generator — keep it out of the first-load bundle.
const SelfTestPage = lazy(() => import('./components/SelfTestPage'));

type ModeSelection = Record<string, string>;
type ParamsStore = Record<string, Record<string, Record<string, unknown>>>;

export default function App() {
  const [route, navigate] = useHashRoute();
  const [theme, chooseTheme, effectiveTheme] = useTheme();
  const runtime = useRuntime();
  const serviceWorker = useServiceWorker();
  const [canInstall, install] = useInstallPrompt();
  const [toast, showToast] = useToast();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [image, setImage] = useState<WorkImage | null>(null);
  const [modeByLens, setModeByLens] = usePrefState<ModeSelection>('modes', {});
  const [paramsByLens, setParamsByLens] = usePrefState<ParamsStore>('params', {});
  const [debug, setDebug] = usePrefState<boolean>('debug', false);
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);

  const lens: Lens | undefined = route.kind === 'lens' ? findLens(route.lensId) : undefined;
  const mode = lens ? findMode(lens, modeByLens[lens.id]) : undefined;
  const savedParams = lens && mode ? paramsByLens[lens.id]?.[mode.id] : undefined;
  // Saved params may predate a schema change: defaults always fill the gaps.
  const params = useMemo(() => ({ ...mode?.defaultParams, ...savedParams }), [mode, savedParams]);

  const handleImage = useCallback(async (source: ImageSource, label: string) => {
    setImage({ canvas: await decodeToCanvas(source), label });
  }, []);
  const pasteError = usePasteListener(handleImage, route.kind === 'lens' && !!lens);

  const updateParams = useCallback(
    (patch: Record<string, unknown>) => {
      if (!lens || !mode) return;
      setParamsByLens((prev) => ({
        ...prev,
        [lens.id]: { ...prev[lens.id], [mode.id]: { ...mode.defaultParams, ...prev[lens.id]?.[mode.id], ...patch } },
      }));
    },
    [lens, mode, setParamsByLens],
  );

  const onResult = useCallback(async (result: LensResult<any>, shot: WorkImage, lensUsed: Lens, modeId: string) => {
    const thumb = await thumbnailDataUrl(shot.canvas).catch(() => '');
    if (!thumb) return;
    const item: HistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: Date.now(),
      lensId: lensUsed.id,
      lensName: lensUsed.name,
      modeId,
      display: result.display,
      detail: result.detail,
      thumb,
      width: shot.canvas.width,
      height: shot.canvas.height,
    };
    setHistory(pushHistory(item));
  }, []);

  const restore = useCallback(
    async (item: HistoryItem) => {
      await handleImage(item.thumb, `lịch sử · ${item.lensName}`).catch(() => undefined);
      setModeByLens((prev) => ({ ...prev, [item.lensId]: item.modeId }));
      navigate(lensHash(item.lensId));
    },
    [handleImage, navigate, setModeByLens],
  );

  useEffect(() => {
    document.title = lens ? `${lens.name} · STEM Pocket Lab` : route.kind === 'selftest' ? 'Chẩn đoán model · STEM Pocket Lab' : 'STEM Pocket Lab';
  }, [lens, route.kind]);

  const goHome = useCallback(() => navigate(HOME_HASH), [navigate]);

  return (
    <div className="app">
      <Header theme={theme} effectiveTheme={effectiveTheme} onTheme={chooseTheme} runtime={runtime} onOpenSettings={() => setSettingsOpen(true)} onHome={goHome} />
      {route.kind === 'lens' && <ToolBar current={lens?.id ?? null} runtime={runtime} onHome={goHome} onPick={(next) => navigate(lensHash(next.id))} />}
      <main id="main" className="app__main">
        {route.kind === 'selftest' && (
          <Suspense fallback={<p className="app__loading">Đang mở trang chẩn đoán…</p>}>
            <SelfTestPage theme={effectiveTheme} />
          </Suspense>
        )}
        {route.kind === 'lens' && lens && mode && (
          <LensPage
            // Fresh runner state per lens + mode: a result must never be shown under another tool.
            key={`${lens.id}:${mode.id}`}
            lens={lens}
            image={image}
            onImage={handleImage}
            onClearImage={() => setImage(null)}
            modeId={mode.id}
            onMode={(modeId) => setModeByLens((prev) => ({ ...prev, [lens.id]: modeId }))}
            params={params as Record<string, unknown>}
            onParams={updateParams}
            debug={debug}
            onDebug={setDebug}
            theme={effectiveTheme}
            runtime={runtime}
            onResult={onResult}
            onNavigate={navigate}
            onToast={showToast}
          />
        )}
        {route.kind === 'lens' && !(lens && mode) && (
          <section className="page">
            <Banner tone="warn">Không tìm thấy công cụ này. Công cụ có thể chưa được đăng ký trong registry.</Banner>
            <Button variant="primary" icon="home" onClick={goHome}>
              Về trang chủ
            </Button>
          </section>
        )}
        {route.kind === 'home' && (
          <HomePage runtime={runtime} onPick={(next) => navigate(lensHash(next.id))} history={history} onRestore={(item) => void restore(item)} onRemove={(id) => setHistory(removeHistory(id))} onClearHistory={() => setHistory(clearHistory())} />
        )}
      </main>
      {serviceWorker.updateReady && (
        <div className="update-banner" role="status">
          <span>Đã có phiên bản mới của ứng dụng.</span>
          <Button size="sm" variant="primary" onClick={serviceWorker.refresh}>
            Làm mới
          </Button>
        </div>
      )}
      {pasteError && (
        <div className="app__notice" role="alert">
          <Banner tone="error">{pasteError}</Banner>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onTheme={chooseTheme}
        runtime={runtime}
        onHistoryCleared={() => setHistory(clearHistory())}
        canInstall={canInstall}
        onInstall={install}
      />
    </div>
  );
}
