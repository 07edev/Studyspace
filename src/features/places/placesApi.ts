import type { SessionManager } from '../../shared/auth/sessionManager';
import type {
  BooleanResult,
  DuplicateCheck,
  DuplicateResult,
  GeocodedLocation,
  Review,
  ReviewWrite,
  Suggestion,
  SuggestionCreate,
  UploadedPlaceImage,
} from '../../shared/contracts/places';
import { withQuery } from '../../shared/query';

export function placesApi(session: SessionManager) {
  return {
    addFavorite(placeId: string) {
      return session.request<BooleanResult>(`/users/me/favorites/places/${placeId}`, {
        method: 'PUT',
      });
    },
    removeFavorite(placeId: string) {
      return session.request<void>(`/users/me/favorites/places/${placeId}`, {
        method: 'DELETE',
      });
    },
    createReview(placeId: string, body: ReviewWrite) {
      return session.request<Review>(`/places/${placeId}/reviews`, {
        method: 'POST',
        body,
      });
    },
    updateReview(reviewId: string, body: ReviewWrite) {
      return session.request<Review>(`/reviews/${reviewId}`, {
        method: 'PATCH',
        body,
      });
    },
    deleteReview(reviewId: string) {
      return session.request<void>(`/reviews/${reviewId}`, {
        method: 'DELETE',
      });
    },
    checkSuggestionDuplicate(body: DuplicateCheck) {
      return session.request<DuplicateResult>('/place-suggestions/duplicate-check', {
        method: 'POST',
        body,
      });
    },
    createSuggestion(body: SuggestionCreate, idempotencyKey: string) {
      return session.request<Suggestion>('/place-suggestions', {
        method: 'POST',
        body,
        idempotencyKey,
      });
    },
    geocodeAddress(params: { line1?: string; provinceCode?: string; wardCode?: string }) {
      return session.publicRequest<GeocodedLocation>(withQuery('/locations/geocode', params));
    },
    reverseGeocode(params: { lat: number; lng: number }) {
      return session.publicRequest<GeocodedLocation>(withQuery('/locations/reverse', params));
    },
    uploadPlaceImage(file: { uri: string; name: string; mimeType: string }) {
      const formData = new FormData();
      formData.append('purpose', 'PLACE_IMAGE');
      formData.append('file', {
        uri: file.uri,
        name: file.name,
        type: file.mimeType,
      } as unknown as Blob);
      return session.request<UploadedPlaceImage>('/places/images', {
        method: 'POST',
        body: formData,
        timeoutMs: 30_000,
      });
    },
  };
}
