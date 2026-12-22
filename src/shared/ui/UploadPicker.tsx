import React, { useEffect, useRef, type ReactNode } from 'react';
import { Alert, Image, Pressable, StyleSheet, View } from 'react-native';
import Video, { ResizeMode } from 'react-native-video';
import { colors } from '../theme/tokens';
import type { FileUploader, UploadRules } from '../upload/types';
import { useUpload } from '../upload/useUpload';
import { AppText } from './AppText';
import { Button } from './Button';

export function ProgressBar({ fraction, label }: { fraction: number; label?: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? 'Tiến trình tải lên'}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={styles.track}
    >
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  );
}

type Props = {
  label: string;
  uploader: FileUploader;
  rules: UploadRules;
  // Called with the server's fileId only once the file is READY; null again when the user removes it.
  onChange: (fileId: string | null) => void;
  chooseLabel?: string;
  hint?: string;
  initialFileId?: string;
  compact?: boolean;
  icon?: ReactNode;
  preview?: ReactNode;
  beforeChoose?: () => boolean;
};

/**
 * Pick -> upload with progress -> READY. Shows retry on failure and lets the user cancel or replace.
 * The parent only ever sees a READY fileId (U06: "READY mới apply fileId").
 */
export function UploadPicker({
  label,
  uploader,
  rules,
  onChange,
  chooseLabel = 'Chọn tệp',
  hint,
  initialFileId,
  compact = false,
  icon,
  preview,
  beforeChoose,
}: Props) {
  const { state, choose, retry, clear } = useUpload(uploader, rules);
  const [existingId, setExistingId] = React.useState(initialFileId);
  const report = useRef(onChange);
  report.current = onChange;
  const lastReported = useRef<string | null>(initialFileId ?? null);
  const readyId = state.phase === 'ready' ? state.fileId : existingId ?? null;
  useEffect(() => {
    setExistingId(initialFileId);
    lastReported.current = initialFileId ?? null;
  }, [initialFileId]);
  useEffect(() => {
    // Tell the parent only about changes: opening the screen must not wipe an existing value.
    if (readyId !== lastReported.current) {
      lastReported.current = readyId;
      report.current(readyId);
    }
  }, [readyId]);

  useEffect(() => {
    if (state.phase === 'selection-failed' || state.phase === 'failed') {
      Alert.alert('Không thể tải tệp', state.message);
    }
  }, [state]);

  const previewContent = preview ?? (
    state.phase === 'ready' && state.file.mimeType.startsWith('video/')
      ? (
          <Video
            source={{ uri: state.file.uri }}
            paused
            resizeMode={ResizeMode.CONTAIN}
            controls={false}
            style={styles.compactVideo}
          />
        )
      : state.phase === 'ready' && state.file.mimeType.startsWith('image/')
        ? <Image source={{ uri: state.file.uri }} style={styles.compactThumb} />
        : null
  );
  const remove = () => {
    clear();
    setExistingId(undefined);
  };
  const chooseFile = async () => {
    if (beforeChoose && !beforeChoose()) return;
    await choose();
  };

  if (compact) {
    if (state.phase === 'idle' && !existingId) {
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={chooseLabel}
          style={styles.iconButton}
          onPress={chooseFile}
        >
          {icon ?? <AppText variant="label">{chooseLabel}</AppText>}
        </Pressable>
      );
    }
    return (
      <View style={styles.compactCard}>
        {previewContent ?? (
          <View style={styles.compactThumb}>
            <AppText variant="caption" muted>Đã tải</AppText>
          </View>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Xóa tệp" style={styles.remove} onPress={remove}>
          <AppText style={styles.removeText}>×</AppText>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.group}>
      <AppText variant="label">{label}</AppText>
      {state.phase === 'idle' && (
        <>
          {existingId ? (
            <View style={styles.card}>
              <AppText variant="caption" style={styles.ok}>Đã tải lên</AppText>
              <Button variant="secondary" title="Đổi tệp" onPress={chooseFile} />
              <Button variant="ghost" title="Gỡ" onPress={remove} />
            </View>
          ) : (
            <Button variant="secondary" title={chooseLabel} onPress={chooseFile} />
          )}
          {hint ? (
            <AppText variant="caption" muted>
              {hint}
            </AppText>
          ) : null}
        </>
      )}
      {state.phase !== 'idle' && (
        <View style={styles.card}>
          {state.phase !== 'selection-failed' && (
            <View style={styles.row}>
              {state.file.mimeType.startsWith('image/') ? (
                <Image
                  source={{ uri: state.file.uri }}
                  style={styles.thumb}
                  accessibilityIgnoresInvertColors
                />
              ) : null}
              <AppText style={styles.name} numberOfLines={1}>
                {state.file.name}
              </AppText>
            </View>
          )}
          {state.phase === 'uploading' && (
            <>
              <ProgressBar fraction={state.progress} />
              <AppText variant="caption" muted>
                Đang tải lên… {Math.round(state.progress * 100)}%
              </AppText>
              <Button variant="ghost" title="Hủy" onPress={clear} />
            </>
          )}
          {state.phase === 'selection-failed' && (
            <>
              <AppText accessibilityLiveRegion="polite" variant="caption" style={styles.error}>
                {state.message}
              </AppText>
              <Button variant="secondary" title="Thử chọn lại" onPress={chooseFile} />
            </>
          )}
          {state.phase === 'ready' && (
            <>
              <AppText variant="caption" style={styles.ok}>
                Đã tải lên
              </AppText>
              <Button variant="secondary" title="Đổi tệp" onPress={chooseFile} />
              <Button variant="ghost" title="Gỡ" onPress={remove} />
            </>
          )}
          {state.phase === 'failed' && (
            <>
              <AppText accessibilityLiveRegion="polite" variant="caption" style={styles.error}>
                {state.message}
              </AppText>
              <Button variant="secondary" title="Thử lại" onPress={retry} />
              <Button variant="ghost" title="Chọn tệp khác" onPress={chooseFile} />
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  card: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.primarySoft },
  name: { flex: 1 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.primarySoft, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.primary },
  ok: { color: colors.primary },
  error: { color: colors.error },
  iconButton: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  compactCard: {
    width: 112,
    height: 112,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
  },
  compactThumb: { width: 112, height: 112, alignItems: 'center', justifyContent: 'center' },
  compactVideo: { width: 112, height: 112, backgroundColor: '#111' },
  remove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  removeText: { color: '#fff', fontSize: 22, lineHeight: 24 },
});
