import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LockKeyhole, X } from 'lucide-react-native';
import { AuthModal, authTitles } from '../features/auth/AuthModal';
import { FavoritesModal } from '../features/favorites/FavoritesModal';
import {
  CreateSuggestionModal,
  MySuggestionsModal,
  SuggestionDetailModal,
  UpdateSuggestionModal,
} from '../features/place-suggestions/SuggestionModals';
import {
  MapPlaceQuickModal,
  PhotoGalleryModal,
  PlaceDetailModal,
  PlaceFilterModal,
  PlaceSortModal,
} from '../features/places/PlaceModals';
import {
  LocationPickerModal,
  SubjectsPickerModal,
  UniversityMajorPickerModal,
} from '../features/places/TaxonomyPickers';
import { DeleteAccountForm, LogoutConfirm, SettingsPanel } from '../features/profile/AccountSettings';
import { ChangePasswordForm } from '../features/profile/ChangePasswordForm';
import { ContactVerifyForm } from '../features/profile/ContactVerifyForm';
import { NotificationSettingsForm } from '../features/profile/NotificationSettingsForm';
import { PrivacyForm } from '../features/profile/PrivacyForm';
import { ProfileEditForm } from '../features/profile/ProfileEditForm';
import { PlaceReviewsModal, ReviewFormModal } from '../features/reviews/ReviewModals';
import {
  DocumentDetailModal,
  DocumentEditorModal,
  PostCommentsModal,
  PostEditorModal,
  ReportContentModal,
  Tv3FeatureModal,
} from '../features/community/CommunityFeature';
import { useSession } from '../shared/auth/AuthProvider';
import { features } from '../features/pending/features';
import { PendingFeature } from '../features/pending/PendingFeatureScreen';
import { NoelGiftMessage } from '../shared/theme/noel/GiftMessage';
import { TetGiftMessage } from '../shared/theme/tet/TetGiftMessage';
import { colors } from '../shared/theme/tokens';
import { AppText, Button, ConfirmDialog, EmptyState, useConfirmHost } from '../shared/ui';
import { useModal } from './ModalCoordinator';
import type { ModalRoute, ModalSize } from './types';

function presentation(
  route: ModalRoute,
): {
  title: string;
  size: ModalSize;
  scrollable?: boolean;
  /** Không vẽ thanh tiêu đề/nút X chung: nội dung tự vẽ toàn bộ, kể cả nút đóng. */
  bare?: boolean;
  /** false: chạm nền và nút Back không đóng; chỉ nút đóng do nội dung tự vẽ mới đóng được. */
  dismissible?: boolean;
} {
  switch (route.name) {
    case 'auth':
      return { title: authTitles[route.mode], size: route.mode === 'register' ? 'F' : 'L' };
    case 'session-ended':
      return { title: 'Phiên đã kết thúc', size: 'C' };
    case 'noel-gift':
      // Nút X chỉ hiện sau khi thông điệp mở xong, nên không cho đóng bằng nền/Back.
      return { title: 'Quà từ ông già Noel', size: 'C', bare: true, dismissible: false };
    case 'tet-gift':
      return { title: 'Lì xì đầu năm', size: 'C', bare: true, dismissible: false };
    case 'auth-required':
      return { title: 'Đăng nhập để tiếp tục', size: 'C' };
    case 'feature':
      if (
        route.feature === 'favorites' ||
        route.feature === 'suggestions' ||
        route.feature === 'my-posts' ||
        route.feature === 'saved-posts' ||
        route.feature === 'my-documents'
      ) {
        return { title: features[route.feature].title, size: 'F', scrollable: false };
      }
      return { title: features[route.feature].title, size: 'L' };
    case 'post-editor':
      return { title: 'Viết bài', size: 'F' };
    case 'document-editor':
      return { title: 'Chia sẻ tài liệu', size: 'F' };
    case 'post-comments':
      // The screen scrolls by itself so the comment box can stay at the bottom.
      return { title: 'Chi tiết bài viết', size: 'F', scrollable: false };
    case 'report-content':
      return { title: 'Báo cáo nội dung', size: 'L' };
    case 'document-detail':
      return { title: 'Chi tiết tài liệu', size: 'L' };
    case 'settings':
      return { title: 'Cài đặt', size: 'L' };
    case 'profile-edit':
      return {
        title: route.mode === 'complete' ? 'Hoàn thiện hồ sơ' : 'Chỉnh sửa hồ sơ',
        size: 'F',
      };
    case 'contact-verify':
      return { title: 'Xác minh thay đổi', size: 'C' };
    case 'change-password':
      return { title: 'Đổi mật khẩu', size: 'F' };
    case 'privacy':
      return { title: 'Quyền riêng tư', size: 'L' };
    case 'notifications':
      return { title: 'Cài đặt thông báo', size: 'L' };
    case 'logout-confirm':
      return { title: 'Đăng xuất', size: 'C' };
    case 'delete-account':
      return { title: 'Xóa tài khoản', size: 'L' };
    case 'about':
      return { title: 'Về StudySpace', size: 'L' };
    case 'university-picker':
      return { title: 'Chọn trường & ngành học', size: 'F', scrollable: false };
    case 'subjects-picker':
      return { title: 'Chọn môn học quan tâm', size: 'F', scrollable: false };
    case 'location-picker':
      return { title: 'Chọn khu vực', size: 'F', scrollable: false };
    case 'place-filter':
      return { title: 'Lọc địa điểm', size: 'L' };
    case 'place-sort':
      return { title: 'Sắp xếp kết quả', size: 'C' };
    case 'map-place-quick':
      return { title: 'Thông tin nhanh', size: 'C' };
    case 'place-detail':
      return { title: 'Chi tiết địa điểm', size: 'F' };
    case 'photo-gallery':
      return { title: 'Hình ảnh địa điểm', size: 'F' };
    case 'place-reviews':
      return {
        title: route.placeName ? `Đánh giá · ${route.placeName}` : 'Đánh giá địa điểm',
        size: 'F',
        scrollable: false,
      };
    case 'review-form':
      return { title: route.existing ? 'Chỉnh sửa đánh giá' : 'Viết đánh giá', size: 'F' };
    case 'suggestion-create':
      return { title: 'Đề xuất địa điểm mới', size: 'F' };
    case 'suggestion-update':
      return { title: 'Gợi ý chỉnh sửa địa điểm', size: 'F' };
    case 'suggestion-detail':
      return { title: 'Chi tiết đề xuất', size: 'L' };
  }
}

