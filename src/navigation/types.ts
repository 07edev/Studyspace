import type { ContactChallenge } from '../shared/contracts/auth';
import type { ImageRef, Place, Review } from '../shared/contracts/places';

export type AppTabParamList = {
  Home: undefined;
  Explore: undefined;
  Community: undefined;
  Documents: undefined;
  Profile: undefined;
};
export type FeatureId =
  | 'places'
  | 'community'
  | 'documents'
  | 'favorites'
  | 'suggestions'
  | 'my-posts'
  | 'saved-posts'
  | 'my-documents'
  | 'my-reports'
  | 'notifications';
export type ModalRoute =
  | {
      name: 'auth';
      mode: 'login' | 'register' | 'verify' | 'forgot';
      // verify only: the address being verified and seconds until a new code may be requested.
      email?: string;
      resendIn?: number;
    }
  | { name: 'session-ended'; reason: 'expired' | 'suspended' }
  /** Thông điệp trong hộp quà của ông già Noel (giao diện sự kiện Noel). */
  | { name: 'noel-gift'; message: string }
  /** Lời chúc đầu năm trong phong bao lì xì (giao diện Chúc mừng năm mới & Tết). */
  | { name: 'tet-gift'; message: string }
  | { name: 'auth-required'; reason: string }
  | { name: 'feature'; feature: FeatureId }
  | { name: 'post-editor'; postId?: string }
  | { name: 'document-editor'; documentId?: string }
  // U30 (TV3). focusCommentId scrolls to that comment and outlines it briefly (from U45).
  | { name: 'post-comments'; postId: string; focusCommentId?: string; focusParentId?: string }
  // U54 (TV3). TV2 opens it for PLACE/REVIEW, TV1 for USER.
  | { name: 'report-content'; targetType: 'PLACE' | 'REVIEW' | 'POST' | 'COMMENT' | 'DOCUMENT' | 'USER'; targetId: string }
  | { name: 'document-detail'; documentId: string }
  // U46 edit profile / U05 complete profile right after sign-up.
  | { name: 'profile-edit'; mode?: 'edit' | 'complete' }
  // U47: confirm an email change with the code that was sent.
  | { name: 'contact-verify'; challenge: ContactChallenge }
  | { name: 'settings' }
  | { name: 'change-password' }
  | { name: 'privacy' }
  | { name: 'notifications' }
  | { name: 'logout-confirm' }
  | { name: 'delete-account' }
  | { name: 'about' }
  // TV2 (M9): Taxonomy pickers & Places Explore modals (U07-U14)
  | { name: 'university-picker'; returnToProfile?: boolean }
  | { name: 'subjects-picker'; returnToProfile?: boolean }
  | { name: 'location-picker' }
  | { name: 'place-filter' }
  | { name: 'place-sort' }
  | { name: 'map-place-quick'; placeId: string }
  | { name: 'place-detail'; placeId: string }
  | { name: 'photo-gallery'; placeId: string; images: ImageRef[]; initialIndex?: number }
  // TV2 (M10): Reviews & Place Suggestions modals (U15-U16, U20, U23, U27)
  | { name: 'place-reviews'; placeId: string; placeName?: string }
  | { name: 'review-form'; placeId: string; placeName?: string; existing?: Review }
  | { name: 'suggestion-create' }
  | { name: 'suggestion-update'; place: Place }
  | { name: 'suggestion-detail'; suggestionId: string };
export type ModalSize = 'C' | 'L' | 'F';
