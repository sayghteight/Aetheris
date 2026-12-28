import React, { useState, useEffect, useRef } from 'react';
import { Images, Upload, Loader2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type { UniverseBlock, BlockContent } from '../../types';
import { useI18n } from '../../../../i18n';
import { isMobile } from '../../../../utils/platform';

interface ProjectAsset {
  id: string;
  filename: string;
  mime_type: string;
  data: number[];
  created_at: string;
}

/** Formatos de imagen que se admiten, los mismos que acepta el backend. */
const EXTENSIONES_PERMITIDAS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'];

/** Filtro del selector de archivos, con el mismo listado de formatos. */
const FILTRO_IMAGENES =
  'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/bmp,.png,.jpg,.jpeg,.gif,.webp,.svg,.bmp';

/** Tope de tamano de una imagen, el mismo que impone el backend. */
const TAMANO_MAXIMO = 32 * 1024 * 1024;

/** Tipo MIME de cada formato, para cuando el archivo no lo trae. */
const MIME_POR_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
};

/** Extension en minusculas del nombre de un archivo. */
const extensionDe = (nombre: string): string => nombre.split('.').pop()?.toLowerCase() || '';

interface GalleryBlockProps {
  block: UniverseBlock;
  onUpdate: (content: BlockContent) => void;
  isEditing: boolean;
}

