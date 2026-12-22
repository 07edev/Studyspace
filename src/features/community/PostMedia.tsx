import React, { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Video, { ResizeMode } from 'react-native-video';
import { X } from 'lucide-react-native';
import { useApiQuery } from '../../shared/query';
import { resolveApiUrl } from '../../shared/config';
import { colors } from '../../shared/theme/tokens';
import type { FileAccess } from './types';
import { tv3Keys } from './types';

export type Media = { kind: 'image' | 'video'; fileId: string };

export function PostMediaGallery({
  imageFileIds,
  videoFileIds,
  authenticated = false,
}: {
  imageFileIds?: string[];
  videoFileIds?: string[];
  authenticated?: boolean;
}) {
  const media: Media[] = [
    ...(videoFileIds ?? []).map(fileId => ({ kind: 'video' as const, fileId })),
    ...(imageFileIds ?? []).map(fileId => ({ kind: 'image' as const, fileId })),
  ];
  const [active, setActive] = useState(0);
  const [viewer, setViewer] = useState<Media | null>(null);
  const [width, setWidth] = useState(Dimensions.get('window').width - 48);
  if (media.length === 0) return null;

  return (
    <View style={styles.gallery}>
      <View
        style={styles.viewport}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
      >
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          snapToInterval={width}
          decelerationRate="fast"
          onMomentumScrollEnd={event =>
            setActive(Math.round(event.nativeEvent.contentOffset.x / width))
          }
        >
          {media.map(item => (
            <View key={`${item.kind}-${item.fileId}`} style={{ width }}>
              <MediaItem item={item} authenticated={authenticated} onOpen={() => setViewer(item)} />
            </View>
          ))}
        </ScrollView>
      </View>
      {media.length > 1 && (
        <View style={styles.dots} accessibilityLabel={`${active + 1}/${media.length}`}>
          {media.map((item, index) => (
            <View
              key={`${item.kind}-${item.fileId}-dot`}
              style={[styles.dot, index === active && styles.dotActive]}
            />
          ))}
        </View>
      )}
      <MediaViewer media={viewer} authenticated={authenticated} onClose={() => setViewer(null)} />
    </View>
  );
}

function MediaItem({ item, authenticated, onOpen }: { item: Media; authenticated: boolean; onOpen: () => void }) {
  const access = useApiQuery<FileAccess>(
    tv3Keys.fileAccess(item.fileId),
    `/files/${item.fileId}/access`,
    { authenticated, staleTime: 60_000 },
  );
  if (!access.data?.url) return <View style={styles.mediaPlaceholder} />;
  const uri = resolveApiUrl(access.data.url);
  return item.kind === 'image'
    ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Phóng to ảnh" onPress={onOpen}>
          <Image source={{ uri }} style={styles.media} resizeMode="cover" />
        </Pressable>
      )
    : <PostVideo uri={uri} onOpen={onOpen} />;
}

function PostVideo({ uri, onOpen }: { uri: string; onOpen: () => void }) {
  const [paused, setPaused] = useState(false);
  const taps = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const onPress = () => {
    taps.current += 1;
    if (taps.current === 1) {
      setPaused(value => !value);
      timer.current = setTimeout(() => {
        taps.current = 0;
      }, 280);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    taps.current = 0;
    setPaused(true);
    onOpen();
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Video bài viết" onPress={onPress}>
      <Video
        source={{ uri }}
        paused={paused}
        repeat
        resizeMode={ResizeMode.CONTAIN}
        controls={false}
        style={styles.media}
      />
    </Pressable>
  );
}

export function MediaViewer({
  media,
  authenticated,
  onClose,
}: {
  media: Media | null;
  authenticated: boolean;
  onClose: () => void;
}) {
  if (!media) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng" style={styles.close} onPress={onClose}>
          <X size={26} color="#fff" />
        </Pressable>
        <ViewerMedia media={media} authenticated={authenticated} />
      </View>
    </Modal>
  );
}

function ViewerMedia({ media, authenticated }: { media: Media; authenticated: boolean }) {
  const access = useApiQuery<FileAccess>(
    tv3Keys.fileAccess(media.fileId),
    `/files/${media.fileId}/access`,
    { authenticated, staleTime: 60_000 },
  );
  if (!access.data?.url) return <View style={styles.viewerPlaceholder} />;
  const uri = resolveApiUrl(access.data.url);
  return media.kind === 'image'
    ? <Image source={{ uri }} style={styles.viewerMedia} resizeMode="contain" />
    : (
        <Video
          source={{ uri }}
          repeat
          resizeMode={ResizeMode.CONTAIN}
          controls
          style={styles.viewerMedia}
        />
      );
}

const styles = StyleSheet.create({
  gallery: { gap: 10 },
  viewport: { width: '100%', height: 240, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.primarySoft },
  media: { width: '100%', height: 240, backgroundColor: colors.primarySoft },
  mediaPlaceholder: { width: '100%', height: 240, backgroundColor: colors.primarySoft },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 18, backgroundColor: colors.primary },
  viewer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.92)',
  },
  close: {
    position: 'absolute',
    top: 44,
    right: 24,
    zIndex: 2,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  viewerMedia: { width: '100%', height: '72%' },
  viewerPlaceholder: { width: '100%', height: '72%', backgroundColor: '#111' },
});
