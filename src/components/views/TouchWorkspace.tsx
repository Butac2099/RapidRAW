import { createContext, useEffect, useState, useRef, useContext, type ReactNode, type PointerEvent } from 'react';
import {
  ArrowLeft,
  Undo2,
  Redo2,
  History,
  Columns2,
  Grid2X2,
  Spline,
  Palette,
  Check,
  SlidersHorizontal,
  Focus,
  WandSparkles,
  Sun,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Panel } from '../../types/ui';
import { useModalGate, useUIStore } from '../../store/useUIStore';
import { useEditorStore, debouncedSetHistory } from '../../store/useEditorStore';
import { PANEL_ICONS, PANEL_TITLES } from '../panel/PanelSwitcher';
import './touch.css';

const sections = { basic: SlidersHorizontal, curves: Spline, color: Palette, details: Focus, effects: WandSparkles };
type Section = keyof typeof sections;
type Tool = Panel | Section | 'tone';
const tones = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] as const;
const Workspace = createContext<{ tone: boolean; open: (tool: Tool | null) => void } | null>(null);
export function TouchWorkspace({
  children,
  renderPanel,
}: {
  children: ReactNode;
  renderPanel: (panel: Panel) => ReactNode;
}) {
  const { t } = useTranslation();
  const [tool, setTool] = useState<Tool | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  useModalGate(drawerOpen, () => drawer.current?.close());
  function showDrawer() {
    drawer.current?.showModal();
    setDrawerOpen(true);
  }
  const full = useUIStore((s) => s.isFullScreen);
  const request = useUIStore((s) => s.panelRequest);
  const lastRequest = useRef(request);
  const panel = tool && tool !== 'tone' ? (tool in sections ? Panel.Adjustments : (tool as Panel)) : null;
  function open(next: Tool | null) {
    drawer.current?.close();
    const section = next && next in sections ? (next as Section) : null;
    const activePanel =
      !next || section || next === 'tone' || next === Panel.Filmstrip ? Panel.Adjustments : (next as Panel);
    const ui = useUIStore.getState();
    ui.setPanel(activePanel);
    lastRequest.current = useUIStore.getState().panelRequest;
    useUIStore.getState().setUI((s) => ({
      activePanel,
      collapsibleSectionsState: section
        ? {
            basic: section === 'basic',
            curves: section === 'curves',
            color: section === 'color',
            details: section === 'details',
            effects: section === 'effects',
          }
        : s.collapsibleSectionsState,
    }));
    setTool(next);
  }
  useEffect(() => {
    if (lastRequest.current !== request) {
      lastRequest.current = request;
      setTool(useUIStore.getState().activePanel);
    }
  }, [request]);
  useEffect(() => {
    open(null);
  }, []);
  function button(id: Tool) {
    const Icon = id === 'tone' ? Sun : id in sections ? sections[id as Section] : PANEL_ICONS[id as Panel];
    const label =
      id === Panel.Crop
        ? t('editor.touch.crop')
        : id === Panel.Masks
          ? t('editor.masks.masksTitle')
          : id === 'tone'
            ? t('editor.touch.tone')
            : id in sections
              ? t(`editor.adjustments.sections.${id as Section}`)
              : t(PANEL_TITLES[id as Panel]);
    return (
      <button type="button" key={id} aria-label={label} onClick={() => open(id)}>
        <Icon size={20} />
        <span>{label}</span>
      </button>
    );
  }
  const quick: Tool[] = ['tone', 'curves', 'color', Panel.Crop, Panel.Masks];
  return (
    <Workspace.Provider value={{ tone: tool === 'tone' && !full, open }}>
      <div className="touch-studio">
        <div className="touch-stage">{children}</div>
        {!full &&
          (tool ? (
            <div className={panel ? 'touch-inspector' : 'touch-tuning'}>
              <div className="touch-actions">
                <button type="button" aria-haspopup="dialog" aria-label={t('editor.touch.tools')} onClick={showDrawer}>
                  <Grid2X2 size={20} />
                </button>
                {tool === 'tone' ? button('basic') : panel === Panel.Adjustments ? button('tone') : null}
                <button type="button" aria-label={t('editor.externalEdit.done')} onClick={() => open(null)}>
                  <Check size={22} />
                </button>
              </div>
              {panel && (
                <div className="touch-content" key={tool}>
                  {renderPanel(panel)}
                </div>
              )}
            </div>
          ) : (
            <nav className="touch-nav">
              <div>{quick.map(button)}</div>
              <div>
                {button(Panel.Presets)}
                <button type="button" aria-haspopup="dialog" onClick={showDrawer}>
                  <Grid2X2 size={20} />
                  <span>{t('editor.touch.tools')}</span>
                </button>
                {button(Panel.Export)}
              </div>
            </nav>
          ))}
        <dialog
          className="touch-drawer"
          ref={drawer}
          onClose={() => setDrawerOpen(false)}
          aria-label={t('editor.touch.tools')}
          onClick={(e) => {
            if (e.target === e.currentTarget) drawer.current?.close();
          }}
        >
          <div className="touch-grid">
            {[
              ...quick,
              'basic' as const,
              'details' as const,
              'effects' as const,
              Panel.Presets,
              Panel.Ai,
              Panel.History,
              Panel.Metadata,
              Panel.Filmstrip,
              Panel.FolderTree,
              Panel.Tethering,
              Panel.Export,
            ].map(button)}
          </div>
        </dialog>
      </div>
    </Workspace.Provider>
  );
}

