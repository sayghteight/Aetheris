import React, { useState, useEffect, useRef } from 'react';
import { Image as ImageIcon, Upload, X, Loader2 } from 'lucide-react';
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

interface ImageBlockProps {
  block: UniverseBlock;
  onUpdate: (content: BlockContent) => void;
  isEditing: boolean;
}

export const ImageBlock: React.FC<ImageBlockProps> = ({ block, onUpdate, isEditing }) => {
  const { t } = useI18n();
  const content = block.content as {
    type: 'image';
    assetId: string;
    caption?: string;
    alt?: string;
    size?: 'small' | 'medium' | 'large';
  };

  const [isUploading, setIsUploading] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  /** Aviso de una subida que no ha podido hacerse (ruta de Android). */
  const [uploadError, setUploadError] = useState<string | null>(null);
  /** Input oculto: en Android es el navegador el que da el archivo con su nombre. */
  const inputArchivoRef = useRef<HTMLInputElement | null>(null);

  const sizeStyles = {
    small: 'max-h-48',
    medium: 'max-h-64',
    large: 'max-h-96',
  };

  // Load image when assetId changes
  useEffect(() => {
    if (content.assetId) {
      loadImage(content.assetId);
    } else {
      setImageUrl(null);
    }
  }, [content.assetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadImage = async (assetId: string) => {
    setIsLoading(true);
    try {
      const asset = await invoke<ProjectAsset | null>('get_asset', { id: assetId });
      if (asset && asset.data) {
        const uint8Array = new Uint8Array(asset.data);
        const blob = new Blob([uint8Array], { type: asset.mime_type });
        const url = URL.createObjectURL(blob);
        setImageUrl(url);
      } else {
        setImageUrl(null);
      }
    } catch (e) {
      console.error('Error loading image:', e);
      setImageUrl(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = async () => {
    // En Android el dialogo nativo devuelve un URI `content://` del que no se
    // puede sacar el nombre del archivo: se usa un input oculto, que entrega
    // el archivo con su nombre y sus bytes de verdad.
    if (isMobile()) {
      inputArchivoRef.current?.click();
      return;
    }

    try {
      setIsUploading(true);

      const selected = await open({
        multiple: false,
        filters: [{
          name: 'Imágenes',
          extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']
        }]
      });

      if (!selected) {
        setIsUploading(false);
        return;
      }

      const filePath = Array.isArray(selected) ? selected[0] : selected;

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

      // Create URL immediately for preview
      const uint8Array = new Uint8Array(fileData);
      const blob = new Blob([uint8Array], { type: mimeType });
      const url = URL.createObjectURL(blob);
      setImageUrl(url);

      onUpdate({ ...content, assetId: asset.id });
    } catch (e) {
      console.error('Error uploading file:', e);
    } finally {
      setIsUploading(false);
    }
  };

  /**
   * Sube la imagen elegida con el input oculto: es la ruta de Android.
   *
   * El archivo llega con su nombre y sus bytes, sin pasar por el backend
   * `read_local_asset`: el contenido va directo a `upload_asset`, que ya
   * guarda el binario en la base de datos.
   */
  const handleArchivoElegido = async (files: FileList | null) => {
    const archivo = Array.from(files ?? [])[0];
    if (!archivo) return;

    setUploadError(null);
    setIsUploading(true);

    try {
      const filename = archivo.name || 'image';
      const ext = extensionDe(filename);

      if (!EXTENSIONES_PERMITIDAS.includes(ext)) {
        setUploadError(t('universe.blocks.imageTypeNotAllowed'));
        return;
      }
      if (archivo.size > TAMANO_MAXIMO) {
        setUploadError(t('universe.blocks.imageTooLarge'));
        return;
      }

      const datos = new Uint8Array(await archivo.arrayBuffer());
      const mimeType = archivo.type || MIME_POR_EXTENSION[ext] || 'application/octet-stream';

      const asset = await invoke<ProjectAsset>('upload_asset', {
        filename,
        mimeType,
        data: Array.from(datos)
      });

      const blob = new Blob([datos], { type: mimeType });
      setImageUrl(URL.createObjectURL(blob));

      onUpdate({ ...content, assetId: asset.id });
    } catch (e) {
      console.error('Error uploading file:', e);
      setUploadError(t('universe.blocks.uploadFailed'));
    } finally {
      setIsUploading(false);
      // El input se vacia para que se pueda elegir el mismo archivo otra vez.
      if (inputArchivoRef.current) inputArchivoRef.current.value = '';
    }
  };

  if (!isEditing) {
    if (!content.assetId) {
      return (
        <div className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 py-8 text-center">
          <div className="text-slate-500">
            <ImageIcon className="mx-auto h-8 w-8 mb-2 opacity-50" />
            <p className="text-sm">{t('universe.blocks.noImage')}</p>
          </div>
        </div>
      );
    }

    if (isLoading) {
      return (
        <div className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-800/30 py-8">
          <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <img
          src={imageUrl || ''}
          alt={content.alt || content.caption || ''}
          className={`mx-auto rounded-lg ${sizeStyles[content.size || 'medium']}`}
        />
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
        <ImageIcon className="h-5 w-5 text-slate-500" />
        <span className="text-sm text-slate-400">{t('universe.blocks.imageBlock')}</span>
      </div>

      {/* Image preview / upload area */}
      <div className="relative">
        {content.assetId ? (
          <div className="relative group">
            {isLoading ? (
              <div className={`mx-auto rounded-lg bg-slate-800 flex items-center justify-center ${sizeStyles[content.size || 'medium']}`}>
                <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
              </div>
            ) : (
              <img
                src={imageUrl || ''}
                alt=""
                className={`mx-auto rounded-lg ${sizeStyles[content.size || 'medium']} object-contain`}
              />
            )}
            <button
              onClick={() => {
                onUpdate({ ...content, assetId: '' });
                setImageUrl(null);
              }}
              className="absolute top-2 right-2 h-6 w-6 rounded-full bg-red-500/80 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={handleFileUpload}
            disabled={isUploading}
            className="w-full flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-700/50 bg-slate-800/30 py-8 text-slate-500 hover:border-violet-500/50 hover:text-violet-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-8 w-8 mb-2 animate-spin" />
                <span className="text-sm">Subiendo...</span>
              </>
            ) : (
              <>
                <Upload className="h-8 w-8 mb-2" />
                <span className="text-sm">{t('universe.blocks.clickToUpload')}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Selector de archivos oculto: en Android el navegador entrega el
          archivo con su nombre de verdad, en vez de un URI `content://`. */}
      <input
        ref={inputArchivoRef}
        type="file"
        accept={FILTRO_IMAGENES}
        className="hidden"
        onChange={(e) => void handleArchivoElegido(e.target.files)}
      />

      {uploadError && (
        <p className="text-xs text-red-400">{uploadError}</p>
      )}

      {/* Caption */}
      <input
        type="text"
        value={content.caption || ''}
        onChange={(e) => onUpdate({ ...content, caption: e.target.value })}
        placeholder="Pie de foto (opcional)"
        className="w-full rounded border border-slate-700/50 bg-slate-800/50 px-3 py-2 text-sm text-slate-300 outline-none focus:border-violet-500/50"
      />

      {/* Size selector */}
      <div className="flex gap-2">
        {(['small', 'medium', 'large'] as const).map((size) => (
          <button
            key={size}
            onClick={() => onUpdate({ ...content, size })}
            className={`px-3 py-1 rounded text-xs ${
              content.size === size
                ? 'bg-violet-600/30 text-violet-300 border border-violet-500/50'
                : 'bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:border-slate-600'
            }`}
          >
            {size.charAt(0).toUpperCase() + size.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ImageBlock;
