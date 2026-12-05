'use client'

import Image from 'next/image'
import { useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronDown, Download, FileDown, Languages, LibraryBig, Menu, Monitor, PenLine, Sparkles, X } from 'lucide-react'

type Release = {
  slug: string
  version: string
  order: number
  duration: string
  status: 'planned' | 'in-progress' | 'completed' | 'deferred'
  published: boolean
  objectiveEs: string
  objectiveEn: string
  tasksEs: string[]
  tasksEn: string[]
  doneEs: string
  doneEn: string
  effort: 'normal' | 'high'
}

const copy = {
  es: {
    navAbout: 'El proyecto', navFeatures: 'Qué puedes hacer', navRoadmap: 'Roadmap', download: 'Descargar gratis',
    eyebrow: 'Tu espacio para escribir ficción', title: 'Las historias merecen\nun lugar propio.', intro: 'Escribe novelas, cuentos y mundos enteros en una aplicación de escritorio hecha para cuidar tu proceso creativo, no interrumpirlo.', cta: 'Descargar gratis', seeRoadmap: 'Explorar el roadmap', platforms: 'Windows · macOS · Linux', free: 'Gratis. Sin planes, sin límites, para siempre.',
    appLabel: 'UN PROYECTO NUEVO', tree: 'Manuscrito', chapter: 'Capítulo I', scene: 'La llegada', editorTag: 'ESCENA · BORRADOR', sampleTitle: 'La ciudad despertó antes que el sol.', sampleCopy: 'Desde el tren, Mara vio las luces de Vespera encenderse una a una. Sacó el cuaderno. Esta vez no iba a olvidar nada.', statusSaved: 'Todos los cambios guardados', words: '248 palabras',
    featuresEyebrow: 'Menos pestañas. Más historia.', featuresTitle: 'Todo el mundo de tu novela,\nen un solo lugar.', featuresIntro: 'La herramienta acompaña la historia desde el primer apunte hasta el archivo listo para compartir.', editorTitle: 'Un editor que desaparece', editorBody: 'Formato claro, corrector ortográfico y modos de enfoque para que solo quede lo que importa: la siguiente frase.', worldTitle: 'Un universo bajo control', worldBody: 'Personajes, lugares, objetos y organizaciones conectados al manuscrito. Todo el worldbuilding, sin perder el hilo.', exportTitle: 'De borrador a libro', exportBody: 'Importa documentos de Word y exporta tu trabajo en PDF, DOCX, HTML, Markdown o texto plano.',
    aboutEyebrow: 'Hecho con intención', aboutTitle: 'Una herramienta independiente,\nhecha por una persona.', aboutBody: 'Aetheris nace del deseo de construir el espacio de escritura que su creador echaba en falta. Detrás del código hay una sola persona: cada decisión, cada mejora y cada versión se trabajan con cuidado, una cosa a la vez.', aboutPromise: 'El proyecto es gratuito. No hay freemium, funciones bloqueadas ni suscripción que encontrar después.', repo: 'Ver el proyecto en GitHub',
    roadmapEyebrow: 'En qué estoy trabajando', roadmapTitle: 'Pequeños pasos.\nUn mejor lugar para escribir.', roadmapBody: 'El camino hacia la 0.3.0: que cualquier persona pueda escribir, guardar y exportar su primera escena sin ayuda. Una versión cada vez, sin reescrituras ni promesas infladas.', rules: 'Un solo trabajo a la vez · Máximo una semana por versión · Pruebas en la app nativa · Español e inglés en cada entrega · Sin migraciones salvo que sean simples y reversibles.', cycle: 'Ciclo 0.2.1 → 0.3.0', planned: '10 entregas pequeñas · 8–10 semanas de trabajo efectivo', progress: 'versiones completadas', duration: 'ESFUERZO', pending: 'Pendiente', inProgress: 'En curso', completed: 'Completada', cut: 'Pospuesta', taskLabel: 'Qué incluye', doneLabel: 'Estará lista cuando', highEffort: 'Mayor riesgo de calendario · primera candidata a recorte', cutTitle: 'Si el tiempo aprieta', cutBody: 'Orden de recorte: arrastrar y soltar (se pospone la versión completa) → popover de atajos → indicador de guardado → buscador del árbol → paso de revisiones del tutorial. Las versiones siguientes no se bloquean ni se saltan. Estados vacíos, cabecera de escena y motor del tutorial no se recortan.', beyondTitle: 'Después, si la historia lo pide', beyondBody: 'Para después de la 0.3.0: EPUB y mejoras de PDF, sincronización entre equipos, extensiones, colaboración, reescritura asistida, app móvil o web, temas por proyecto y reordenar capítulos con sus escenas. Nada de esto forma parte de la 0.3.0.',
    footerLine: 'Una aplicación de escritura, hecha con cuidado y sin precio de entrada.', backTop: 'Volver arriba', menu: 'Abrir menú', closeMenu: 'Cerrar menú',
  },
  en: {
    navAbout: 'The project', navFeatures: 'What you can do', navRoadmap: 'Roadmap', download: 'Download free',
    eyebrow: 'A writing space for fiction', title: 'Your stories deserve\na place of their own.', intro: 'Write novels, short stories, and entire worlds in a desktop app built to support your creative process, not interrupt it.', cta: 'Download for free', seeRoadmap: 'Explore the roadmap', platforms: 'Windows · macOS · Linux', free: 'Free. No tiers, no limits, forever.',
    appLabel: 'A NEW PROJECT', tree: 'Manuscript', chapter: 'Chapter I', scene: 'The arrival', editorTag: 'SCENE · DRAFT', sampleTitle: 'The city woke before the sun.', sampleCopy: 'From the train, Mara watched Vespera’s lights flicker on one by one. She reached for her notebook. This time, she would remember everything.', statusSaved: 'All changes saved', words: '248 words',
    featuresEyebrow: 'Fewer tabs. More story.', featuresTitle: 'Your novel’s whole world,\nin one place.', featuresIntro: 'A writing companion for every step, from the first note to a file ready to share.', editorTitle: 'An editor that gets out of the way', editorBody: 'Clear formatting, spell check, and focus modes make room for what matters: the next sentence.', worldTitle: 'A world you can keep track of', worldBody: 'Characters, places, objects, and organizations linked to your manuscript. Worldbuilding without losing the thread.', exportTitle: 'From draft to book', exportBody: 'Import Word documents and export your work as PDF, DOCX, HTML, Markdown, or plain text.',
    aboutEyebrow: 'Made with intention', aboutTitle: 'An independent tool,\nbuilt by one person.', aboutBody: 'Aetheris grew from its creator’s desire to make the writing space they couldn’t find. There is one person behind the code: every decision, improvement, and release is built with care, one thing at a time.', aboutPromise: 'The project is free. No freemium, locked features, or subscription waiting around the corner.', repo: 'Explore the project on GitHub',
    roadmapEyebrow: 'What I’m working on', roadmapTitle: 'Small steps.\nA better place to write.', roadmapBody: 'The path to 0.3.0: help anyone write, save, and export their first scene without outside help. One release at a time, no rewrites and no inflated promises.', rules: 'One task at a time · No release longer than a week · Test in the native app · Spanish and English in every release · No migrations unless simple and reversible.', cycle: 'Cycle 0.2.1 → 0.3.0', planned: '10 small releases · 8–10 weeks of focused work', progress: 'releases complete', duration: 'EFFORT', pending: 'Planned', inProgress: 'In progress', completed: 'Completed', cut: 'Deferred', taskLabel: 'What’s included', doneLabel: 'It’s ready when', highEffort: 'Highest schedule risk · first candidate to defer', cutTitle: 'If time gets tight', cutBody: 'Cut order: drag and drop (defer the whole release) → editor shortcuts popover → save indicator → manuscript search → tutorial revisions step. Later releases continue without blocking or skipping numbers. Actionable empty states, scene header, and tutorial engine stay.', beyondTitle: 'Further down the road', beyondBody: 'After 0.3.0: EPUB and better PDF, sync across machines, extensions, collaboration, assisted rewriting, mobile or web apps, project themes, and moving chapters with their scenes. None are part of 0.3.0.',
    footerLine: 'A writing app, made with care and no price of entry.', backTop: 'Back to top', menu: 'Open menu', closeMenu: 'Close menu',
  },
} as const

