import { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import type { RealtimeSocket } from '@realtime/realtimeClient';
import { body, fail, mockApi, ok, page, resetApi, signedIn, superAdmin } from '../test/helpers';
import { App } from './App';
import { Providers } from './Providers';
import { RealtimeSync } from './RealtimeSync';

afterEach(resetApi);

const makePlace = (overrides: object = {}) => ({
  id: '65f000000000000000000011',
  name: 'Quán A',
  category: 'CAFE',
  address: { line1: '1 Lê Lợi', provinceCode: '79', wardCode: '26734', countryCode: 'VN' },
  location: { lat: 10.7769, lng: 106.7009 },
  images: [],
  hours: [],
  amenities: [],
  quietLevel: 'QUIET',
  studySuitability: 'BOTH',
  origin: 'MANUAL',
  status: 'PUBLISHED',
  ratingAverage: 0,
  ratingCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  version: 2,
  fieldStates: [],
  sources: [],
  ...overrides,
});

function start(path: string) {
  const socket: RealtimeSocket & { sent: string[] } = {
    readyState: 0,
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    sent: [],
    send(data) {
      this.sent.push(data);
    },
    close() {},
  };
  const createSocket = () => socket;
  render(
    <MemoryRouter initialEntries={[path]}>
      <Providers client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RealtimeSync createSocket={createSocket} />
        <App />
      </Providers>
    </MemoryRouter>,
  );
  return {
    socket,
    open: () =>
      act(async () => {
        socket.readyState = 1;
        socket.onopen?.({});
      }),
    changed: (...topics: string[]) =>
      act(async () => socket.onmessage?.({ data: JSON.stringify({ type: 'changed', topics }) })),
  };
}

const routes = (current: () => object) => ({
  ...signedIn(superAdmin()),
  'GET /admin/places': () => ok(page([current()])),
  'GET /admin/places/65f000000000000000000011': () => ok(current()),
  'GET /locations/provinces': () => ok(page([])),
  'GET /locations/wards': () => ok(page([])),
  'GET /taxonomies/amenities': () => ok(page([])),
  'GET /admin/place-attributes': () => ok(page([])),
});

it('reloads the open list when somebody changes a place', async () => {
  let place = makePlace();
  mockApi(routes(() => place));
  const live = start('/places');
  expect(await screen.findByText('Quán A')).toBeInTheDocument();
  await live.open();
  await waitFor(() => expect(live.socket.sent).toEqual([JSON.stringify({ type: 'auth', token: 'access-1' })]));
  place = makePlace({ name: 'Quán B', version: 3 });
  await live.changed('places');
  expect(await screen.findByText('Quán B')).toBeInTheDocument();
});

it('keeps what the admin is typing, warns, and still sends the old version so the server can refuse', async () => {
  const user = userEvent.setup();
  let place = makePlace();
  let sent: { version?: number; name?: string } | undefined;
  mockApi({
    ...routes(() => place),
    'PATCH /admin/places/65f000000000000000000011': (_url, init) => {
      sent = body(init);
      return fail(409, 'VERSION_CONFLICT', 'Dữ liệu đã thay đổi.');
    },
  });
  const live = start('/places/65f000000000000000000011/edit');
  const name = await screen.findByLabelText(/Tên địa điểm/);
  await waitFor(() => expect(name).toHaveValue('Quán A'));
  await live.open();
  await user.type(name, ' mới');

  place = makePlace({ name: 'Tên của người khác', version: 3 });
  await live.changed('places');
  expect(await screen.findByText(/vừa được cập nhật ở nơi khác/)).toBeInTheDocument();
  expect(name).toHaveValue('Quán A mới');

  await user.click(screen.getByRole('button', { name: 'Xem trước & lưu' }));
  const confirm = (await screen.findAllByRole('button')).filter(b => /xác nhận|^lưu/i.test(b.textContent ?? '')).at(-1)!;
  await user.click(confirm);
  await waitFor(() => expect(sent).toMatchObject({ version: 2, name: 'Quán A mới' }));

  await user.click((await screen.findAllByRole('button', { name: 'Tải lại dữ liệu mới nhất' })).at(-1)!);
  await waitFor(() => expect(screen.getByLabelText(/Tên địa điểm/)).toHaveValue('Tên của người khác'));
});
