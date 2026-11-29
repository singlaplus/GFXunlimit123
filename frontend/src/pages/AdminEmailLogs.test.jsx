import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import AdminEmailLogs from './AdminEmailLogs';

jest.mock('axios');

const failedLog = {
  id: 6,
  email_id: 'retry-job-6',
  from_email: 'mailer@example.com',
  recipient: 'failed@example.com',
  event: 'newsletter',
  template_id: 3,
  subject: 'Delivery failed',
  status: 'FAILED',
  queued_at: '2026-11-29T10:00:00.000Z',
  sent_at: null,
  failed_at: '2026-11-29T10:01:00.000Z',
  retry_count: 1,
  error: 'Temporary delivery error',
  related_user_id: 4,
  related_order_id: null,
  related_asset_id: null
};

beforeEach(() => {
  axios.get.mockResolvedValue({ data: { logs: [failedLog], total: 1 } });
  axios.post.mockResolvedValue({ data: { ok: true, status: 'QUEUED' } });
});

test('renders log details in desktop table and responsive cards', async () => {
  const { container } = render(<AdminEmailLogs />);

  expect(await screen.findByRole('heading', { name: 'Email delivery history' })).toBeInTheDocument();
  await waitFor(() => {
    expect(container.querySelector('.admin-email-logs__card')).toBeInTheDocument();
  });
  expect(container.querySelector('.admin-email-logs__table')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Sr. No.' })).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'Email ID' })).not.toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'From Email' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Recipient Email' })).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledWith(
    expect.stringMatching(/\/admin\/email\/logs$/),
    expect.objectContaining({ params: { limit: 20, offset: 0, sortBy: 'queued_at', sortOrder: 'desc' } })
  );
  const row = container.querySelector('.admin-email-logs__table tbody tr');
  expect(row.cells[0]).toHaveTextContent('1');
  expect(row.cells[1]).toHaveTextContent('mailer@example.com');
  expect(row.cells[2]).toHaveTextContent('failed@example.com');
  expect(within(row).queryByText('retry-job-6')).not.toBeInTheDocument();
  const card = container.querySelector('.admin-email-logs__card');
  expect(card).toBeInTheDocument();
  expect(within(card).getByText('Sr. No. 1')).toBeInTheDocument();
  expect(within(card).queryByText('retry-job-6')).not.toBeInTheDocument();
  expect(within(card).getByText('mailer@example.com')).toBeInTheDocument();
  expect(within(card).getByText('Recipient Email')).toBeInTheDocument();
  expect(within(card).getByText('failed@example.com')).toBeInTheDocument();
  expect(within(card).getByText('FAILED')).toBeInTheDocument();
  expect(within(card).getByText('Temporary delivery error')).toBeInTheDocument();
  expect(within(card).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
});

test('paginates through the latest 20 logs per page', async () => {
  useLocation.mockReturnValue({ pathname: '/admin', search: '' });
  axios.get.mockResolvedValue({ data: { logs: [failedLog], total: 41 } });
  render(<AdminEmailLogs />);

  fireEvent.click(await screen.findByRole('button', { name: 'Next ▶' }));

  await waitFor(() => {
    expect(axios.get).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/admin\/email\/logs$/),
      expect.objectContaining({ params: { limit: 20, offset: 20, sortBy: 'queued_at', sortOrder: 'desc' } })
    );
  });
  expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
});

test('sorts log fields in ascending and descending order across pages', async () => {
  useLocation.mockReturnValue({ pathname: '/admin', search: '' });
  render(<AdminEmailLogs />);

  fireEvent.click(await screen.findByRole('button', { name: 'Sort by Recipient Email ascending' }));
  await waitFor(() => {
    expect(axios.get).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/admin\/email\/logs$/),
      expect.objectContaining({ params: { limit: 20, offset: 0, sortBy: 'recipient', sortOrder: 'asc' } })
    );
  });
  expect(screen.getByRole('columnheader', { name: 'Recipient Email' })).toHaveAttribute('aria-sort', 'ascending');

  fireEvent.click(screen.getByRole('button', { name: 'Recipient Email, sorted ascending; click to sort descending' }));
  await waitFor(() => {
    expect(axios.get).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/admin\/email\/logs$/),
      expect.objectContaining({ params: { limit: 20, offset: 0, sortBy: 'recipient', sortOrder: 'desc' } })
    );
  });
  expect(screen.getByRole('columnheader', { name: 'Recipient Email' })).toHaveAttribute('aria-sort', 'descending');
});