function ModalContent({
  route,
  onGuest,
  onContinue,
}: {
  route: ModalRoute;
  onGuest: () => void;
  onContinue: () => void;
}) {
  const { open, close } = useModal();
  const session = useSession();
  switch (route.name) {
    case 'auth':
      return <AuthModal route={route} onAuthenticated={onContinue} />;
    case 'noel-gift':
      return <NoelGiftMessage message={route.message} onClose={close} />;
    case 'tet-gift':
      return <TetGiftMessage message={route.message} onClose={close} />;
    case 'session-ended':
      return (
        <View style={styles.content}>
          <EmptyState
            icon={<LockKeyhole size={28} color={colors.primary} />}
            title={
              route.reason === 'suspended'
                ? 'Tài khoản đang bị khóa'
                : 'Phiên đăng nhập đã hết hạn'
            }
            description={
              route.reason === 'suspended'
                ? 'Tài khoản của bạn hiện không thể sử dụng. Nếu bạn cho rằng đây là nhầm lẫn, hãy liên hệ quản trị viên.'
                : 'Vì lý do bảo mật, bạn cần đăng nhập lại để tiếp tục. Bạn vẫn có thể xem nội dung công khai.'
            }
          />
          {route.reason === 'expired' && (
            <Button
              title="Đăng nhập lại"
              onPress={() => open({ name: 'auth', mode: 'login' })}
            />
          )}
          <Button title="Để sau" variant="ghost" onPress={close} />
        </View>
      );
    case 'auth-required':
      return (
        <View style={styles.content}>
          <EmptyState
            icon={<LockKeyhole size={28} color={colors.primary} />}
            title="Bạn cần đăng nhập"
            description={route.reason}
          />
          <Button
            title="Đăng nhập"
            onPress={() => open({ name: 'auth', mode: 'login' })}
          />
          <Button
            title="Tạo tài khoản"
            variant="secondary"
            onPress={() => open({ name: 'auth', mode: 'register' })}
          />
          <Button title="Để sau" variant="ghost" onPress={close} />
        </View>
      );
    case 'feature':
      if (route.feature === 'favorites') {
        return <FavoritesModal />;
      }
      if (route.feature === 'suggestions') {
        return <MySuggestionsModal />;
      }
      return features[route.feature].owner === 'TV3'
        ? <Tv3FeatureModal feature={route.feature} />
        : <PendingFeature feature={route.feature} />;
    case 'post-editor':
      return <PostEditorModal postId={route.postId} />;
    case 'document-editor':
      return <DocumentEditorModal documentId={route.documentId} />;
    case 'post-comments':
      return (
        <PostCommentsModal
          postId={route.postId}
          focusCommentId={route.focusCommentId}
          focusParentId={route.focusParentId}
        />
      );
    case 'report-content':
      return <ReportContentModal targetType={route.targetType} targetId={route.targetId} />;
    case 'document-detail':
      return <DocumentDetailModal documentId={route.documentId} />;
    case 'settings':
      if (session.status === 'authenticated') {
        return <SettingsPanel />;
      }
      return (
        <View style={styles.content}>
          <AppText>Bạn đang sử dụng chế độ Khách.</AppText>
          <AppText muted>
            Đăng nhập để quản lý hồ sơ, quyền riêng tư và cài đặt thông báo của
            bạn.
          </AppText>
          <Button
            title="Đăng nhập"
            onPress={() => open({ name: 'auth', mode: 'login' })}
          />
          <Button
            title="Về màn hình chào mừng"
            variant="secondary"
            onPress={() => {
              close();
              onGuest();
            }}
          />
        </View>
      );
    case 'delete-account':
      // Handles its own signed-out state: it signs the user out once the request is accepted.
      return <DeleteAccountForm onGuest={onGuest} />;
    case 'profile-edit':
    case 'contact-verify':
    case 'change-password':
    case 'privacy':
    case 'notifications':
    case 'logout-confirm':
      if (session.status !== 'authenticated') {
        return (
          <View style={styles.content}>
            <EmptyState
              icon={<LockKeyhole size={28} color={colors.primary} />}
              title="Cần đăng nhập"
              description="Đăng nhập để tiếp tục."
            />
            <Button title="Đăng nhập" onPress={() => open({ name: 'auth', mode: 'login' })} />
            <Button title="Để sau" variant="ghost" onPress={close} />
          </View>
        );
      }
      switch (route.name) {
        case 'profile-edit':
          return <ProfileEditForm mode={route.mode} />;
        case 'contact-verify':
          return <ContactVerifyForm challenge={route.challenge} />;
        case 'change-password':
          return <ChangePasswordForm />;
        case 'privacy':
          return <PrivacyForm />;
        case 'notifications':
          return <NotificationSettingsForm />;
        default:
          return <LogoutConfirm onGuest={onGuest} />;
      }
    case 'about':
      return (
        <View style={styles.content}>
          <AppText variant="title">Học tập có không gian.</AppText>
          <AppText muted>
            StudySpace giúp bạn khám phá không gian học tập, chia sẻ tài liệu và
            kết nối với cộng đồng cùng học.
          </AppText>
          <AppText variant="caption" muted>
            StudySpace · Giai đoạn phát triển đầu tiên
          </AppText>
          <Button title="Tiếp tục khám phá" onPress={close} />
        </View>
      );
    case 'university-picker':
      return <UniversityMajorPickerModal returnToProfile={route.returnToProfile} />;
    case 'subjects-picker':
      return <SubjectsPickerModal returnToProfile={route.returnToProfile} />;
    case 'location-picker':
      return <LocationPickerModal />;
    case 'place-filter':
      return <PlaceFilterModal />;
    case 'place-sort':
      return <PlaceSortModal />;
    case 'map-place-quick':
      return <MapPlaceQuickModal placeId={route.placeId} />;
    case 'place-detail':
      return <PlaceDetailModal placeId={route.placeId} />;
    case 'photo-gallery':
      return (
        <PhotoGalleryModal
          placeId={route.placeId}
          images={route.images}
          initialIndex={route.initialIndex}
        />
      );
    case 'place-reviews':
      return <PlaceReviewsModal placeId={route.placeId} placeName={route.placeName} />;
    case 'review-form':
      return (
        <ReviewFormModal
          placeId={route.placeId}
          placeName={route.placeName}
          existing={route.existing}
        />
      );
    case 'suggestion-create':
      return <CreateSuggestionModal />;
    case 'suggestion-update':
      return <UpdateSuggestionModal place={route.place} />;
    case 'suggestion-detail':
      return <SuggestionDetailModal suggestionId={route.suggestionId} />;
  }
}

