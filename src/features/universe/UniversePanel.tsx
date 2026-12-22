import React, { useEffect, useState } from 'react';
import { useUniverseStore } from './store/universeStore';
import { useNavigationStore } from '../../store/navigationStore';
import { useProjectStore } from '../../store/projectStore';
import { UniverseIndex } from './components/index/UniverseIndex';
import { CategoryView } from './components/category/CategoryView';
import { EntryWizard } from './components/wizard/EntryWizard';
import { UniverseEntryView } from './components/entry/UniverseEntryView';

// ─── Main Universe Panel ───────────────────────────────────────────────────────

export const UniversePanel: React.FC = () => {
  const { viewState, setView, selectEntry, selectCategory, loadUniverse, categories, entries } = useUniverseStore();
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
  if (viewState.mode === 'entry' && viewState.selectedEntryId && hayEntrada) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <UniverseEntryView
          entryId={viewState.selectedEntryId}
          onBack={handleBackToCategory}
        />
      </div>
    );
  }

  if (viewState.mode === 'category' && viewState.selectedCategoryId && hayCategoria) {
    return (
      <div className="flex h-full min-h-0 flex-col">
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
      </div>
    );
  }

  // Default: categories index view
  return (
    <div className="flex h-full min-h-0 flex-col">
      <UniverseIndex
        onSelectCategory={handleSelectCategory}
        onCreateEntry={() => setShowWizard(true)}
      />
      <EntryWizard
        isOpen={showWizard}
        onClose={() => setShowWizard(false)}
        onCreated={handleEntryCreated}
      />
    </div>
  );
};

export default UniversePanel;
