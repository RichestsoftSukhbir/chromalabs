'use client';

import { Hint } from '@/components/ui/Hint';
import { useState, type ReactNode } from 'react';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Slider } from '@/components/ui/Slider';
import { Segmented } from '@/components/ui/Segmented';
import { CurveEditor } from './CurveEditor';
import { ColorWheel } from './ColorWheel';
import { Scopes } from './Scopes';
import { EditCoach } from './EditCoach';
import { GradeBrain } from './GradeBrain';
import { ReferenceMatch, type ReferenceRequest } from './ReferenceMatch';
import { SmartGrade } from './SmartGrade';
import { CropPanel, HealPanel, MaskPanel } from './ToolPanels';
import { isAllowed, toolAllowed, useEditor, usePrefs, useShownRecipe, type SectionId, type Tool } from '@/store/editor';
import { CONTROLS, GRADE_ZONES, HSL_BANDS, PROFILES, defaultRecipe, type SliderKey } from '@/lib/recipe/recipe';
import { identityCurve, type CurveChannel } from '@/lib/engine/curves';
import { applyAutoStraighten, applyAutoTone, autoWhiteBalance } from '@/lib/editor-actions';

const AXIS: Partial<Record<SliderKey, string>> = {
  temp: 'linear-gradient(90deg,#4a6fb0,#8a8a8a 50%,#c89a3c)',
  tint: 'linear-gradient(90deg,#4f9a5a,#8a8a8a 50%,#b2589e)',
  glowWarmth: 'linear-gradient(90deg,#6f9ad8,#8a8a8a 50%,#d8a050)',
  calShadowTint: 'linear-gradient(90deg,#4f9a5a,#8a8a8a 50%,#b2589e)',
  calRedHue: 'linear-gradient(90deg,#c0407a,#d04a40 50%,#d08a3a)',
  calGreenHue: 'linear-gradient(90deg,#9ab040,#4aa050 50%,#40a898)',
  calBlueHue: 'linear-gradient(90deg,#40a0b8,#4a6ad0 50%,#8a58c8)',
};