test('exposes sorting controls when logs are shown as responsive cards', async () => {
  render(<AdminEmailLogs />);
  const sortSelect = await screen.findByLabelText('Sort by');

  fireEvent.change(sortSelect, { target: { value: 'status' } });
  await waitFor(() => {
    expect(axios.get).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/admin\/email\/logs$/),
      expect.objectContaining({ params: { limit: 20, offset: 0, sortBy: 'status', sortOrder: 'asc' } })
    );
  });

  fireEvent.click(screen.getByRole('button', { name: 'Switch to descending order' }));
  await waitFor(() => {
    expect(axios.get).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/admin\/email\/logs$/),
      expect.objectContaining({ params: { limit: 20, offset: 0, sortBy: 'status', sortOrder: 'desc' } })
    );
  });
});

test('passes global search queries to the paginated logs API', async () => {
  render(<AdminEmailLogs />);
  fireEvent.change(await screen.findByRole('searchbox', { name: 'Search email logs' }), {
    target: { value: 'invoice@example.com' }
  });

  await waitFor(() => {
    expect(axios.get).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/admin\/email\/logs$/),
      expect.objectContaining({
        params: {
          limit: 20,
          offset: 0,
          sortBy: 'queued_at',
          sortOrder: 'desc',
          q: 'invoice@example.com'
        }
      })
    );
  }, { timeout: 1500 });
});

test('exports all logs as CSV across API pages', async () => {
  localStorage.setItem('token', 'test-token');
  const firstExportBatch = Array.from({ length: 100 }, (_, index) => ({
    ...failedLog,
    id: index + 1,
    recipient: `user${index + 1}@example.com`
  }));
  const lastExportLog = { ...failedLog, id: 101, recipient: 'last@example.com', subject: '=FORMULA()' };
  axios.get.mockImplementation((url, { params }) => Promise.resolve({
    data: params.limit === 20
      ? { logs: [failedLog], total: 101 }
      : { logs: params.offset === 0 ? firstExportBatch : [lastExportLog], total: 101 }
  }));

  const originalBlob = global.Blob;
  const blobParts = [];
  global.Blob = jest.fn((parts, options) => {
    blobParts.push(...parts);
    return { parts, options };
  });
  const createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: jest.fn(() => 'blob:email-logs') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: jest.fn() });
  const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  try {
    render(<AdminEmailLogs />);
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search email logs' }), {
      target: { value: 'newsletter' }
    });
    await waitFor(() => {
      expect(axios.get).toHaveBeenLastCalledWith(
        expect.stringMatching(/\/admin\/email\/logs$/),
        expect.objectContaining({ params: { limit: 20, offset: 0, sortBy: 'queued_at', sortOrder: 'desc', q: 'newsletter' } })
      );
    }, { timeout: 1500 });
    fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));

    await waitFor(() => {
      expect(axios.get).toHaveBeenCalledWith(
        expect.stringMatching(/\/admin\/email\/logs$/),
        expect.objectContaining({ params: { limit: 100, offset: 100, sortBy: 'queued_at', sortOrder: 'desc', q: 'newsletter' } })
      );
      expect(clickSpy).toHaveBeenCalled();
    });
    const csv = blobParts.join('');
    expect(csv).toContain('"Sr. No."');
    expect(csv).toContain('"last@example.com"');
    expect(csv).toContain(`"'=FORMULA()"`);
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.objectContaining({
      options: { type: 'text/csv;charset=utf-8;' }
    }));
  } finally {
    global.Blob = originalBlob;
    if (createObjectUrlDescriptor) Object.defineProperty(URL, 'createObjectURL', createObjectUrlDescriptor);
    else delete URL.createObjectURL;
    if (revokeObjectUrlDescriptor) Object.defineProperty(URL, 'revokeObjectURL', revokeObjectUrlDescriptor);
    else delete URL.revokeObjectURL;
    clickSpy.mockRestore();
    localStorage.removeItem('token');
  }
});