export function ModalHost({
  onWelcome,
  onContinue,
}: {
  onWelcome: () => void;
  onContinue: () => void;
}) {
  const { state, close, stay, discard } = useModal();
  const { request, answer } = useConfirmHost();
  // A question asked with useConfirm() while no modal is open (e.g. on a tab): ModalHost is the only
  // owner of native Modals, so it shows a compact one.
  if (!state.active) {
    return request ? (
      <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => answer(false)}>
        <View style={[styles.overlay, styles.center]}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => answer(false)} />
          <View style={[styles.panel, styles.compact]}>
            <ConfirmDialog
              {...request}
              onConfirm={() => answer(true)}
              onCancel={() => answer(false)}
            />
          </View>
        </View>
      </Modal>
    ) : null;
  }
  const covered = !!state.pending || !!request;
  const {
    title,
    size,
    scrollable = true,
    bare = false,
    dismissible = true,
  } = presentation(state.active);
  const dismiss = request ? () => answer(false) : state.busy ? () => {} : state.pending ? stay : dismissible ? close : () => {};
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, size === 'C' ? styles.center : styles.bottom]}
      >
        {size !== 'F' && (
          <Pressable
            accessible={false}
            style={StyleSheet.absoluteFill}
            onPress={dismiss}
          />
        )}
        <SafeAreaView
          edges={
            size === 'F'
              ? ['top', 'bottom', 'left', 'right']
              : ['bottom', 'left', 'right']
          }
          style={[
            styles.panel,
            size === 'F'
              ? styles.full
              : size === 'C'
              ? styles.compact
              : styles.large,
          ]}
        >
          <View
            accessibilityElementsHidden={covered}
            importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
            style={[styles.body, size === 'F' && !scrollable && styles.bodyFlex]}
          >
            {!bare && (
            <View style={styles.header}>
              <AppText variant="heading" style={styles.grow}>
                {title}
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng"
                testID="modal-close"
                disabled={state.busy}
                accessibilityState={{ disabled: state.busy }}
                onPress={close}
                style={[styles.close, state.busy && styles.closeDisabled]}
              >
                <X size={23} color={colors.ink} />
              </Pressable>
            </View>
            )}
            {bare ? (
              <ModalContent
                key={state.revision}
                route={state.active}
                onGuest={onWelcome}
                onContinue={onContinue}
              />
            ) : scrollable ? (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scroll}
              >
                <ModalContent
                  key={state.revision}
                  route={state.active}
                  onGuest={onWelcome}
                  onContinue={onContinue}
                />
              </ScrollView>
            ) : (
              <View style={styles.flexBody}>
                <ModalContent
                  key={state.revision}
                  route={state.active}
                  onGuest={onWelcome}
                  onContinue={onContinue}
                />
              </View>
            )}
          </View>
        </SafeAreaView>
        {/* Câu hỏi xác nhận nổi giữa màn hình trên form (vẫn trong Modal này, không mở Modal native thứ hai). */}
        {covered && (
          <View style={[StyleSheet.absoluteFill, styles.overlay, styles.center]}>
            <Pressable
              accessible={false}
              style={StyleSheet.absoluteFill}
              onPress={request ? () => answer(false) : stay}
            />
            <View style={[styles.panel, styles.compact]} testID="modal-confirm">
              {request ? (
                <ConfirmDialog
                  {...request}
                  onConfirm={() => answer(true)}
                  onCancel={() => answer(false)}
                />
              ) : (
                <View accessibilityViewIsModal style={styles.confirm}>
                  <AppText variant="heading">Rời khỏi form?</AppText>
                  <AppText muted>
                    Những thay đổi chưa lưu sẽ bị bỏ. Bạn có muốn tiếp tục chỉnh
                    sửa?
                  </AppText>
                  <Button title="Tiếp tục chỉnh sửa" onPress={stay} />
                  <Button
                    title="Bỏ thay đổi"
                    variant="secondary"
                    onPress={discard}
                  />
                </View>
              )}
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay },
  center: { justifyContent: 'center', padding: 24 },
  bottom: { justifyContent: 'flex-end' },
  panel: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  full: { flex: 1 },
  compact: { maxHeight: '90%', borderRadius: 24 },
  large: {
    maxHeight: '85%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  body: { flexShrink: 1 },
  bodyFlex: { flex: 1 },
  flexBody: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 24,
    paddingRight: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  grow: { flex: 1 },
  closeDisabled: { opacity: 0.4 },
  close: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: 24, paddingBottom: 32 },
  content: { gap: 18 },
  confirm: { padding: 24, gap: 18 },
});