/** Which section each slider lives in, for lesson restrictions. */
const SECTION_OF: Partial<Record<SliderKey, SectionId>> = {};
const SECTION_KEYS: Record<SectionId, SliderKey[]> = {
  basic: ['profileAmount', 'temp', 'tint', 'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'texture', 'clarity', 'dehaze', 'vibrance', 'saturation'],
  curves: ['pcHighlights', 'pcLights', 'pcDarks', 'pcShadows', 'pcSplit1', 'pcSplit2', 'pcSplit3'],
  mixer: [], grading: [],
  detail: ['sharpenAmount', 'sharpenRadius', 'sharpenDetail', 'sharpenMasking', 'nrLuma', 'nrLumaDetail', 'nrColor', 'nrColorDetail'],
  optics: ['lensDistortion', 'lensVignette', 'lensVignetteMid', 'caRed', 'caBlue', 'defringePurple', 'defringeGreen'],
  geometry: ['straighten', 'geoVertical', 'geoHorizontal', 'geoRotate', 'geoAspect', 'geoScale', 'geoOffsetX', 'geoOffsetY'],
  effects: ['vignette', 'vignetteMid', 'vignetteRound', 'vignetteFeather', 'vignetteHighlights', 'grain', 'grainSize', 'grainRough', 'glow', 'glowThreshold', 'glowRadius', 'glowWarmth', 'lensBlur', 'lensBlurX', 'lensBlurY', 'lensBlurRange', 'lensBlurLinear', 'lensBlurAngle', 'motionBlur', 'motionAngle'],
  calibration: ['calShadowTint', 'calRedHue', 'calRedSat', 'calGreenHue', 'calGreenSat', 'calBlueHue', 'calBlueSat'],
};
for (const [sec, keys] of Object.entries(SECTION_KEYS)) for (const k of keys) SECTION_OF[k] = sec as SectionId;

const live = (fn: Parameters<ReturnType<typeof useEditor.getState>['live']>[0]) => useEditor.getState().live(fn);
const commit = (label: string) => useEditor.getState().commit(label);

export function Ctl({ k, label }: { k: SliderKey; label?: string }) {
  const value = useEditor((s) => (s.preview ?? s.recipe)[k]);
  const restriction = useEditor((s) => s.restriction);
  const pinned = usePrefs((s) => s.favorites.includes(k));
  const section = SECTION_OF[k] ?? 'basic';
  if (!isAllowed(restriction, section, k)) return null;
  const c = CONTROLS[k];
  const signed = c.signed ?? c.min < 0;
  return (
    <Slider
      label={label ?? c.label}
      value={value}
      min={c.min} max={c.max} step={c.step} def={c.def} digits={c.digits ?? 0}
      track={AXIS[k] ?? (signed ? 'center' : 'start')}
      signed={signed}
      onChange={(v) => live((r) => { r[k] = v; })}
      onCommit={() => commit(c.label)}
      pinned={pinned}
      onPin={restriction ? undefined : () => usePrefs.getState().toggleFavorite(k)}
    />
  );
}

function Section({ id, title, icon, children, tools }: { id: SectionId; title: string; icon: IconName; children: ReactNode; tools?: ReactNode }) {
  const restriction = useEditor((s) => s.restriction);
  const stored = usePrefs((s) => s.openSections[id]);
  const [forced] = useState(() => !!restriction && isAllowed(restriction, id));
  const open = stored ?? forced;
  if (!isAllowed(restriction, id)) return null;
  return (
    <section className="sec" data-sec={id}>
      <div className="sec-bar" data-tour={id === 'basic' ? 'adjust' : undefined}>
        <button type="button" className="sec-head" aria-expanded={open} aria-controls={`sec-${id}`} onClick={() => usePrefs.getState().setSectionOpen(id, !open)}>
          <span className="sec-chev"><Icon name="caretDown" size={12} /></span>
          <Icon name={icon} size={14} className="sec-icon" />
          <span className="sec-title">{title}</span>
        </button>
        {tools}
        <Hint text={`Reset ${title}`}><button type="button" className="icon-btn icon-btn-sm sec-reset" aria-label={`Reset ${title}`} onClick={() => resetSection(id, title)}>
          <Icon name="reset" size={14} />
        </button></Hint>
      </div>
      {open && <div className="sec-body" id={`sec-${id}`}>{children}</div>}
    </section>
  );
}

function resetSection(id: SectionId, title: string) {
  const d = defaultRecipe();
  live((r) => {
    for (const k of SECTION_KEYS[id]) r[k] = d[k];
    if (id === 'basic') r.profile = d.profile;
    if (id === 'curves') r.curves = d.curves;
    if (id === 'mixer') { r.hsl = d.hsl; r.bw = d.bw; }
    if (id === 'grading') r.grading = d.grading;
    if (id === 'geometry') r.crop = d.crop;
  });
  commit(`Reset ${title.toLowerCase()}`);
}

function Group({ label, tools, children }: { label?: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <div className="grp">
      {(label || tools) && <div className="grp-row"><span className="grp-label">{label}</span>{tools && <span className="grp-tools">{tools}</span>}</div>}
      {children}
    </div>
  );
}

const keysAllowed = (keys: SliderKey[]) => {
  const r = useEditor.getState().restriction;
  return keys.some((k) => isAllowed(r, SECTION_OF[k] ?? 'basic', k));
};

// ---------- sections ----------
function BasicSection() {
  const profile = useEditor((s) => (s.preview ?? s.recipe).profile);
  const picking = useEditor((s) => s.picking);
  const restriction = useEditor((s) => s.restriction);
  useEditor((s) => s.restriction); // re-render when restrictions change
  return (
    <Section id="basic" title="Light and color" icon="basic">
      {!restriction && (
        <Group label="Profile">
          <div className="row-select">
            <label className="sr-only" htmlFor="profile">Profile</label>
            <FieldSelect id="profile" label="Color profile" value={profile}
              options={PROFILES.map((item) => ({ value: item.id, label: item.label }))}
              onChange={(value) => { live((recipe) => { recipe.profile = value; }); commit('Profile'); }} />
            <p className="profile-help">{PROFILES.find((item) => item.id === profile)?.note}</p>
          </div>
          {profile !== 'color' && <Ctl k="profileAmount" />}
        </Group>
      )}
      {keysAllowed(['temp', 'tint']) && (
        <Group label="White balance" tools={<>
          <button type="button" className="chip chip-sm" onClick={autoWhiteBalance}>Auto</button>
          <Hint text="Pick a neutral point · W"><button type="button" className="icon-btn icon-btn-sm" aria-pressed={picking} aria-label="Pick a neutral point on the photo"
            onClick={() => useEditor.getState().setPicking(!picking)}><Icon name="pipette" size={14} /></button></Hint>
        </>}>
          <Ctl k="temp" /><Ctl k="tint" />
        </Group>
      )}
      {keysAllowed(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks']) && (
        <Group label="Tone" tools={!restriction ? <Hint text="Set tone from the histogram"><button type="button" className="chip chip-sm" onClick={applyAutoTone}>Auto</button></Hint> : undefined}>
          {(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}
        </Group>
      )}
      {keysAllowed(['texture', 'clarity', 'dehaze', 'vibrance', 'saturation']) && (
        <Group label="Presence">
          {(['texture', 'clarity', 'dehaze', 'vibrance', 'saturation'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}
        </Group>
      )}
    </Section>
  );
}

function CurvesSection() {
  const [mode, setMode] = useState<'point' | 'parametric'>('point');
  const [ch, setCh] = useState<CurveChannel>('rgb');
  const points = useShownRecipe().curves[ch];
  const histogram = useEditor((s) => s.histogram);
  return (
    <Section id="curves" title="Tone curve" icon="curve">
      <div className="grp">
        <Segmented label="Curve type" value={mode} onChange={setMode} options={[{ value: 'point', label: 'Point curve' }, { value: 'parametric', label: 'Parametric' }]} />
      </div>
      {mode === 'point' ? (
        <div className="grp">
          <Segmented<CurveChannel> label="Curve channel" value={ch} onChange={setCh}
            options={[{ value: 'rgb', label: 'RGB' }, { value: 'r', label: 'Red' }, { value: 'g', label: 'Green' }, { value: 'b', label: 'Blue' }]} />
          <CurveEditor key={ch} points={points} channel={ch} histogram={histogram}
            onChange={(pts) => live((r) => { r.curves[ch] = pts; })}
            onCommit={() => commit({ rgb: 'RGB curve', r: 'Red curve', g: 'Green curve', b: 'Blue curve' }[ch])} />
          <div className="curve-foot">
            <span className="muted">Drag a point off to remove it</span>
            <button type="button" className="chip chip-sm" onClick={() => { live((r) => { r.curves[ch] = identityCurve(); }); commit('Curve reset'); }}>Reset channel</button>
          </div>
        </div>
      ) : (
        <div className="grp">
          {(['pcHighlights', 'pcLights', 'pcDarks', 'pcShadows'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}
          <div className="grp-label grp-sub">Region splits</div>
          {(['pcSplit1', 'pcSplit2', 'pcSplit3'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}
        </div>
      )}
    </Section>
  );
}

type HslMode = 'h' | 's' | 'l';
function MixerSection() {
  const [mode, setMode] = useState<HslMode>('h');
  const r = useShownRecipe();
  const mono = r.profile === 'monochrome';
  const word = { h: 'hue', s: 'saturation', l: 'luminance' }[mode];
  return (
    <Section id="mixer" title={mono ? 'B&W mixer' : 'Color mixer'} icon="mixer">
      {!mono && (
        <div className="grp">
          <Segmented<HslMode> label="Color mixer property" value={mode} onChange={setMode}
            options={[{ value: 'h', label: 'Hue' }, { value: 's', label: 'Saturation' }, { value: 'l', label: 'Luminance' }]} />
        </div>
      )}
      <div className="grp">
        {HSL_BANDS.map((b, i) => {
          const prev = HSL_BANDS[(i + 7) % 8].swatch, next = HSL_BANDS[(i + 1) % 8].swatch;
          const track = mono ? `linear-gradient(90deg, #1a1a1a, ${b.swatch} 50%, #f0f0f0)`
            : mode === 'h' ? `linear-gradient(90deg, ${prev}, ${b.swatch} 50%, ${next})`
            : mode === 's' ? `linear-gradient(90deg, #808080, ${b.swatch})`
            : `linear-gradient(90deg, #1a1a1a, ${b.swatch} 50%, #f0f0f0)`;
          return (
            <Slider key={b.id}
              label={<><i className="swatch" style={{ background: b.swatch }} aria-hidden="true" />{b.label}</>}
              ariaLabel={mono ? `${b.label} grey level` : `${b.label} ${word}`}
              value={mono ? r.bw[i] : r.hsl[i][mode]} min={-100} max={100} track={track}
              onChange={(v) => live((x) => { if (mono) x.bw[i] = v; else x.hsl[i][mode] = v; })}
              onCommit={() => commit(mono ? `B&W ${b.label}` : `${b.label} ${word}`)}
            />
          );
        })}
      </div>
      {mono && <p className="hint">In black and white, each slider sets how light or dark that color turns into grey.</p>}
    </Section>
  );
}

type GradeMode = '3way' | 'shadows' | 'midtones' | 'highlights' | 'global';
function GradingSection() {
  const [mode, setMode] = useState<GradeMode>('3way');
  const g = useShownRecipe().grading;
  const zones = mode === '3way' ? (['shadows', 'midtones', 'highlights'] as const) : ([mode] as (typeof GRADE_ZONES)[number][]);
  return (
    <Section id="grading" title="Color grading" icon="grading">
      <div className="grp">
        <Segmented<GradeMode> label="Grading view" value={mode} onChange={setMode} className="seg-xs"
          options={[{ value: '3way', label: '3-way' }, { value: 'shadows', label: 'Shadows' }, { value: 'midtones', label: 'Mids' }, { value: 'highlights', label: 'Highs' }, { value: 'global', label: 'Global' }]} />
      </div>
      <div className={mode === '3way' ? 'wheels' : 'wheels wheels-one'}>
        {zones.map((z) => {
          const label = z[0].toUpperCase() + z.slice(1);
          return (
            <div className="wheel-col" key={z}>
              <ColorWheel label={label} hue={g[z].hue} sat={g[z].sat}
                onChange={(v) => live((r) => { r.grading[z].hue = v.hue; r.grading[z].sat = v.sat; })}
                onCommit={() => commit(`${label} color`)} />
              <Slider compact label="Luminance" ariaLabel={`${label} luminance`} value={g[z].lum} min={-100} max={100}
                onChange={(v) => live((r) => { r.grading[z].lum = v; })} onCommit={() => commit(`${label} luminance`)} />
            </div>
          );
        })}
      </div>
      <div className="grp">
        <Slider label="Blending" value={g.blend} min={0} max={100} def={50} track="start" signed={false}
          onChange={(v) => live((r) => { r.grading.blend = v; })} onCommit={() => commit('Grading blending')} />
        <Slider label="Balance" value={g.balance} min={-100} max={100}
          onChange={(v) => live((r) => { r.grading.balance = v; })} onCommit={() => commit('Grading balance')} />
      </div>
      <p className="hint">Drag a wheel to tint that tonal range. Hold Shift to change only the amount, double-click to clear.</p>
    </Section>
  );
}

function DetailSection() {
  return (
    <Section id="detail" title="Detail" icon="detail">
      <Group label="Sharpening">{(['sharpenAmount', 'sharpenRadius', 'sharpenDetail', 'sharpenMasking'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
      <Group label="Noise reduction">{(['nrLuma', 'nrLumaDetail', 'nrColor', 'nrColorDetail'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
      <p className="hint">Zoom to 100% to judge sharpening and noise. Raise Masking to sharpen edges only.</p>
    </Section>
  );
}

function OpticsSection() {
  return (
    <Section id="optics" title="Lens corrections" icon="lens">
      <Group label="Distortion and vignetting">{(['lensDistortion', 'lensVignette', 'lensVignetteMid'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
      <Group label="Chromatic aberration">{(['caRed', 'caBlue'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
      <Group label="Defringe">{(['defringePurple', 'defringeGreen'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
    </Section>
  );
}

function GeometrySection() {
  const restriction = useEditor((s) => s.restriction);
  return (
    <Section id="geometry" title="Geometry" icon="geometry">
      <Group label="Level" tools={!restriction ? <Hint text="Level the strongest lines"><button type="button" className="chip chip-sm" onClick={applyAutoStraighten}>Auto</button></Hint> : undefined}>
        <Ctl k="straighten" />
      </Group>
      <Group label="Perspective">{(['geoVertical', 'geoHorizontal', 'geoRotate', 'geoAspect', 'geoScale', 'geoOffsetX', 'geoOffsetY'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
    </Section>
  );
}

function EffectsSection() {
  const linear = useEditor((s) => (s.preview ?? s.recipe).lensBlurLinear > 0.5);
  return (
    <Section id="effects" title="Effects" icon="effects">
      <Group label="Vignette">{(['vignette', 'vignetteMid', 'vignetteRound', 'vignetteFeather', 'vignetteHighlights'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
      <Group label="Grain">{(['grain', 'grainSize', 'grainRough'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
      <Group label="Glow">{(['glow', 'glowThreshold', 'glowRadius', 'glowWarmth'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
      <Group label="Lens blur" tools={
        <Segmented label="Focus shape" value={linear ? 'linear' : 'radial'} className="seg-xs"
          onChange={(v) => { live((r) => { r.lensBlurLinear = v === 'linear' ? 1 : 0; }); commit('Lens blur focus'); }}
          options={[{ value: 'radial', label: 'Spot' }, { value: 'linear', label: 'Band' }]} />
      }>
        {(['lensBlur', 'lensBlurX', 'lensBlurY', 'lensBlurRange'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}
        {linear && <Ctl k="lensBlurAngle" />}
      </Group>
      <Group label="Motion blur">{(['motionBlur', 'motionAngle'] as SliderKey[]).map((k) => <Ctl key={k} k={k} />)}</Group>
    </Section>
  );
}

function CalibrationSection() {
  return (
    <Section id="calibration" title="Calibration" icon="calibration">
      <Group label="Shadows"><Ctl k="calShadowTint" label="Tint" /></Group>
      <Group label="Red primary"><Ctl k="calRedHue" label="Hue" /><Ctl k="calRedSat" label="Saturation" /></Group>
      <Group label="Green primary"><Ctl k="calGreenHue" label="Hue" /><Ctl k="calGreenSat" label="Saturation" /></Group>
      <Group label="Blue primary"><Ctl k="calBlueHue" label="Hue" /><Ctl k="calBlueSat" label="Saturation" /></Group>
    </Section>
  );
}

function Favorites() {
  const favorites = usePrefs((s) => s.favorites);
  const restriction = useEditor((s) => s.restriction);
  if (restriction || !favorites.length) return null;
  return (
    <section className="sec sec-fav" aria-label="Favourites">
      <div className="sec-bar"><div className="sec-head is-static"><Icon name="pinFill" size={14} className="sec-icon" /><span className="sec-title">Favourites</span></div></div>
      <div className="sec-body">{favorites.filter((k) => CONTROLS[k]).map((k) => <Ctl key={k} k={k} />)}</div>
    </section>
  );
}

const TOOLS: { id: Tool; label: string; icon: IconName; key: string }[] = [
  { id: 'none', label: 'Edit', icon: 'sliders', key: 'D' },
  { id: 'crop', label: 'Crop', icon: 'crop', key: 'R' },
  { id: 'heal', label: 'Heal', icon: 'heal', key: 'Q' },
  { id: 'mask', label: 'Masks', icon: 'masks', key: 'M' },
];

function ToolStrip() {
  const tool = useEditor((s) => s.tool);
  const restriction = useEditor((s) => s.restriction);
  const hasImage = useEditor((s) => !!s.image);
  const tools = TOOLS.filter((t) => t.id === 'none' || toolAllowed(restriction, t.id));
  if (tools.length < 2) return null;
  return (
    <div className="toolstrip" role="toolbar" aria-label="Develop tools">
      {tools.map((t) => (
        <Hint key={t.id} text={`${t.label} · ${t.key}`}><button type="button" className="tool-btn" aria-pressed={tool === t.id} disabled={!hasImage}
          onClick={() => useEditor.getState().setTool(tool === t.id ? 'none' : t.id)}>
          <Icon name={t.icon} size={18} /><span>{t.label}</span>
        </button></Hint>
      ))}
    </div>
  );
}

export function DevelopPanel({ guided, reference }: { guided: boolean; reference?: ReferenceRequest }) {
  const projectId = useEditor((s) => s.projectId);
  const tool = useEditor((s) => s.tool);
  const restricted = useEditor((s) => !!s.restriction);
  return (
    <aside id="develop-adjustments" className="panel panel-right" aria-label="Adjustments">
      <SheetGrip label="Edit" />
      <Scopes />
      <ToolStrip />
      <div className="panel-body adjust">
        {tool === 'crop' && <CropPanel />}
        {tool === 'heal' && <HealPanel />}
        {tool === 'mask' && <MaskPanel />}
        {tool === 'none' && <>
          {!guided && !restricted && <GradeBrain />}
          {!guided && !restricted && <EditCoach />}
          {!guided && !restricted && <SmartGrade />}
          {!guided && !restricted && <ReferenceMatch key={projectId} initialReference={reference} />}
          <Favorites />
          <BasicSection />
          <CurvesSection />
          <MixerSection />
          <GradingSection />
          <DetailSection />
          <OpticsSection />
          <GeometrySection />
          <EffectsSection />
          <CalibrationSection />
          {!restricted && (
            <div className="adjust-foot">
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => useEditor.getState().replace(defaultRecipe(), 'Reset all')}>
                <Icon name="reset" size={14} /> Reset all
              </button>
            </div>
          )}
        </>}
      </div>
    </aside>
  );
}

export function SheetGrip({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="sheet-grip"
      aria-label={`Close ${label} panel`}
      onPointerDown={(e) => { e.currentTarget.dataset.y = String(e.clientY); e.currentTarget.setPointerCapture?.(e.pointerId); }}
      onPointerUp={(e) => { const y0 = Number(e.currentTarget.dataset.y); if (e.clientY - y0 > 40) useEditor.getState().setSheet(''); }}
      onClick={() => useEditor.getState().setSheet('')}
    ><span>{label}</span><Icon name="x" size={16} /></button>
  );
}
