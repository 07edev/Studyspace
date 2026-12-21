import { useRef, useState } from 'react';
import type { ImageRef, UploadedPlaceImage } from '@contracts/places';
import { api } from '../../../lib/api';
import { Badge, Button, EmptyState, Modal, ModalCancel } from '../../../ui';

export const MAX_PLACE_IMAGES = 20;
export const MAX_PLACE_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function uploadPlaceImageFile(file: File): Promise<UploadedPlaceImage> {
  if (file.type && !ALLOWED_TYPES.has(file.type.toLowerCase())) {
    throw new Error(`"${file.name}": chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.`);
  }
  if (file.size <= 0 || file.size > MAX_PLACE_IMAGE_BYTES) {
    throw new Error(`"${file.name}": dung lượng ảnh phải nhỏ hơn 5 MB.`);
  }
  const formData = new FormData();
  formData.append('file', file);
  return api.request<UploadedPlaceImage>('/admin/places/images', {
    method: 'POST',
    body: formData,
    timeoutMs: 30_000,
  });
}

export function PlaceImagesEditor({
  images,
  imageFileIds,
  coverFileId,
  disabled = false,
  hint,
  onChange,
  onUploaded,
}: {
  images: ImageRef[];
  imageFileIds: string[];
  coverFileId?: string;
  disabled?: boolean;
  hint?: string;
  onChange: (next: { imageFileIds: string[]; coverFileId?: string }) => void;
  onUploaded?: (uploaded: UploadedPlaceImage[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>();

  const imageById = new Map(images.map(img => [img.fileId, img]));
  const currentCover = coverFileId ?? imageFileIds[0];

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || disabled) return;
    const files = Array.from(fileList);
    if (imageFileIds.length + files.length > MAX_PLACE_IMAGES) {
      setError(`Tối đa ${MAX_PLACE_IMAGES} ảnh cho mỗi địa điểm.`);
      return;
    }

    setError(undefined);
    setUploading(true);
    const uploadedList: UploadedPlaceImage[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        const res = await uploadPlaceImageFile(file);
        uploadedList.push(res);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Không thể tải lên "${file.name}".`);
      }
    }

    setUploading(false);
    if (inputRef.current) {
      inputRef.current.value = '';
    }

    if (uploadedList.length > 0) {
      onUploaded?.(uploadedList);
      const nextIds = [...imageFileIds];
      for (const item of uploadedList) {
        if (!nextIds.includes(item.fileId)) {
          nextIds.push(item.fileId);
        }
      }
      onChange({
        imageFileIds: nextIds,
        coverFileId: currentCover ?? uploadedList[0].fileId,
      });
    }
    if (errors.length > 0) {
      setError(errors.join(' '));
    }
  };

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= imageFileIds.length) return;
    const copy = [...imageFileIds];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    onChange({ imageFileIds: copy, coverFileId: currentCover });
  };

  const remove = (id: string) => {
    const next = imageFileIds.filter(x => x !== id);
    onChange({
      imageFileIds: next,
      coverFileId: currentCover === id ? next[0] : currentCover,
    });
  };

  return (
    <div className="form" style={{ gap: 12 }}>
      <div className="upload-dropzone">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={disabled || uploading || imageFileIds.length >= MAX_PLACE_IMAGES}
          aria-label="Tải ảnh không gian lên"
          className="sr-only"
          onChange={e => void handleFiles(e.target.files)}
        />
        <div className="upload-dropzone-text">
          <strong>Tải ảnh không gian học tập</strong>
          <span className="muted">
            Hỗ trợ JPG, PNG, WebP (tối đa 5 MB/ảnh, tối đa {MAX_PLACE_IMAGES} ảnh). Ảnh đầu tiên hoặc ảnh được đặt bìa sẽ hiển thị trên ứng dụng di động.
          </span>
        </div>
        <Button
          variant="secondary"
          disabled={disabled || imageFileIds.length >= MAX_PLACE_IMAGES}
          loading={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? 'Đang tải ảnh lên...' : '+ Chọn ảnh từ máy'}
        </Button>
      </div>

      {hint && <div className="muted" style={{ fontSize: 13 }}>{hint}</div>}
      {error && <div className="form-error" role="alert">{error}</div>}

      {imageFileIds.length === 0 ? (
        <EmptyState
          title="Chưa có hình ảnh không gian"
          description="Tải ảnh thực tế của quán / thư viện để hiển thị đẹp mắt trên ứng dụng di động."
        />
      ) : (
        <div className="thumb-grid">
          {imageFileIds.map((id, idx) => {
            const img = imageById.get(id);
            const isCover = currentCover === id;
            return (
              <div className="thumb-card" key={id}>
                {img?.url ? (
                  <img src={img.url} alt={img.alt ?? `Ảnh không gian ${idx + 1}`} />
                ) : (
                  <div className="thumb-fallback">{id}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span className="muted" style={{ fontSize: 12 }}>#{idx + 1}</span>
                  {isCover && <Badge tone="success">Ảnh bìa</Badge>}
                </div>
                {!disabled && (
                  <div className="row-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                    {!isCover && (
                      <Button
                        variant="secondary"
                        small
                        onClick={() => onChange({ imageFileIds, coverFileId: id })}
                      >
                        Đặt bìa
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      small
                      disabled={idx === 0}
                      onClick={() => move(idx, -1)}
                      aria-label="Đưa lên"
                    >
                      ↑
                    </Button>
                    <Button
                      variant="ghost"
                      small
                      disabled={idx === imageFileIds.length - 1}
                      onClick={() => move(idx, 1)}
                      aria-label="Đưa xuống"
                    >
                      ↓
                    </Button>
                    <Button variant="danger" small onClick={() => remove(id)}>
                      Xóa
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// A21 - Quan ly anh dia diem (tai anh tu may, chon anh bia, sap xep, xoa)
export function ImageManagerModal({
  images,
  imageFileIds,
  coverFileId,
  onSave,
  onClose,
}: {
  images: ImageRef[];
  imageFileIds: string[];
  coverFileId?: string;
  onSave: (next: { imageFileIds: string[]; coverFileId?: string; uploadedImages?: UploadedPlaceImage[] }) => void;
  onClose: () => void;
}) {
  const [ids, setIds] = useState<string[]>(imageFileIds);
  const [cover, setCover] = useState<string | undefined>(coverFileId ?? imageFileIds[0]);
  const [localImages, setLocalImages] = useState<ImageRef[]>(images);
  const [uploadedBatch, setUploadedBatch] = useState<UploadedPlaceImage[]>([]);

  const dirty =
    JSON.stringify(ids) !== JSON.stringify(imageFileIds) ||
    cover !== (coverFileId ?? imageFileIds[0]);

  return (
    <Modal title="Quản lý hình ảnh địa điểm" size="L" onClose={onClose} dirty={dirty}>
      <PlaceImagesEditor
        images={localImages}
        imageFileIds={ids}
        coverFileId={cover}
        onChange={next => {
          setIds(next.imageFileIds);
          setCover(next.coverFileId);
        }}
        onUploaded={items => {
          setUploadedBatch(prev => [...prev, ...items]);
          setLocalImages(prev => [
            ...prev,
            ...items.map((u, i) => ({
              fileId: u.fileId,
              url: u.url,
              alt: u.alt ?? u.originalName,
              sortOrder: prev.length + i,
              isCover: false,
            })),
          ]);
        }}
      />

      <div className="modal-actions">
        <ModalCancel />
        <Button
          onClick={() => {
            onSave({ imageFileIds: ids, coverFileId: cover, uploadedImages: uploadedBatch });
            onClose();
          }}
        >
          Xác nhận danh sách ảnh
        </Button>
      </div>
    </Modal>
  );
}
