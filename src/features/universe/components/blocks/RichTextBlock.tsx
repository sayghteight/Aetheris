import React from 'react';
import type { UniverseBlock, BlockContent } from '../../types';
import { useI18n } from '../../../../i18n';
import { TiptapEditor } from '../../../editor/TiptapEditor';
import { sanitizeHtml } from '../../../../utils/sanitize';

interface RichTextBlockProps {
  block: UniverseBlock;
  onUpdate: (content: BlockContent) => void;
  isEditing: boolean;
}

export const RichTextBlock: React.FC<RichTextBlockProps> = ({ block, onUpdate, isEditing }) => {
  const { t } = useI18n();
  const content = block.content as { type: 'rich-text'; html: string };

  if (!isEditing) {
    return (
      <div
        className="prose prose-invert prose-sm max-w-none"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(content.html || `<p class="text-slate-500">${t('universe.blocks.noContent')}</p>`) }}
      />
    );
  }

  // El bloque usa el mismo editor que las escenas de Manuscritos, asi que el
  // formato, los atajos y el corrector son los de siempre.
  return (
    <TiptapEditor
      variant="inline"
      content={content.html || ''}
      onChange={(html) => onUpdate({ type: 'rich-text', html })}
      placeholder={t('universe.blocks.noContent')}
    />
  );
};

export default RichTextBlock;
