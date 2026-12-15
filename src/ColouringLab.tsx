/**
 * Colouring Lab (#/colouring-lab): try every colouring style and its settings
 * before adding it to key 9. Nothing here prints or saves anything.
 */
import { useEffect, useMemo, useState } from 'react';
import { Palette, Shuffle, ChevronLeft, ChevronRight, Download, Copy, Check, Printer, LayoutGrid, Square } from 'lucide-react';
import { STYLES, KEY9_MIX, renderPage, styleById, type ColourOptions } from './colouring';

const SAVE_KEY = 'colouring-lab-settings';

interface LabState { styleId: string; seed: number; opts: ColourOptions; printerView: boolean; grid: boolean; showAnswer: boolean }

const loadState = (): LabState => {
  const fallback: LabState = { styleId: STYLES[0].id, seed: 1, opts: { detail: 3, lineWidth: 3, variant: 'random' }, printerView: true, grid: false, showAnswer: false };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
};

/** The same black-and-white step the kiosk uses for line art before printing. */
function toPrinterView(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 128 ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function render(styleId: string, seed: number, opts: ColourOptions, printerView: boolean) {
  const style = styleById(styleId) ?? STYLES[0];
  const t0 = performance.now();
  try {
    const canvas = renderPage(style, seed, opts);
    if (printerView) toPrinterView(canvas);
    return { url: canvas.toDataURL('image/png'), ms: performance.now() - t0, error: null as string | null, height: canvas.height };
  } catch (e) {
    return { url: '', ms: 0, error: e instanceof Error ? e.message : String(e), height: 0 };
  }
}

const DETAIL_LABELS = ['', 'Very simple', 'Simple', 'Medium', 'Detailed', 'Very detailed'];

export default function ColouringLab() {
  const [state, setState] = useState<LabState>(loadState);
  const [copied, setCopied] = useState(false);
  const { styleId, seed, opts, printerView, grid, showAnswer } = state;
  const canShowAnswer = styleId === 'colour-by-number';
  const answer = canShowAnswer && showAnswer;
  const style = styleById(styleId) ?? STYLES[0];

  useEffect(() => {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch { /* private window etc. */ }
  }, [state]);

  const set = (patch: Partial<LabState>) => setState((s) => ({ ...s, ...patch }));
  const setOpt = (patch: Partial<ColourOptions>) => setState((s) => ({ ...s, opts: { ...s.opts, ...patch } }));

  const seeds = grid ? Array.from({ length: 6 }, (_, i) => seed + i) : [seed];
  const pages = useMemo(
    () => seeds.map((sd) => ({ seed: sd, ...render(styleId, sd, { ...opts, showAnswer: answer }, printerView && !answer) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [styleId, seed, opts.detail, opts.lineWidth, opts.variant, opts.pieces, printerView, grid, answer],
  );

  const settingsText =
    `Colouring style: ${style.name}` +
    (style.variants ? `, kind: ${opts.variant === 'random' ? 'random' : opts.variant}` : '') +
    (style.pieceKinds ? `, pieces: ${opts.pieces ?? 'random'}` : '') +
    `, detail ${opts.detail}, line ${opts.lineWidth} (picture #${seed})`;

  const copySettings = async () => {
    try {
      await navigator.clipboard.writeText(settingsText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked: the text is shown on screen anyway */ }
  };

  const download = (url: string, sd: number) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${style.id}-${sd}.png`;
    a.click();
  };

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-white font-sans">
      <header className="border-b border-white/5 px-6 py-4 flex items-center gap-3 bg-[#131417]">
        <div className="w-10 h-10 rounded-xl bg-[#FF4444] flex items-center justify-center">
          <Palette className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-bold text-lg leading-tight">Colouring Lab</h1>
          <p className="text-xs text-[#8E9299]">Try styles and settings here. Nothing prints from this page.</p>
        </div>
      </header>

      <div className="flex flex-col lg:flex-row gap-6 p-6">
        {/* Controls */}
        <aside className="lg:w-80 shrink-0 space-y-6">
          <section className="bg-[#131417] border border-white/5 rounded-2xl p-4 space-y-2">
            <h2 className="text-[10px] font-mono uppercase tracking-widest text-[#8E9299] mb-2">Style</h2>
            {STYLES.map((s) => (
              <button
                key={s.id}
                onClick={() => set({ styleId: s.id, opts: { ...opts, variant: 'random', pieces: undefined } })}
                className={`w-full text-left px-3 py-2 rounded-xl border transition-all ${s.id === styleId ? 'bg-[#FF4444]/15 border-[#FF4444]/50' : 'bg-white/5 border-transparent hover:bg-white/10'}`}
              >
                <div className="text-sm font-bold">{s.name}</div>
                <div className="text-xs text-[#8E9299]">{s.blurb}</div>
              </button>
            ))}
          </section>

          <section className="bg-[#131417] border border-white/5 rounded-2xl p-4 space-y-5">
            {style.variants && (
              <label className="block">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#8E9299]">Kind</span>
                <select
                  value={opts.variant}
                  onChange={(e) => setOpt({ variant: e.target.value })}
                  className="mt-1 w-full bg-[#0A0A0B] border border-white/10 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="random">Surprise me (random)</option>
                  {style.variants.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
            )}

            {style.pieceKinds && (
              <label className="block">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#8E9299]">Pieces</span>
                <select
                  value={opts.pieces ?? 'random'}
                  onChange={(e) => setOpt({ pieces: e.target.value === 'random' ? undefined : e.target.value })}
                  className="mt-1 w-full bg-[#0A0A0B] border border-white/10 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="random">Surprise me (random)</option>
                  {style.pieceKinds.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
            )}

            <label className="block">
              <div className="flex justify-between text-[10px] font-mono uppercase tracking-widest text-[#8E9299]">
                <span>Detail</span><span className="text-white">{DETAIL_LABELS[opts.detail]}</span>
              </div>
              <input type="range" min={1} max={5} value={opts.detail} onChange={(e) => setOpt({ detail: +e.target.value })} className="w-full accent-[#FF4444]" />
            </label>

            <label className="block">
              <div className="flex justify-between text-[10px] font-mono uppercase tracking-widest text-[#8E9299]">
                <span>Line thickness</span><span className="text-white">{opts.lineWidth}</span>
              </div>
              <input type="range" min={2} max={5} value={opts.lineWidth} onChange={(e) => setOpt({ lineWidth: +e.target.value })} className="w-full accent-[#FF4444]" />
            </label>

            {canShowAnswer && (
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={showAnswer} onChange={(e) => set({ showAnswer: e.target.checked })} className="accent-[#FF4444]" />
                Show the answer (coloured in)
              </label>
            )}

            <div className="flex gap-2">
              <button onClick={() => set({ printerView: !printerView })} className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs border ${printerView ? 'bg-white/10 border-white/20' : 'border-white/10 text-[#8E9299]'}`}>
                <Printer className="w-4 h-4" /> {printerView ? 'Printer view' : 'Screen view'}
              </button>
              <button onClick={() => set({ grid: !grid })} className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs border border-white/10">
                {grid ? <LayoutGrid className="w-4 h-4" /> : <Square className="w-4 h-4" />} {grid ? 'Six at once' : 'One at a time'}
              </button>
            </div>
          </section>

          <section className="bg-[#131417] border border-white/5 rounded-2xl p-4 space-y-3">
            <h2 className="text-[10px] font-mono uppercase tracking-widest text-[#8E9299]">Key 9 prints right now</h2>
            <ul className="text-sm space-y-1">
              {KEY9_MIX.map((e, i) => {
                const total = KEY9_MIX.reduce((s, x) => s + x.weight, 0);
                return (
                  <li key={i} className="flex justify-between">
                    <span>{styleById(e.style)?.name ?? e.style}{e.variant ? ` – ${e.variant}` : ''}</span>
                    <span className="text-[#8E9299]">{Math.round((e.weight / total) * 100)}%</span>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-[#8E9299]">Found one you like? Copy its settings and send them to Claude to add it to key 9.</p>
            <div className="text-xs font-mono bg-[#0A0A0B] rounded-lg p-2 text-[#c9cbd1]">{settingsText}</div>
            <button onClick={copySettings} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs bg-white/10 hover:bg-white/15">
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Copied' : 'Copy settings'}
            </button>
          </section>
        </aside>

        {/* Preview */}
        <main className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button onClick={() => set({ seed: Math.max(1, seed - (grid ? 6 : 1)) })} className="flex items-center gap-1 px-3 py-2 rounded-full bg-white/5 hover:bg-white/10 text-sm">
              <ChevronLeft className="w-4 h-4" /> Back
            </button>
            <button onClick={() => set({ seed: 1 + Math.floor(Math.random() * 99999) })} className="flex items-center gap-2 px-5 py-2 rounded-full bg-[#FF4444] hover:bg-[#FF5555] text-sm font-bold">
              <Shuffle className="w-4 h-4" /> New picture
            </button>
            <button onClick={() => set({ seed: seed + (grid ? 6 : 1) })} className="flex items-center gap-1 px-3 py-2 rounded-full bg-white/5 hover:bg-white/10 text-sm">
              Next <ChevronRight className="w-4 h-4" />
            </button>
            <label className="flex items-center gap-2 text-xs text-[#8E9299] ml-2">
              Picture #
              <input type="number" min={1} value={seed} onChange={(e) => set({ seed: Math.max(1, +e.target.value || 1) })} className="w-24 bg-[#131417] border border-white/10 rounded-lg px-2 py-1 text-white" />
            </label>
          </div>

          <div className={grid ? 'grid grid-cols-2 xl:grid-cols-3 gap-4' : 'flex justify-center'}>
            {pages.map((p) => (
              <figure key={p.seed} className="bg-[#131417] border border-white/5 rounded-2xl p-3">
                {p.error ? (
                  <div className="text-sm text-red-400 p-6">This one broke: {p.error}</div>
                ) : (
                  <img
                    src={p.url}
                    alt={`${style.name} picture ${p.seed}`}
                    onClick={() => grid && set({ seed: p.seed, grid: false })}
                    className={`bg-white rounded shadow-lg w-full ${grid ? 'cursor-zoom-in' : 'max-w-[576px]'}`}
                    style={{ imageRendering: printerView ? 'pixelated' : 'auto' }}
                  />
                )}
                <figcaption className="flex items-center justify-between mt-2 text-xs text-[#8E9299]">
                  <span>#{p.seed} · {Math.round(p.ms)} ms · {(p.height / 8).toFixed(0)} mm long</span>
                  {!p.error && (
                    <button onClick={() => download(p.url, p.seed)} className="flex items-center gap-1 hover:text-white">
                      <Download className="w-3 h-3" /> Save
                    </button>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
