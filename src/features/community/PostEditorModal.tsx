import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, ScrollView, View } from 'react-native';
import Video, { ResizeMode } from 'react-native-video';
import { ImagePlus, Video as VideoIcon } from 'lucide-react-native';
import { ApiError } from '../../shared/api/client';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import { queryKeys, useApiQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, EmptyState, TextField, UploadPicker, useToast } from '../../shared/ui';
import { createFileUploader } from '../../shared/upload/fileUploader';
import { POST_IMAGE_RULES, POST_VIDEO_RULES } from '../../shared/upload/types';
import { resolveApiUrl } from '../../shared/config';
import { colors } from '../../shared/theme/tokens';
import { useModal } from '../../navigation/ModalCoordinator';
import { errorMessage, fieldError, styles } from './shared';
import { tv3Keys, type FileAccess, type Post } from './types';

type Values = { title: string; content: string; category: string; tags: string };
const EMPTY: Values = { title: '', content: '', category: '', tags: '' };
const toTags = (text: string) => [...new Set(text.split(/[,#\s]+/).map(tag => tag.trim()).filter(Boolean))].slice(0, 10);

// U31 — Viết/sửa bài: PostWrite / PostPatch with status DRAFT or PUBLISHED; image via the shared uploader.
export function PostEditorModal({ postId }: { postId?: string }) {
  const { close, setDirty } = useModal();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const toast = useToast();
  const uploader = useMemo(() => createFileUploader(manager, 'POST_IMAGE'), [manager]);
  const videoUploader = useMemo(() => createFileUploader(manager, 'POST_VIDEO'), [manager]);
  const existing = useApiQuery<Post>(queryKeys.posts.detail(postId ?? ''), `/posts/${postId ?? ''}`, { enabled: !!postId });
  const [initial, setInitial] = useState<Values | null>(postId ? null : EMPTY);
  const [values, setValues] = useState<Values>(EMPTY);
  const [imageFileIds, setImageFileIds] = useState<string[]>([]);
  const [videoFileId, setVideoFileId] = useState<string | null>(null);
  const [initialImageIds, setInitialImageIds] = useState<string[]>([]);
  const [initialVideoId, setInitialVideoId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'DRAFT' | 'PUBLISHED'>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    if (postId && existing.data && !initial) {
      const loaded = {
        title: existing.data.title ?? '',
        content: existing.data.content ?? '',
        category: existing.data.category ?? '',
        tags: existing.data.tags.join(', '),
      };
      setValues(loaded);
      setInitial(loaded);
      setImageFileIds(existing.data.imageFileIds ?? []);
      setVideoFileId(existing.data.videoFileIds?.[0] ?? null);
      setInitialImageIds(existing.data.imageFileIds ?? []);
      setInitialVideoId(existing.data.videoFileIds?.[0] ?? null);
    }
  }, [existing.data, initial, postId]);

  const dirty = !!initial && (
    (Object.keys(EMPTY) as (keyof Values)[]).some(key => values[key] !== initial[key]) ||
    JSON.stringify(imageFileIds) !== JSON.stringify(initialImageIds) ||
    videoFileId !== initialVideoId
  );
  useEffect(() => setDirty(dirty), [dirty, setDirty]);
  const set = (key: keyof Values) => (text: string) => setValues(current => ({ ...current, [key]: text }));

  const wasPublished = existing.data?.status === 'PUBLISHED';
  const publishable = values.title.trim().length >= 5 && values.content.trim().length > 0;

  const save = async (status: 'DRAFT' | 'PUBLISHED') => {
    setBusy(status);
    setError(undefined);
    const tags = toTags(values.tags);
    try {
      await manager.request(postId ? `/posts/${postId}` : '/posts', {
        method: postId ? 'PATCH' : 'POST',
        body: {
          ...(values.title.trim() ? { title: values.title.trim() } : {}),
          ...(values.content.trim() ? { content: values.content.trim() } : {}),
          ...(values.category.trim() ? { category: values.category.trim() } : {}),
          ...(tags.length || postId ? { tags } : {}),
          imageFileIds,
          videoFileIds: videoFileId ? [videoFileId] : [],
          status,
        },
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
      toast(status === 'DRAFT' ? 'Đã lưu bản nháp.' : postId && wasPublished ? 'Đã cập nhật bài viết.' : 'Bài viết đã được đăng.');
      setDirty(false);
      close();
    } catch (caught) {
      setError(caught);
      Alert.alert('Không thể đăng bài', errorMessage(caught));
      // Keep the draft on screen; only show a toast when no field explains the problem.
      if (!(caught instanceof ApiError) || caught.details.length === 0) toast(errorMessage(caught));
    } finally {
      setBusy(undefined);
    }
  };

  if (postId && existing.isPending) return <EmptyState title="Đang tải bài viết" description="Vui lòng đợi trong giây lát." />;
  if (postId && (existing.error || !existing.data)) {
    return <EmptyState title="Chưa thể tải bài viết" description={existing.error?.message ?? 'Bài viết không khả dụng.'} action={{ label: 'Thử lại', onPress: () => existing.refetch() }} />;
  }
  return (
    <View style={styles.stack}>
      <AppText muted>
        {wasPublished ? 'Cập nhật bài viết đang hiển thị trên bảng tin.' : 'Lưu nháp để viết tiếp sau, hoặc đăng ngay lên bảng tin cộng đồng.'}
      </AppText>
      <TextField label="Tiêu đề" value={values.title} onChangeText={set('title')} maxLength={180} error={fieldError(error, 'title')} hint="5–180 ký tự khi đăng." />
      <TextField label="Chủ đề" value={values.category} onChangeText={set('category')} maxLength={80} error={fieldError(error, 'category')} />
      <TextField label="Nội dung" value={values.content} onChangeText={set('content')} multiline maxLength={10000} style={styles.multiline} error={fieldError(error, 'content')} />
      <TextField label="Thẻ (cách nhau bởi dấu phẩy)" value={values.tags} onChangeText={set('tags')} maxLength={300} error={fieldError(error, 'tags')} />
      <PostMediaPicker
        imageFileIds={imageFileIds}
        videoFileId={videoFileId}
        imageUploader={uploader}
        videoUploader={videoUploader}
        onImagesChange={setImageFileIds}
        onVideoChange={setVideoFileId}
      />
      <Button
        title={wasPublished ? 'Lưu thay đổi' : 'Đăng bài'}
        loading={busy === 'PUBLISHED'}
        disabled={!publishable || !!busy}
        onPress={() => save('PUBLISHED')}
      />
      {!wasPublished && (
        <Button
          title="Lưu nháp"
          variant="secondary"
          loading={busy === 'DRAFT'}
          disabled={!!busy || !dirty}
          onPress={() => save('DRAFT')}
        />
      )}
      <Button title="Để sau" variant="ghost" onPress={close} />
    </View>
  );
}

function PostMediaPicker({
  imageFileIds,
  videoFileId,
  imageUploader,
  videoUploader,
  onImagesChange,
  onVideoChange,
}: {
  imageFileIds: string[];
  videoFileId: string | null;
  imageUploader: ReturnType<typeof createFileUploader>;
  videoUploader: ReturnType<typeof createFileUploader>;
  onImagesChange: (ids: string[]) => void;
  onVideoChange: (id: string | null) => void;
}) {
  const setImage = (index: number, fileId: string | null) => {
    const next = [...imageFileIds];
    if (fileId) {
      next[index] = fileId;
    } else {
      next.splice(index, 1);
    }
    onImagesChange(next);
  };

  return (
    <View style={styles.stack}>
      <View style={styles.mediaPickerRow}>
        <UploadPicker
          key={`add-image-${imageFileIds.length}`}
          compact
          icon={<ImagePlus size={23} color={colors.primary} />}
          label="Thêm ảnh"
          uploader={imageUploader}
          rules={POST_IMAGE_RULES}
          onChange={next => next && onImagesChange([...imageFileIds, next])}
          chooseLabel="Thêm ảnh"
          beforeChoose={() => {
            if (imageFileIds.length >= 10) {
              Alert.alert('Không thể thêm ảnh', 'Một bài viết chỉ được đăng tối đa 10 ảnh.');
              return false;
            }
            return true;
          }}
        />
        {!videoFileId && (
          <UploadPicker
            compact
            icon={<VideoIcon size={23} color={colors.primary} />}
            label="Thêm video"
            uploader={videoUploader}
            rules={POST_VIDEO_RULES}
            onChange={onVideoChange}
            chooseLabel="Thêm video"
          />
        )}
      </View>
      {!!videoFileId && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaStrip}>
          <UploadPicker
            compact
            label="Video"
            uploader={videoUploader}
            rules={POST_VIDEO_RULES}
            initialFileId={videoFileId}
            preview={<ReadyMediaPreview fileId={videoFileId} kind="video" />}
            onChange={onVideoChange}
            chooseLabel="Đổi video"
          />
        </ScrollView>
      )}
      {imageFileIds.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaStrip}>
          {imageFileIds.map((fileId, index) => (
            <UploadPicker
              key={`${fileId}-${index}`}
              compact
              label={`Ảnh ${index + 1}`}
              uploader={imageUploader}
              rules={POST_IMAGE_RULES}
              initialFileId={fileId}
              preview={<ReadyMediaPreview fileId={fileId} kind="image" />}
              onChange={next => setImage(index, next)}
              chooseLabel="Đổi ảnh"
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function ReadyMediaPreview({ fileId, kind }: { fileId: string; kind: 'image' | 'video' }) {
  const access = useApiQuery<FileAccess>(
    tv3Keys.fileAccess(fileId),
    `/files/${fileId}/access`,
    { authenticated: true, staleTime: 60_000 },
  );
  if (!access.data?.url) return <View style={styles.readyMediaPlaceholder} />;
  const uri = resolveApiUrl(access.data.url);
  return kind === 'image'
    ? <Image source={{ uri }} style={styles.readyMedia} resizeMode="cover" />
    : (
        <Video
          source={{ uri }}
          paused
          resizeMode={ResizeMode.CONTAIN}
          controls={false}
          style={styles.readyMedia}
        />
      );
}
