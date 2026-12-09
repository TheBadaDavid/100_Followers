import { memo } from 'react';
import { BACKGROUND_WORDS } from '@/lib/celebration/background-words';

export const BackgroundWordsLayer = memo(function BackgroundWordsLayer() {
  return (
    <div aria-hidden="true" className="fill background-words">
      {BACKGROUND_WORDS.map((word) => (
        <span key={word.id} style={word.style}>
          {word.text}
        </span>
      ))}
    </div>
  );
});