export function TouchHeader({
  back,
  history,
  compare,
  comparing,
}: {
  back: () => void;
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  compare: () => void;
  comparing: boolean;
}) {
  const workspace = useContext(Workspace);
  const { t } = useTranslation();
  if (!workspace) return null;
  return (
    <div className="touch-head">
      <button aria-label={t('editor.toolbar.tooltips.backToLibrary')} onClick={back}>
        <ArrowLeft />
      </button>
      <button aria-label={t('editor.toolbar.tooltips.undo')} disabled={!history.canUndo} onClick={history.undo}>
        <Undo2 />
      </button>
      <button aria-label={t('editor.toolbar.tooltips.redo')} disabled={!history.canRedo} onClick={history.redo}>
        <Redo2 />
      </button>
      <button aria-label={t('editor.toolbar.history')} onClick={() => workspace.open(Panel.History)}>
        <History />
      </button>
      <button aria-label={t('editor.toolbar.tooltips.compare')} aria-pressed={comparing} onClick={compare}>
        <Columns2 />
      </button>
      <button aria-label={t('export.title')} onClick={() => workspace.open(Panel.Export)}>
        <PANEL_ICONS.export />
      </button>
    </div>
  );
}

export function useToneGesture(
  setAdjustments: (value: Partial<import('../../utils/adjustments').Adjustments>) => void,
) {
  const workspace = useContext(Workspace);
  const enabled = !!workspace?.tone;
  const { t } = useTranslation();
  const [index, select] = useState(0);
  const [listing, list] = useState(false);
  const value = useEditorStore((s) => (enabled ? s.adjustments[tones[index]] : 0));
  const path = useEditorStore((s) => (enabled ? s.selectedImage?.path : undefined));
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    index: number;
    start: number;
    axis?: 'x' | 'y';
    path?: string;
  } | null>(null);
  const consumed = useRef(false);
  function finish() {
    const d = drag.current;
    drag.current = null;
    list(false);
    if (d?.axis === 'x') {
      const state = useEditorStore.getState();
      state.setEditor({ isSliderDragging: false });
      if (state.selectedImage?.path === d.path && state.adjustments[tones[d.index]] !== d.start)
        state.pushHistory(state.adjustments);
    }
  }
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('resize', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('resize', finish);
      window.removeEventListener('blur', finish);
      finish();
    };
  }, [enabled, path]);
  function down(e: PointerEvent) {
    consumed.current = !e.isPrimary;
    if (!enabled || !e.isPrimary || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) {
      finish();
      return;
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, index, start: value, path };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return false;
    const x = e.clientX - d.x,
      y = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(x, y) < 9) return true;
      consumed.current = true;
      d.axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
      if (d.axis === 'x') {
        debouncedSetHistory.flush();
        useEditorStore.getState().setEditor({ isSliderDragging: true });
      } else list(true);
    }
    if (d.axis === 'y') select(Math.min(tones.length - 1, Math.max(0, d.index + Math.round(y / 36))));
    else {
      const key = tones[d.index],
        limit = key === 'exposure' ? 5 : 100;
      const next = Number(
        Math.max(-limit, Math.min(limit, d.start + (x * limit) / e.currentTarget.clientWidth)).toFixed(
          key === 'exposure' ? 2 : 0,
        ),
      );
      if (useEditorStore.getState().adjustments[key] !== next) {
        setAdjustments({ [key]: next });
        debouncedSetHistory.cancel();
      }
    }
    return true;
  }
  const overlay = enabled && (
    <div className={'tone-readout ' + (listing ? 'tone-list' : '')} aria-live="polite">
      {tones.map(
        (key, i) =>
          (listing || i === index) && (
            <div key={key} aria-current={i === index}>
              {t(`adjustments.basic.${key}`)}{' '}
              {i === index && (
                <b>
                  {value > 0 ? '+' : ''}
                  {value}
                </b>
              )}
            </div>
          ),
      )}
    </div>
  );
  return { enabled, down, move, finish, consumed, overlay };
}