test('exports a custom date range selected from the calendar', async () => {
  localStorage.setItem('token', 'test-token');
  const createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: jest.fn(() => 'blob:email-logs') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: jest.fn() });
  const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  try {
    render(<AdminEmailLogs />);
    fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));

    expect(screen.getByRole('button', { name: 'Last 30 days' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 90 days' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'This year' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last year' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Custom date' }));

    const nextMonth = new Date();
    nextMonth.setDate(1);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const datePrefix = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}`;
    const from = `${datePrefix}-03`;
    const to = `${datePrefix}-21`;
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    fireEvent.click(screen.getByRole('button', { name: `Select date ${from}` }));
    expect(screen.getByText('Choose end date')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Select date ${to}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Export custom range' }));

    await waitFor(() => {
      expect(axios.get).toHaveBeenCalledWith(
        expect.stringMatching(/\/admin\/email\/logs$/),
        expect.objectContaining({
          params: {
            limit: 100,
            offset: 0,
            sortBy: 'queued_at',
            sortOrder: 'desc',
            from,
            to
          }
        })
      );
      expect(clickSpy).toHaveBeenCalled();
    });
  } finally {
    if (createObjectUrlDescriptor) Object.defineProperty(URL, 'createObjectURL', createObjectUrlDescriptor);
    else delete URL.createObjectURL;
    if (revokeObjectUrlDescriptor) Object.defineProperty(URL, 'revokeObjectURL', revokeObjectUrlDescriptor);
    else delete URL.revokeObjectURL;
    clickSpy.mockRestore();
    localStorage.removeItem('token');
  }
});

test('closes the export calendar on outside click or Escape, but not inside clicks', async () => {
  render(<AdminEmailLogs />);
  fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
  fireEvent.click(screen.getByRole('button', { name: 'Custom date' }));

  const dialogName = 'Choose CSV date range';
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Next month' }));
  expect(screen.getByRole('dialog', { name: dialogName })).toBeInTheDocument();

  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('dialog', { name: dialogName })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: dialogName })).not.toBeInTheDocument();
});

test('emails a captured log snapshot and starts the cancelable 60-minute timer', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  localStorage.setItem('token', 'test-token');
  axios.get.mockImplementation((url) => Promise.resolve({
    data: url.endsWith('/clear-schedule')
      ? { schedule: null, snapshot: null }
      : { logs: [failedLog], total: 1 }
  }));
  axios.post.mockImplementation((url) => Promise.resolve({
    data: url.endsWith('/clear-snapshot')
      ? { snapshotId: 'snapshot-123', snapshotCount: 2, expiresAt: '2026-11-29T13:00:00.000Z' }
      : {
        schedule: {
          id: 'snapshot-123',
          snapshotCount: 2,
          runAt: new Date(Date.now() + 60 * 60 * 1000).toISOString()
        }
      }
  }));

  try {
    render(<AdminEmailLogs />);
    fireEvent.click(await screen.findByRole('button', { name: 'Clear logs' }));

    const dialog = await screen.findByRole('dialog', { name: 'Email a snapshot of all logs' });
    fireEvent.change(within(dialog).getByLabelText('Recipient email'), {
      target: { value: 'archive@example.com' }
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send CSV & start timer' }));

    expect(await screen.findByText(/2 captured logs will be cleared in/)).toBeInTheDocument();
    expect(axios.post).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/admin\/email\/logs\/clear-snapshot$/),
      {},
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(axios.post).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/admin\/email\/logs\/clear-snapshot\/snapshot-123\/send$/),
      { email: 'archive@example.com' },
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(screen.getByRole('button', { name: 'Cancel timer' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel timer' }));
    await waitFor(() => {
      expect(axios.post).toHaveBeenNthCalledWith(
        3,
        expect.stringMatching(/\/admin\/email\/logs\/clear-snapshot\/snapshot-123\/cancel$/),
        {},
        expect.objectContaining({ headers: expect.any(Object) })
      );
    });
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    localStorage.removeItem('token');
  }
});

test('restores an active timer and cancels it without deleting logs', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  localStorage.setItem('token', 'test-token');
  axios.get.mockImplementation((url) => Promise.resolve({
    data: url.endsWith('/clear-schedule')
      ? {
        schedule: {
          id: 'snapshot-456',
          snapshotId: 'snapshot-456',
          status: 'scheduled',
          recipientEmail: 'archive@example.com',
          snapshotCount: 4,
          runAt: new Date(Date.now() + 60 * 60 * 1000).toISOString()
        }
      }
      : { logs: [failedLog], total: 1 }
  }));

  try {
    render(<AdminEmailLogs />);
    expect(await screen.findByText(/4 captured logs will be cleared in/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel timer' }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringMatching(/\/admin\/email\/logs\/clear-snapshot\/snapshot-456\/cancel$/),
        {},
        expect.objectContaining({ headers: expect.any(Object) })
      );
    });
    expect(await screen.findByRole('button', { name: 'Clear logs' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel timer' })).not.toBeInTheDocument();
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    localStorage.removeItem('token');
  }
});

test('does not request cleanup status on mobile and tablet widths', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 900 });
  render(<AdminEmailLogs />);

  try {
    expect(await screen.findByRole('heading', { name: 'Email delivery history' })).toBeInTheDocument();
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(axios.get).not.toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/email\/logs\/clear-schedule$/),
      expect.anything()
    );
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  }
});

test('preserves the retry action for failed logs', async () => {
  const { container } = render(<AdminEmailLogs />);
  const card = await waitFor(() => {
    const item = container.querySelector('.admin-email-logs__card');
    expect(item).toBeInTheDocument();
    return item;
  });

  fireEvent.click(within(card).getByRole('button', { name: 'Retry' }));

  await waitFor(() => {
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/email\/queue\/6\/retry$/),
      {},
      expect.objectContaining({ headers: expect.any(Object) })
    );
    expect(axios.get).toHaveBeenCalledTimes(2);
  });
});
