import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { body, makeAdmin, mockApi, ok, page, renderApp, resetApi, signedIn, superAdmin, userRow } from '../test/helpers';

beforeEach(resetApi);
afterEach(resetApi);

const place = {
  id: 'pl1', name: 'The Study Hub', category: 'CAFE',
  address: { line1: '123 Lê Lợi', provinceCode: '79', countryCode: 'VN' },
  location: { lat: 10.7, lng: 106.7 }, images: [], hours: [], amenities: [],
  quietLevel: 'QUIET', studySuitability: 'BOTH', origin: 'MANUAL', status: 'PUBLISHED',
  ratingAverage: 0, ratingCount: 0, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', version: 2,
};
const review = { id: 'r1', placeId: 'pl1', placeName: 'The Study Hub', rating: 5, content: 'Tốt', status: 'PUBLISHED', author: { id: 'user1', displayName: 'An' }, createdAt: '2026-01-01T00:00:00.000Z' };
const routes = (extra = {}) => ({
  ...signedIn(superAdmin()),
  'GET /admin/users': () => ok(page([userRow()])),
  'GET /admin/users/user1': () => ok({ user: userRow(), moderationHistory: [] }),
  'GET /admin/users/user1/posts': () => ok(page([])),
  'GET /admin/users/user1/reviews': () => ok(page([review])),
  'GET /admin/places': () => ok(page([place])),
  'GET /admin/places/pl1': () => ok(place),
  'GET /locations/provinces': () => ok(page([])),
  'GET /locations/wards': () => ok(page([])),
  'GET /taxonomies/amenities': () => ok(page([])),
  ...extra,
});
const dialogNames = () => screen.queryAllByRole('dialog').map(d => within(d).getAllByRole('heading')[0].textContent);

describe('modal stack', () => {
  it('opens a related item on top and returns one level at a time, with the page still underneath', async () => {
    mockApi(routes());
    renderApp('/users');
    await userEvent.click(await screen.findByText('An Nguyen')); // anywhere in the row
    await userEvent.click(await screen.findByRole('tab', { name: 'Đánh giá' }));
    await userEvent.click(await screen.findByRole('button', { name: 'The Study Hub' }));
    await screen.findByRole('dialog', { name: 'The Study Hub' });
    expect(dialogNames()).toEqual(['An Nguyen', 'The Study Hub']);
    expect(screen.getByRole('heading', { level: 1, name: 'Người dùng' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialogNames()).toEqual(['An Nguyen']));
    expect(screen.getByRole('tab', { name: 'Đánh giá' })).toHaveAttribute('aria-selected', 'true'); // not reset
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialogNames()).toEqual([]));
  });

  it('restores the whole stack from the address, and closes it from the top', async () => {
    mockApi(routes());
    renderApp('/users?open=user:user1&open=place:pl1');
    await screen.findByRole('dialog', { name: 'The Study Hub' });
    await waitFor(() => expect(dialogNames()).toEqual(['An Nguyen', 'The Study Hub']));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'The Study Hub' })).getByRole('button', { name: 'Đóng' }));
    await waitFor(() => expect(dialogNames()).toEqual(['An Nguyen']));
  });

  it('checks the permission of each modal, not only of the page', async () => {
    const api = mockApi(routes({ ...signedIn(makeAdmin()) })); // USERS.READ only
    renderApp('/users?open=place:pl1');
    expect(await screen.findByText('Bạn không có quyền truy cập mục này')).toBeInTheDocument();
    expect(api.count('GET /admin/places/pl1')).toBe(0);
  });

  it('ignores an unknown modal in the address', async () => {
    mockApi(routes());
    renderApp('/users?open=nope:1&open=queue:constructor');
    await screen.findByText('An Nguyen');
    expect(dialogNames()).toEqual(['Không mở được']);
  });
});

describe('editing a place in a modal', () => {
  it('asks before losing changes, then saves only what changed and returns to the list', async () => {
    const sent: unknown[] = [];
    mockApi(routes({
      'PATCH /admin/places/pl1': (_u: URL, init: RequestInit) => (sent.push(body(init)), ok({ ...place, name: 'Tên mới', version: 3 })),
    }));
    renderApp('/places');
    await userEvent.click(await screen.findByRole('button', { name: 'Sửa The Study Hub' }));
    const form = await screen.findByRole('dialog', { name: 'Chỉnh sửa: The Study Hub' });
    const name = within(form).getByLabelText(/Tên địa điểm/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Tên mới');

    await userEvent.click(within(form).getByRole('button', { name: 'Hủy' }));
    const ask = await screen.findByRole('alertdialog');
    await userEvent.click(within(ask).getByRole('button', { name: 'Hủy' }));
    expect(name).toHaveValue('Tên mới');

    await userEvent.click(within(form).getByRole('button', { name: 'Xem trước & lưu' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Xác nhận lưu' }));
    expect(await screen.findByText('Đã lưu cập nhật địa điểm.')).toBeInTheDocument();
    expect(sent).toEqual([{ version: 2, name: 'Tên mới' }]);
    await waitFor(() => expect(dialogNames()).toEqual([]));
  });
});