export const GalleryBlock: React.FC<GalleryBlockProps> = ({ block, onUpdate, isEditing }) => {
  const { t } = useI18n();
  const content = block.content as {
    type: 'gallery';
    assetIds: string[];
    layout: 'grid' | 'masonry' | 'carousel';
    caption?: string;
  };

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [imageUrls, setImageUrls] = useState<Map<string, string>>(new Map());
  const [loadingAssets, setLoadingAssets] = useState<Set<string>>(new Set());
  /** Aviso de una subida que no ha podido hacerse (ruta de Android). */
  const [uploadError, setUploadError] = useState<string | null>(null);
  /** Input oculto: en Android es el navegador el que da el archivo con su nombre. */
  const inputArchivoRef = useRef<HTMLInputElement | null>(null);

  // Preload assets when assetIds change
  useEffect(() => {
    const loadAssets = async () => {
      for (const assetId of content.assetIds) {
        if (!imageUrls.has(assetId) && !loadingAssets.has(assetId)) {
          loadingAssets.add(assetId);
          setLoadingAssets(new Set(loadingAssets));

          try {
            const asset = await invoke<ProjectAsset | null>('get_asset', { id: assetId });
            if (asset && asset.data) {
              const uint8Array = new Uint8Array(asset.data);
              const blob = new Blob([uint8Array], { type: asset.mime_type });
              const url = URL.createObjectURL(blob);
              setImageUrls(prev => new Map(prev).set(assetId, url));
            }
          } catch (e) {
            console.error('Error loading asset:', assetId, e);
          } finally {
            loadingAssets.delete(assetId);
            setLoadingAssets(new Set(loadingAssets));
          }
        }
      }
    };

    loadAssets();
  }, [content.assetIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFileUpload = async () => {
    // En Android el dialogo nativo devuelve un URI `content://` del que no se
    // puede sacar el nombre del archivo: se usa un input oculto, que entrega
    // los archivos con su nombre y sus bytes de verdad.
    if (isMobile()) {
      inputArchivoRef.current?.click();
      return;
    }

    try {
      setIsUploading(true);
      setUploadProgress('Seleccionando archivo...');

      const selected = await open({
        multiple: true,
        filters: [{
          name: 'Imágenes',
          extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']
        }]
      });

      if (!selected) {
        setIsUploading(false);
        return;
      }

      const files = Array.isArray(selected) ? selected : [selected];
      const newAssetIds: string[] = [];

      for (let i = 0; i < files.length; i++) {
        const filePath = files[i];
        setUploadProgress(`Subiendo ${i + 1}/${files.length}...`);

        // El archivo se lee desde el backend, que comprueba que es una imagen
        // y su tamano. El webview no tiene ninguna capacidad de leer el disco.
        const fileData = new Uint8Array(
          await invoke<number[]>('read_local_asset', { path: filePath })
        );

        const ext = filePath.split('.').pop()?.toLowerCase() || '';
        const mimeType = MIME_POR_EXTENSION[ext] || 'application/octet-stream';
        const filename = filePath.split(/[\\/]/).pop() || 'image';

        const asset = await invoke<ProjectAsset>('upload_asset', {
          filename,
          mimeType,
          data: Array.from(fileData)
        });

        // Immediately create URL for the newly uploaded asset
        const uint8Array = new Uint8Array(fileData);
        const blob = new Blob([uint8Array], { type: mimeType });
        const url = URL.createObjectURL(blob);
        setImageUrls(prev => new Map(prev).set(asset.id, url));

        newAssetIds.push(asset.id);
      }

      onUpdate({ ...content, assetIds: [...content.assetIds, ...newAssetIds] });
      setUploadProgress('');
    } catch (e) {
      console.error('Error uploading file:', e);
      setUploadProgress('Error al subir archivo');
    } finally {
      setIsUploading(false);
    }
  };

  /**
   * Sube las imagenes elegidas con el input oculto: es la ruta de Android.
   *
   * Los archivos llegan con su nombre y sus bytes, sin pasar por el backend
   * `read_local_asset`: el contenido va directo a `upload_asset`, que ya
   * guarda el binario en la base de datos.
   */
  const handleArchivosElegidos = async (files: FileList | null) => {
    const lista = Array.from(files ?? []);
    if (!lista.length) return;

    setUploadError(null);
    setIsUploading(true);

    try {
      const newAssetIds: string[] = [];

      for (let i = 0; i < lista.length; i++) {
        const archivo = lista[i];
        setUploadProgress(`Subiendo ${i + 1}/${lista.length}...`);

        const filename = archivo.name || 'image';
        const ext = extensionDe(filename);

        if (!EXTENSIONES_PERMITIDAS.includes(ext)) {
          setUploadError(t('universe.blocks.imageTypeNotAllowed'));
          continue;
        }
        if (archivo.size > TAMANO_MAXIMO) {
          setUploadError(t('universe.blocks.imageTooLarge'));
          continue;
        }

        const datos = new Uint8Array(await archivo.arrayBuffer());
        const mimeType = archivo.type || MIME_POR_EXTENSION[ext] || 'application/octet-stream';

        const asset = await invoke<ProjectAsset>('upload_asset', {
          filename,
          mimeType,
          data: Array.from(datos)
        });

        const blob = new Blob([datos], { type: mimeType });
        setImageUrls(prev => new Map(prev).set(asset.id, URL.createObjectURL(blob)));

        newAssetIds.push(asset.id);
      }

      if (newAssetIds.length) {
        onUpdate({ ...content, assetIds: [...content.assetIds, ...newAssetIds] });
      }
      setUploadProgress('');
    } catch (e) {
      console.error('Error uploading file:', e);
      setUploadError(t('universe.blocks.uploadFailed'));
    } finally {
      setIsUploading(false);
      // El input se vacia para que se puedan elegir los mismos archivos otra vez.
      if (inputArchivoRef.current) inputArchivoRef.current.value = '';
    }
  };

  const removeImage = (idx: number) => {
    onUpdate({ ...content, assetIds: content.assetIds.filter((_, i) => i !== idx) });
  };

  const getImageSrc = (assetId: string) => {
    return imageUrls.get(assetId) || '';
  };

  if (!isEditing) {
    if (content.assetIds.length === 0) {
      return (
        <div className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 py-8 text-center">
          <div className="text-slate-500">
            <Images className="mx-auto h-8 w-8 mb-2 opacity-50" />
            <p className="text-sm">{t('universe.blocks.noImages')}</p>
          </div>
        </div>
      );
    }

    const isLoading = content.assetIds.some(id => !imageUrls.has(id) && !id.startsWith('/'));

    if (isLoading) {
      return (
        <div className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 py-8">
          <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
        </div>
      );
    }

    if (content.layout === 'carousel') {
      return (
        <div className="space-y-2">
          <div className="flex overflow-x-auto gap-2 pb-2">
            {content.assetIds.map((id, idx) => (
              <img
                key={idx}
                src={getImageSrc(id)}
                alt={content.caption || `Imagen ${idx + 1}`}
                className="h-32 w-auto rounded-lg shrink-0 object-cover"
              />
            ))}
          </div>
          {content.caption && (
            <p className="text-center text-xs text-slate-500">{content.caption}</p>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <div className={`grid gap-2 ${content.layout === 'masonry' ? 'columns-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
          {content.assetIds.map((id, idx) => (
            <img
              key={idx}
              src={getImageSrc(id)}
              alt={content.caption || `Imagen ${idx + 1}`}
              className="rounded-lg w-full"
            />
          ))}
        </div>
        {content.caption && (
          <p className="text-center text-xs text-slate-500">{content.caption}</p>
        )}
      </div>
    );
  }

  // Editing mode
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Images className="h-5 w-5 text-slate-500" />
        <span className="text-sm text-slate-400">Gallery ({content.assetIds.length} images)</span>
      </div>

      {/* Image grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {content.assetIds.map((id, idx) => (
          <div key={idx} className="relative group">
            {imageUrls.has(id) ? (
              <img
                src={getImageSrc(id)}
                alt={`Imagen ${idx + 1}`}
                className="h-16 w-full rounded object-cover"
              />
            ) : (
              <div className="h-16 w-full rounded bg-slate-800 flex items-center justify-center">
                <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
              </div>
            )}
            <button
              onClick={() => removeImage(idx)}
              className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-400"
            >
              ×
            </button>
          </div>
        ))}

        {/* Upload button */}
        <button
          onClick={handleFileUpload}
          disabled={isUploading}
          className="flex h-16 items-center justify-center rounded-lg border-2 border-dashed border-slate-700/50 text-slate-500 hover:border-violet-500/50 hover:text-violet-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isUploading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Upload className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* Upload progress */}
      {isUploading && uploadProgress && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-3 w-3 animate-spin" />
          {uploadProgress}
        </div>
      )}

      {/* Selector de archivos oculto: en Android el navegador entrega los
          archivos con su nombre de verdad, en vez de un URI `content://`. */}
      <input
        ref={inputArchivoRef}
        type="file"
        multiple
        accept={FILTRO_IMAGENES}
        className="hidden"
        onChange={(e) => void handleArchivosElegidos(e.target.files)}
      />

      {uploadError && (
        <p className="text-xs text-red-400">{uploadError}</p>
      )}

      {/* Caption */}
      <input
        type="text"
        value={content.caption || ''}
        onChange={(e) => onUpdate({ ...content, caption: e.target.value })}
        placeholder="Pie de galería (opcional)"
        className="w-full rounded border border-slate-700/50 bg-slate-800/50 px-3 py-2 text-sm text-slate-300 outline-none focus:border-violet-500/50"
      />

      {/* Layout selector */}
      <div className="flex gap-2">
        {(['grid', 'masonry', 'carousel'] as const).map((layout) => (
          <button
            key={layout}
            onClick={() => onUpdate({ ...content, layout })}
            className={`px-3 py-1 rounded text-xs ${
              content.layout === layout
                ? 'bg-violet-600/30 text-violet-300 border border-violet-500/50'
                : 'bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:border-slate-600'
            }`}
          >
            {layout.charAt(0).toUpperCase() + layout.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );
};

export default GalleryBlock;
