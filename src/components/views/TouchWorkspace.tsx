import { createContext, useEffect, useState, useRef, useContext, type ReactNode, type PointerEvent } from 'react';
import {
  ChevronDown,
  X,
  Thermometer,
  Film,
  Blend,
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
import { useEditorStore, debouncedSetHistory, canvasToolState } from '../../store/useEditorStore';
import { PANEL_ICONS, PANEL_TITLES } from '../panel/PanelSwitcher';
import { createPortal } from 'react-dom';
import {
  ADJUSTMENT_SECTIONS,
  CROP_GEOMETRY_KEYS,
  INITIAL_ADJUSTMENTS,
  getAdjustmentToolOrder,
  type Adjustments,
} from '../../utils/adjustments';
import { isSameValue } from '../../utils/editHistory';
import './touch.css';

const sections = {
  basic: SlidersHorizontal,
  curves: Spline,
  color: Palette,
  details: Focus,
  effects: WandSparkles,
  whiteBalance: Thermometer,
  negativeConversion: Film,
  grain: Blend,
};
type Section = keyof typeof sections;
type Tool = Panel | Section | 'tone';
const tones = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'brightness'] as const;
const Workspace = createContext<{
  tone: boolean;
  open: (tool: Tool | null) => void;
  ruler: HTMLDivElement | null;
  section: Section | null;
} | null>(null);
export const useTouchWorkspace = () => !!useContext(Workspace);
export function TouchTabs({
  labels,
  active,
  onSelect,
}: {
  labels: string[];
  active: number;
  onSelect: (i: number) => void;
}) {
  return (
    <div
      className="tool-tabs"
      ref={(node) => {
        const target = node?.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
        if (node && target && node.dataset.active !== String(active)) {
          node.dataset.active = String(active);
          node.scrollLeft = target.offsetLeft - (node.clientWidth - target.offsetWidth) / 2;
        }
      }}
    >
      {labels.map((label, i) => (
        <button key={label} type="button" aria-pressed={i === active} onClick={() => onSelect(i)}>
          {label}
        </button>
      ))}
    </div>
  );
}
export const useTouchSection = () => useContext(Workspace)?.section;
const quick: Tool[] = ['tone', 'curves', 'color', Panel.Crop, Panel.Masks];
const categories = {
  enhance: ['tone', 'whiteBalance', 'curves', 'color', 'details', 'basic'],
  correct: [Panel.Crop, Panel.Masks, 'negativeConversion', Panel.Ai],
  style: [Panel.Presets, 'effects', 'grain'],
} satisfies Record<string, Tool[]>;
const allTools: Tool[] = [
  ...Object.values(categories).flat(),
  Panel.History,
  Panel.Metadata,
  Panel.Filmstrip,
  Panel.FolderTree,
  Panel.Tethering,
  Panel.Export,
];
function snapshot() {
  const {
    selectedImage,
    adjustments,
    historyIndex,
    historyLabels,
    historySteps,
    history,
    activeMaskContainerId,
    activeMaskId,
    activeAiPatchContainerId,
    activeAiSubMaskId,
  } = useEditorStore.getState();
  return {
    path: selectedImage?.path,
    state: {
      adjustments,
      historyIndex,
      historyLabels,
      historySteps,
      history,
      activeMaskContainerId,
      activeMaskId,
      activeAiPatchContainerId,
      activeAiSubMaskId,
    },
  };
}
function group(key: string): Tool | null {
  if (tones.some((t) => t === key)) return 'tone';
  if (['whiteBalance', 'temperature', 'tint'].includes(key)) return 'whiteBalance';
  if (key.startsWith('negative')) return 'negativeConversion';
  if (key.startsWith('grain')) return 'grain';
  if (CROP_GEOMETRY_KEYS.some((k) => k === key)) return Panel.Crop;
  if (key === 'masks') return Panel.Masks;
  if (key === 'aiPatches') return Panel.Ai;
  return (
    (Object.keys(ADJUSTMENT_SECTIONS) as Section[]).find(
      (s) => s in sections && ADJUSTMENT_SECTIONS[s].includes(key),
    ) ?? null
  );
}
function AppliedTools({ button }: { button: (id: Tool) => ReactNode }) {
  const { t } = useTranslation();
  const current = useEditorStore((s) => s.adjustments);
  const history = useEditorStore((s) => s.history);
  const index = useEditorStore((s) => s.historyIndex);
  const base = history[0] ?? INITIAL_ADJUSTMENTS;
  const groups = new Map<Tool, number>();
  for (const key of Object.keys(current)) {
    const tool = group(key);
    if (!tool || isSameValue(current[key], base[key])) continue;
    let step = index;
    while (step > 0 && history[step - 1] && isSameValue(current[key], history[step - 1]?.[key])) step--;
    groups.set(tool, Math.max(step, groups.get(tool) ?? 0));
  }
  return (
    <div className="applied-tools">
      {groups.size ? (
        Array.from(groups)
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => button(id))
      ) : (
        <p className="p-4">{t('editor.history.empty')}</p>
      )}
    </div>
  );
}
export function useSectionTools(name: string, hidden: string[]) {
  const section = useTouchSection();
  if (!section) return hidden;
  const special = ['whiteBalance', 'negativeConversion', 'grain'];
  return special.includes(section) ? getAdjustmentToolOrder(name).filter((id) => id !== section) : special;
}
export function TouchWorkspace({
  children,
  renderPanel,
}: {
  children: ReactNode;
  renderPanel: (panel: Panel) => ReactNode;
}) {
  const { t } = useTranslation();
  const [tool, setTool] = useState<Tool | null>(null);
  const [ruler, setRuler] = useState<HTMLDivElement | null>(null);
  const entry = useRef<ReturnType<typeof snapshot> | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | keyof typeof categories>('all');
  const [journal, setJournal] = useState(false);
  const full = useUIStore((s) => s.isFullScreen);
  const request = useUIStore((s) => s.panelRequest);
  const lastRequest = useRef(request);
  const section = tool && tool in sections ? (tool as Section) : null;
  const panel = tool && tool !== 'tone' ? (section ? Panel.Adjustments : (tool as Panel)) : null;
  const editable =
    panel === Panel.Adjustments ||
    tool === 'tone' ||
    tool === Panel.Masks ||
    tool === Panel.Crop ||
    tool === Panel.Ai ||
    tool === Panel.Presets;
  function open(next: Tool | null) {
    debouncedSetHistory.flush();
    if (tool)
      useEditorStore.getState().setEditor({ ...canvasToolState(), isStraightenActive: false, liveRotation: null });
    entry.current = next ? snapshot() : null;
    setDrawerOpen(false);
    setJournal(false);
    if (next === Panel.Adjustments) next = 'tone';
    const activePanel =
      !next || next in sections || next === 'tone' || next === Panel.Filmstrip ? Panel.Adjustments : (next as Panel);
    const ui = useUIStore.getState();
    ui.setPanel(activePanel);
    lastRequest.current = useUIStore.getState().panelRequest;
    if (useUIStore.getState().activePanel !== activePanel) ui.setUI({ activePanel });
    setTool(next);
  }
  function cancel() {
    const saved = entry.current;
    const editor = useEditorStore.getState();
    if (editable && saved && saved.path === editor.selectedImage?.path) {
      debouncedSetHistory.cancel();
      editor.setEditor({ ...saved.state, showOriginal: false, previewOverride: null, isSliderDragging: false });
    }
    open(null);
  }
  function showDrawer() {
    setSearch('');
    setCategory('all');
    setDrawerOpen(true);
  }
  useModalGate(drawerOpen, () => setDrawerOpen(false));
  useEffect(() => {
    if (lastRequest.current !== request) {
      const next = useUIStore.getState().activePanel;
      open(tool === Panel.Crop && next === Panel.Adjustments ? null : next);
    }
  }, [request]);
  useEffect(() => {
    open(null);
  }, []);
  function labelFor(id: Tool) {
    switch (id) {
      case 'tone':
        return t('editor.touch.tone');
      case 'basic':
        return t('adjustments.basic.toneMapper');
      case 'whiteBalance':
        return t('adjustments.color.whiteBalance');
      case 'negativeConversion':
        return t('adjustments.details.negativeConversion');
      case 'grain':
        return t('adjustments.effects.grain');
      case Panel.Crop:
        return t('editor.touch.crop');
      case Panel.Masks:
        return t('editor.masks.masksTitle');
      case 'curves':
        return t('editor.adjustments.sections.curves');
      case 'details':
        return t('editor.adjustments.sections.details');
      case 'color':
        return t('editor.adjustments.sections.color');
      case 'effects':
        return t('editor.adjustments.sections.effects');
      default:
        return t(PANEL_TITLES[id]);
    }
  }
  const choices: Tool[] = category === 'all' ? allTools : categories[category];
  function button(id: Tool) {
    const Icon = id === 'tone' ? Sun : id in sections ? sections[id as Section] : PANEL_ICONS[id as Panel];
    const label = labelFor(id);
    return (
      <button type="button" key={id} aria-label={label} onClick={() => open(id)}>
        <Icon size={20} />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <Workspace.Provider value={{ tone: tool === 'tone' && !full, open, ruler, section }}>
      <div className="touch-studio">
        <div className="touch-stage">{children}</div>
        {!full &&
          (drawerOpen ? (
            <div className="touch-drawer" role="dialog" aria-label={t('editor.touch.tools')}>
              <div className="catalog-search">
                <input
                  type="search"
                  placeholder={t('editor.touch.search')}
                  aria-label={t('editor.touch.search')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button aria-label={t('modals.collage.close')} onClick={() => setDrawerOpen(false)}>
                  <X />
                </button>
              </div>
              <div className="catalog-tabs">
                {(['all', 'enhance', 'correct', 'style'] as const).map((key) => (
                  <button key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>
                    {t(`editor.touch.${key}`)}
                  </button>
                ))}
              </div>
              <div className="touch-grid">
                {choices
                  .filter((id) => labelFor(id).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
                  .map(button)}
              </div>
            </div>
          ) : tool ? (
            <div className={panel ? 'touch-inspector' : 'touch-tuning'} data-tool={tool}>
              <div className="touch-actions">
                <button aria-label={editable ? t('modals.collage.cancel') : t('modals.collage.close')} onClick={cancel}>
                  <X size={21} />
                </button>
                <strong>{labelFor(tool)}</strong>
                {tool === Panel.History && (
                  <button
                    aria-pressed={journal}
                    aria-label={t('editor.toolbar.history')}
                    onClick={() => setJournal(!journal)}
                  >
                    <History size={19} />
                  </button>
                )}
                <button aria-label={t('editor.externalEdit.done')} onClick={() => open(null)}>
                  <Check size={22} />
                </button>
              </div>
              {panel ? (
                <div className="touch-content" key={tool}>
                  {tool === Panel.History && !journal ? <AppliedTools button={button} /> : renderPanel(panel)}
                </div>
              ) : (
                <div ref={setRuler} />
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
    if (e.pointerType !== 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, index, start: value, path };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return false;
    const x = e.clientX - d.x,
      y = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(x, y) < 9) return true;
      if (e.currentTarget.role === 'slider' && Math.abs(y) > Math.abs(x)) {
        drag.current = null;
        return true;
      }
      consumed.current = true;
      choose(false);
      d.axis = e.currentTarget.role === 'slider' || Math.abs(x) > Math.abs(y) ? 'x' : 'y';
      if (d.axis === 'x') {
        debouncedSetHistory.flush();
        useEditorStore.getState().setEditor({ isSliderDragging: true });
      } else list(true);
    }
    if (d.axis === 'y') {
      const next = Math.min(tones.length - 1, Math.max(0, d.index - Math.round(y / 40)));
      select(next);
      if ((next === 0 && y > 0) || (next === tones.length - 1 && y < 0)) {
        d.index = next;
        d.y = e.clientY;
      }
    } else {
      const key = tones[d.index],
        limit = range(key);
      const delta = (x * limit) / e.currentTarget.clientWidth;
      const next =
        d.start !== 0 && Math.abs(d.start + delta) < limit * 0.008
          ? 0
          : Number(Math.max(-limit, Math.min(limit, d.start + delta)).toFixed(limit === 5 ? 2 : 0));
      if (useEditorStore.getState().adjustments[key] !== next) {
        setAdjustments({ [key]: next });
        debouncedSetHistory.cancel();
      }
    }
    return true;
  }
  function range(key: string) {
    return key === 'exposure' || key === 'brightness' ? 5 : 100;
  }
  const values = useEditorStore((s) => (enabled ? s.adjustments : null));
  const key = tones[index],
    limit = range(key),
    step = limit === 5 ? 0.01 : 1;
  const format = (name: string, v: number) =>
    (v > 0 ? '+' : '') + v.toFixed(range(name) === 5 ? 2 : 0) + (name === 'exposure' ? ' EV' : '');
  const pos = 50 + (value * 50) / limit;
  const [choosing, choose] = useState(false);
  useEffect(() => {
    choose(false);
  }, [enabled]);
  const overlay = enabled && workspace?.ruler && values && (
    <>
      {(listing || choosing) && (
        <div className={choosing ? 'tone-menu tone-picker' : 'tone-menu'} onClick={() => choose(false)}>
          {listing && <div className="tone-band" aria-hidden="true" />}
          <div className="tone-rows" style={{ transform: `translateY(${-index * 40 - 20}px)` }}>
            {tones.map((name, i) => (
              <button key={name} aria-current={index === i} onClick={() => select(i)}>
                <span>{t(`adjustments.basic.${name}`)}</span>
                <b>{format(name, values[name])}</b>
              </button>
            ))}
          </div>
        </div>
      )}
      {createPortal(
        <div className="tone-scale">
          <button onClick={() => choose(!choosing)} aria-expanded={choosing}>
            {t(`adjustments.basic.${key}`)}
            <ChevronDown className="inline ms-1" size={16} />
          </button>
          <div
            className="tone-ruler"
            role="slider"
            tabIndex={0}
            aria-label={t(`adjustments.basic.${key}`)}
            aria-valuenow={value}
            aria-valuemin={-limit}
            aria-valuemax={limit}
            aria-valuetext={format(key, value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                select(Math.min(tones.length - 1, Math.max(0, index + (e.key === 'ArrowUp' ? 1 : -1))));
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home')
                setAdjustments({
                  [key]:
                    e.key === 'Home'
                      ? 0
                      : Number(
                          Math.min(limit, Math.max(-limit, value + (e.key === 'ArrowRight' ? step : -step))).toFixed(2),
                        ),
                });
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
            onPointerDown={(e) => {
              choose(false);
              down(e);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (drag.current) move(e);
            }}
            onPointerUp={finish}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
          >
            <span style={{ left: Math.min(50, pos) + '%', width: Math.abs(pos - 50) + '%' }} />
            <i style={{ left: pos + '%' }} />
            <b style={{ left: `clamp(40px,${pos}%,100% - 40px)` }}>{format(key, value)}</b>
            <small>0</small>
          </div>
        </div>,
        workspace.ruler,
      )}
    </>
  );
  return { enabled, down, move, finish, consumed, overlay };
}