type Language = keyof typeof copy

export function LandingPage({ roadmap }: { roadmap: Release[] }) {
  const [language, setLanguage] = useState<Language>('es')
  const [menuOpen, setMenuOpen] = useState(false)
  const t = copy[language]
  const changeLanguage = () => {
    const nextLanguage = language === 'es' ? 'en' : 'es'
    setLanguage(nextLanguage)
    document.documentElement.lang = nextLanguage
  }
  const completedCount = roadmap.filter((release) => release.status === 'completed').length
  const progressPercent = roadmap.length ? (completedCount / roadmap.length) * 100 : 0

  return (
    <main id="top">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Aetheris, inicio"><Image src="/aetheris-mark.png" alt="" width={36} height={36} priority /><span>Aetheris</span></a>
        <button className="mobile-menu" type="button" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? t.closeMenu : t.menu} aria-expanded={menuOpen}>{menuOpen ? <X /> : <Menu />}</button>
        <nav className={menuOpen ? 'nav-links nav-open' : 'nav-links'} aria-label={language === 'es' ? 'Navegación principal' : 'Main navigation'}>
          <a href="#about" onClick={() => setMenuOpen(false)}>{t.navAbout}</a><a href="#features" onClick={() => setMenuOpen(false)}>{t.navFeatures}</a><a href="#roadmap" onClick={() => setMenuOpen(false)}>{t.navRoadmap}</a>
        </nav>
        <div className="header-actions"><button className="language-toggle" onClick={changeLanguage} type="button" aria-label={language === 'es' ? 'Switch to English' : 'Cambiar a español'}><Languages size={16} /><span>{language === 'es' ? 'ES' : 'EN'}</span></button><a className="button button-small" href="https://github.com/sayghteight/Aetheris/releases/latest" target="_blank" rel="noreferrer">{t.download}<ArrowUpRight size={15} /></a></div>
      </header>

      <section className="hero section-wrap">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" />{t.eyebrow}</p>
          <h1>{t.title}</h1>
          <p className="hero-intro">{t.intro}</p>
          <div className="hero-actions"><a className="button" href="https://github.com/sayghteight/Aetheris/releases/latest" target="_blank" rel="noreferrer"><Download size={17} />{t.cta}<ArrowUpRight size={15} /></a><a className="text-link" href="#roadmap">{t.seeRoadmap}<ArrowDown size={15} /></a></div>
          <div className="platform-note"><Monitor size={15} /><span>{t.platforms}</span><span className="platform-separator">·</span><span className="free-note">{t.free}</span></div>
        </div>
        <div className="app-visual" role="img" aria-label={language === 'es' ? 'Vista previa del espacio de escritura de Aetheris' : 'Preview of the Aetheris writing workspace'}>
          <div className="app-window">
            <div className="window-top"><div className="window-controls"><i /><i /><i /></div><span className="window-project">{t.appLabel}</span><span className="window-badge">AETHERIS</span></div>
            <div className="workspace-preview"><aside className="preview-sidebar"><div className="sidebar-head"><BookOpen size={13} /><span>{t.tree}</span><span className="sidebar-add">+</span></div><div className="tree-row"><span className="tree-chevron">⌄</span>{t.chapter}</div><div className="tree-row tree-current"><span className="tree-line" />{t.scene}<span className="scene-dot" /></div><div className="sidebar-divider" /><div className="sidebar-head sidebar-quiet"><LibraryBig size={13} /><span>{language === 'es' ? 'Universo' : 'Universe'}</span></div></aside>
              <div className="preview-editor"><div className="editor-meta"><span>{t.editorTag}</span><span className="editor-dot" /></div><div className="editor-title">{t.sampleTitle}</div><div className="editor-rule" /><p>{t.sampleCopy}</p><div className="editor-cursor" /></div>
            </div><div className="window-bottom"><span className="save-state"><Check size={12} />{t.statusSaved}</span><span>{t.words}</span></div>
          </div>
          <div className="visual-note"><Sparkles size={14} /><span>{language === 'es' ? 'Tu universo. Tus reglas.' : 'Your universe. Your rules.'}</span></div>
        </div>
      </section>

      <section className="features-section section-wrap" id="features"><div className="section-heading"><div><p className="eyebrow">{t.featuresEyebrow}</p><h2>{t.featuresTitle}</h2></div><p className="section-intro">{t.featuresIntro}</p></div><div className="feature-grid"><article className="feature-card"><div className="feature-icon amber-icon"><PenLine size={20} /></div><h3>{t.editorTitle}</h3><p>{t.editorBody}</p></article><article className="feature-card"><div className="feature-icon teal-icon"><LibraryBig size={20} /></div><h3>{t.worldTitle}</h3><p>{t.worldBody}</p></article><article className="feature-card"><div className="feature-icon amber-icon"><FileDown size={20} /></div><h3>{t.exportTitle}</h3><p>{t.exportBody}</p></article></div></section>

      <section className="about-section section-wrap" id="about"><div className="about-mark"><Image src="/aetheris-mark.png" alt="" width={58} height={58} /></div><div className="about-copy"><p className="eyebrow">{t.aboutEyebrow}</p><h2>{t.aboutTitle}</h2><p>{t.aboutBody}</p><p className="promise"><Check size={17} />{t.aboutPromise}</p><a className="text-link" href="https://github.com/sayghteight/Aetheris" target="_blank" rel="noreferrer">{t.repo}<ArrowRight size={16} /></a></div><div className="solo-note"><span className="solo-orbit" /><span className="solo-caption">{language === 'es' ? 'Una persona. Un proyecto. Una mejora cada vez.' : 'One person. One project. One improvement at a time.'}</span></div></section>

      <section className="roadmap-section section-wrap" id="roadmap"><div className="roadmap-heading"><div><p className="eyebrow">{t.roadmapEyebrow}</p><h2>{t.roadmapTitle}</h2><p className="roadmap-intro">{t.roadmapBody}</p></div><div className="cycle-card"><span>{t.cycle}</span><strong>{t.planned}</strong><div className="cycle-line" role="progressbar" aria-label={t.progress} aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progressPercent}%` }} /></div><small>{completedCount}/{roadmap.length} {t.progress}</small></div></div>
        <p className="roadmap-principles">{t.rules}</p>
        <div className="roadmap-list">{roadmap.map((release, index) => <details className={`release-row ${release.effort === 'high' ? 'release-high' : ''}`} key={release.slug} open={index === 0}>
          <summary><span className="release-marker"><span /></span><span className="release-version">{release.version}</span><span className="release-objective">{language === 'es' ? release.objectiveEs : release.objectiveEn}</span><span className={`release-state release-state-${release.status}`}>{release.status === 'planned' ? t.pending : release.status === 'in-progress' ? t.inProgress : release.status === 'completed' ? t.completed : t.cut}</span><span className="release-duration">{release.duration}</span><ChevronDown className="release-chevron" size={17} /></summary>
          <div className="release-details"><div className="release-inner"><span className="release-detail-label">{t.taskLabel}</span><ul>{(language === 'es' ? release.tasksEs : release.tasksEn).map((task) => <li key={task}><span className="task-check"><Check size={12} /></span>{task}</li>)}</ul><div className="done-block"><span className="release-detail-label">{t.doneLabel}</span><p>{language === 'es' ? release.doneEs : release.doneEn}</p></div>{release.effort === 'high' && <p className="risk-note"><Sparkles size={14} />{t.highEffort}</p>}</div></div>
        </details>)}</div>
        <div className="roadmap-footnotes"><article><div className="footnote-icon"><ArrowDown size={16} /></div><div><h3>{t.cutTitle}</h3><p>{t.cutBody}</p></div></article><article><div className="footnote-icon"><BookOpen size={16} /></div><div><h3>{t.beyondTitle}</h3><p>{t.beyondBody}</p></div></article></div>
      </section>

      <footer className="site-footer"><a className="brand footer-brand" href="#top"><Image src="/aetheris-mark.png" alt="" width={27} height={27} /><span>Aetheris</span></a><p>{t.footerLine}</p><a href="#top" className="back-top">{t.backTop}<ArrowUpRight size={14} /></a></footer>
    </main>
  )
}
