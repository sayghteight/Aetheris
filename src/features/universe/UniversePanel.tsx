import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useUniverseStore } from './store/universeStore';
import { useNavigationStore } from '../../store/navigationStore';
import { useProjectStore } from '../../store/projectStore';
import { UniverseIndex } from './components/index/UniverseIndex';
import { CategoryView } from './components/category/CategoryView';
import { EntryWizard } from './components/wizard/EntryWizard';
import { UniverseEntryView } from './components/entry/UniverseEntryView';

// ─── Aviso de error ───────────────────────────────────────────────────────────

/**
 * El aviso que sale cuando un guardado no ha llegado a buen termino.
 *
 * Sin el, un guardado que falla deja la pantalla como si todo estuviera bien:
 * el cambio se ve, pero no esta en la base de datos, y solo se nota cuando se
 * vuelve a abrir la ficha.
 */
const ErrorBanner: React.FC<{ mensaje: string; onClose: () => void }> = ({
  mensaje,
  onClose,
}) => {
  const { t } = useI18n();

  return (
    <div className="flex items-start gap-3 border-b border-red-900/60 bg-red-950/70 px-4 py-2 text-xs">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-red-200">{t('universe.error.saveFailed')}</p>
        <p className="mt-0.5 break-words text-red-300/80">{mensaje}</p>
      </div>
      <button
        onClick={onClose}
        className="shrink-0 rounded-md p-1 text-red-300/70 transition hover:bg-red-900/50 hover:text-red-200"
        title={t('common.close')}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

// ─── Main Universe Panel ───────────────────────────────────────────────────────

export const UniversePanel: React.FC = () => {
  const {
    viewState,
    setView,
    selectEntry,
    selectCategory,
    loadUniverse,
    categories,
    entries,
    error,
    clearError,
  } = useUniverseStore();
  const { selectedUniverseEntryId, selectedUniverseCategoryId, setSelectedUniverse } = useNavigationStore();
  const activePath = useProjectStore((s) => s.activePath);

  const [showWizard, setShowWizard] = useState(false);

  // El universo se lee al abrir el panel y cada vez que cambia de novela.
  //
  // El universo es de la novela abierta —o de su saga, que lo comparte con las
  // demas—, asi que al cambiar de libro lo que habia cargado era de la novela
  // anterior: la categoria y la entrada que estaban abiertas pueden no
  // existir en la nueva.
  useEffect(() => {
    void loadUniverse(activePath ?? undefined);
  }, [activePath, loadUniverse]);

  // Sync with navigation store (for search navigation)
  useEffect(() => {
    if (!selectedUniverseEntryId) return;

    // Find the entry in our store
    const entry = entries.find(e => e.id === selectedUniverseEntryId);
    if (entry) {
      selectEntry(entry.id);
      if (selectedUniverseCategoryId) {
        selectCategory(selectedUniverseCategoryId);
      }
      setView('entry');
      // Clear navigation state so repeated searches work
      setSelectedUniverse(null, null);
    }
  }, [selectedUniverseEntryId, selectedUniverseCategoryId, entries, selectEntry, selectCategory, setView, setSelectedUniverse]);

  // Handle category selection - go to category view
  const handleSelectCategory = (categoryId: string) => {
    selectCategory(categoryId);
    setView('category');
  };

  // Handle entry selection - go to entry view
  const handleSelectEntry = (entryId: string) => {
    selectEntry(entryId);
    setView('entry');
  };

  // Handle back to categories
  const handleBackToCategories = () => {
    selectCategory(null);
    setView('index');
  };

  // Handle back to category (from entry view)
  const handleBackToCategory = () => {
    selectEntry(null);
    setView('category');
  };

  // Handle entry created
  const handleEntryCreated = (entryId: string) => {
    setShowWizard(false);
    selectEntry(entryId);
    setView('entry');
  };

  // Lo que estaba abierto tiene que seguir existiendo en el universo que hay
  // cargado. Si no —porque se ha cambiado de novela y la nueva no tiene las
  // mismas categorias, o porque se ha borrado— no se muestra la pagina de "no
  // encontrada": se vuelve al indice del universo.
  const hayCategoria = categories.some((c) => c.id === viewState.selectedCategoryId);
  const hayEntrada = entries.some((e) => e.id === viewState.selectedEntryId);

  // Render based on view state
  let contenido: React.ReactNode;

  if (viewState.mode === 'entry' && viewState.selectedEntryId && hayEntrada) {
    contenido = (
      <UniverseEntryView
        entryId={viewState.selectedEntryId}
        onBack={handleBackToCategory}
      />
    );
  } else if (viewState.mode === 'category' && viewState.selectedCategoryId && hayCategoria) {
    contenido = (
      <>
        <CategoryView
          categoryId={viewState.selectedCategoryId}
          onSelectEntry={handleSelectEntry}
          onBack={handleBackToCategories}
          onCreateEntry={() => setShowWizard(true)}
        />
        <EntryWizard
          isOpen={showWizard}
          onClose={() => setShowWizard(false)}
          onCreated={handleEntryCreated}
          preselectedCategoryId={viewState.selectedCategoryId}
        />
      </>
    );
  } else {
    // Default: categories index view
    contenido = (
      <>
        <UniverseIndex
          onSelectCategory={handleSelectCategory}
          onCreateEntry={() => setShowWizard(true)}
        />
        <EntryWizard
          isOpen={showWizard}
          onClose={() => setShowWizard(false)}
          onCreated={handleEntryCreated}
        />
      </>
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      {error && <ErrorBanner mensaje={error} onClose={clearError} />}
      {contenido}
    </div>
  );
};

export default UniversePanel;
