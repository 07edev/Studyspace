import { useState } from 'react';
import type { ImageRef } from '@contracts/places';
import { Badge, Button, Modal } from '../../../ui';

/** Photos of a place or a suggestion. A photo opens larger in a modal, not in a new browser tab. */
export function PhotoGrid({ images, name }: { images: ImageRef[]; name: string }) {
  const [index, setIndex] = useState<number>();
  const viewable = images.filter(img => img.url);
  const current = index === undefined ? undefined : viewable[index];
  const altOf = (img: ImageRef) => img.alt ?? `${name} - ảnh ${images.indexOf(img) + 1}`;

  return (
    <>
      <div className="thumb-grid">
        {images.map((img, idx) => (
          <div className="thumb-card" key={img.fileId}>
            {img.url ? (
              <button type="button" className="thumb-open" onClick={() => setIndex(viewable.indexOf(img))}>
                <img src={img.url} alt={altOf(img)} />
              </button>
            ) : (
              <div className="thumb-fallback">{img.fileId}</div>
            )}
            <div className="thumb-meta">
              <span className="muted">#{idx + 1}</span>
              {img.isCover && <Badge tone="success">Ảnh bìa</Badge>}
            </div>
          </div>
        ))}
      </div>
      {current && index !== undefined && (
        <Modal
          title={`Ảnh ${index + 1}/${viewable.length}`}
          description={altOf(current)}
          size="XL"
          onClose={() => setIndex(undefined)}
          footer={viewable.length > 1 && (
            <>
              <Button variant="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>Ảnh trước</Button>
              <Button variant="secondary" disabled={index === viewable.length - 1} onClick={() => setIndex(index + 1)}>Ảnh sau</Button>
            </>
          )}
        >
          <img className="photo-full" src={current.url} alt={altOf(current)} />
        </Modal>
      )}
    </>
  );
}
