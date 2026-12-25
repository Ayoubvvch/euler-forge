import { useEffect, useState } from 'react';
import { Sparkles, ArrowLeft } from 'lucide-react';
import { MODULE_REGISTRY, type MathModuleDefinition } from '../core/registry/moduleRegistry';
import { loadProgress, saveProgress, type AppLang, type EulerProgressData } from '../core/storage/progressStore';
import { LimitsWorkspace } from '../modules/limits/LimitsWorkspace';
import { getStrings } from './i18n';

export function AppShell() {
  const [progress, setProgress] = useState<EulerProgressData>(() => loadProgress());
  const [activeModuleId, setActiveModuleId] = useState<string>('limits');

  const lang = progress.lang;
  const strings = getStrings(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = strings.dir;
  }, [lang, strings.dir]);

  const handleChangeLang = (nextLang: AppLang) => {
    const next = { ...progress, lang: nextLang };
    saveProgress(next);
    setProgress(next);
  };

  const activeModule: MathModuleDefinition =
    MODULE_REGISTRY.find((m) => m.id === activeModuleId) ?? MODULE_REGISTRY[0];

  return (
    <div className="app-shell">
      {/* Slim Future-Proof Module Rail */}
      <nav className="module-rail" aria-label={strings.modules}>
        <div className="brand-mark" title="Euler Forge">
          <img src="./favicon.png" alt="Euler Forge" />
        </div>
        {MODULE_REGISTRY.map((mod) => {
          const isActive = mod.id === activeModuleId;
          const title = lang === 'ar' ? mod.titleAr : lang === 'fr' ? mod.titleFr : mod.titleEn;
          return (
            <button
              key={mod.id}
              type="button"
              className={`rail-btn ${isActive ? 'active' : ''}`}
              onClick={() => setActiveModuleId(mod.id)}
              title={`${mod.order} • ${title}`}
            >
              {mod.status === 'active' && <span className="rail-dot" />}
              <span className="sym math-ltr">{mod.shortSymbol}</span>
              <span className="ord">{mod.order}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Workspace */}
      {activeModule.id === 'limits' ? (
        <LimitsWorkspace
          strings={strings}
          lang={lang}
          onChangeLang={handleChangeLang}
          progress={progress}
          onUpdateProgress={setProgress}
        />
      ) : (
        <div className="main-area" style={{ alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <div
            className="modal-card"
            style={{ maxWidth: 480, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 18,
                background: 'var(--bg-card)',
                border: `1.5px solid ${activeModule.accent}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 28,
                fontWeight: 800,
                color: activeModule.accent,
                fontFamily: 'Georgia, serif',
              }}
              className="math-ltr"
            >
              {activeModule.shortSymbol}
            </div>
            <div style={{ fontSize: 11, fontWeight: 800, color: activeModule.accent, letterSpacing: '0.08em' }}>
              MODULE {activeModule.order} • {strings.comingSoonTitle}
            </div>
            <h2 style={{ margin: 0, fontSize: 22 }}>
              {lang === 'ar' ? activeModule.titleAr : lang === 'fr' ? activeModule.titleFr : activeModule.titleEn}
            </h2>
            <p style={{ margin: 0, color: 'var(--text-sec)', fontSize: 13.5, lineHeight: 1.65 }}>
              {lang === 'ar' ? activeModule.descAr : lang === 'fr' ? activeModule.descFr : activeModule.descEn}
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
              <Sparkles size={14} color="var(--teal)" />
              <span>Powered by shared AST, Derivation DAG & SymPy CAS Core</span>
            </div>
            <button type="button" className="tool-btn green" onClick={() => setActiveModuleId('limits')}>
              <ArrowLeft size={14} />
              {strings.backToLimits}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
