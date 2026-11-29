import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import AdminEmailQueue from './AdminEmailQueue';

jest.mock('axios');

const queueItems = [
  {
    id: 11,
    recipient: 'queued@example.com',
    subject: 'Queued message',
    body: '<p>Queued body</p>',
    status: 'QUEUED',
    event: 'newsletter',
    retryCount: 0
  },
  {
    id: 12,
    recipient: 'failed@example.com',
    subject: 'Failed message',
    body: '<p>Failed body</p>',
    status: 'FAILED',
    event: 'newsletter',
    retryCount: 1
  },
  {
    id: 13,
    recipient: 'sending@example.com',
    subject: 'Sending message',
    body: '<p>Sending body</p>',
    status: 'PROCESSING',
    event: 'newsletter',
    retryCount: 0
  },
  {
    id: 14,
    recipient: 'cancelled@example.com',
    subject: 'Cancelled message',
    body: '<p>Cancelled body</p>',
    status: 'CANCELLED',
    event: 'newsletter',
    retryCount: 1
  },
  {
    id: 15,
    recipient: 'retrying@example.com',
    subject: 'Retrying message',
    body: '<p>Retrying body</p>',
    status: 'RETRYING',
    event: 'newsletter',
    retryCount: 2
  }
];

beforeEach(() => {
  axios.get.mockResolvedValue({ data: queueItems });
  axios.put.mockResolvedValue({ data: { ok: true } });
  axios.post.mockResolvedValue({ data: { ok: true } });
  axios.delete.mockResolvedValue({ data: { ok: true } });
  window.confirm = jest.fn(() => true);
});

test('offers edit and delete for queued emails, retry only for failed emails', async () => {
  render(<AdminEmailQueue />);

  await screen.findByText('queued@example.com');
  const queuedItem = screen.getByText('queued@example.com').closest('.admin-email-queue__item');
  const failedItem = screen.getByText('failed@example.com').closest('.admin-email-queue__item');
  const cancelledItem = screen.getByText('cancelled@example.com').closest('.admin-email-queue__item');
  const processingItem = screen.getByText('sending@example.com').closest('.admin-email-queue__item');
  const retryingItem = screen.getByText('retrying@example.com').closest('.admin-email-queue__item');

  expect(within(queuedItem).getByRole('button', { name: 'Retry' })).toBeDisabled();
  expect(within(queuedItem).getByRole('button', { name: 'Edit' })).toBeEnabled();
  expect(within(queuedItem).getByRole('button', { name: 'Delete' })).toBeEnabled();
  expect(within(failedItem).getByRole('button', { name: 'Retry' })).toBeEnabled();
  expect(within(failedItem).getByRole('button', { name: 'Edit' })).toBeDisabled();
  expect(within(failedItem).getByRole('button', { name: 'Delete' })).toBeEnabled();
  expect(within(cancelledItem).getByRole('button', { name: 'Retry' })).toBeEnabled();
  expect(within(cancelledItem).getByRole('button', { name: 'Edit' })).toBeDisabled();
  expect(within(cancelledItem).getByRole('button', { name: 'Delete' })).toBeEnabled();
  for (const item of [processingItem, retryingItem]) {
    expect(within(item).getByRole('button', { name: 'Retry' })).toBeDisabled();
    expect(within(item).getByRole('button', { name: 'Edit' })).toBeDisabled();
    expect(within(item).getByRole('button', { name: 'Delete' })).toBeDisabled();
  }
});

test('edits queued recipient, subject, and body through the queue API', async () => {
  render(<AdminEmailQueue />);

  await screen.findByText('queued@example.com');
  const queuedItem = screen.getByText('queued@example.com').closest('.admin-email-queue__item');
  fireEvent.click(within(queuedItem).getByRole('button', { name: 'Edit' }));

  fireEvent.change(within(queuedItem).getByLabelText('Recipient'), { target: { value: 'updated@example.com' } });
  fireEvent.change(within(queuedItem).getByLabelText('Subject'), { target: { value: 'Updated subject' } });
  fireEvent.change(within(queuedItem).getByLabelText('Email body'), { target: { value: '<p>Updated body</p>' } });
  fireEvent.click(within(queuedItem).getByRole('button', { name: 'Save changes' }));

  await waitFor(() => {
    expect(axios.put).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/email\/queue\/11$/),
      { to: 'updated@example.com', subject: 'Updated subject', body: '<p>Updated body</p>' },
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });
  expect(await screen.findByRole('status')).toHaveTextContent('Queued email updated.');
});

test('retries failed email and confirms deletion of a queued email', async () => {
  render(<AdminEmailQueue />);

  await screen.findByText('failed@example.com');
  const failedItem = screen.getByText('failed@example.com').closest('.admin-email-queue__item');
  fireEvent.click(within(failedItem).getByRole('button', { name: 'Retry' }));

  await waitFor(() => {
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/email\/queue\/12\/retry$/),
      {},
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  await waitFor(() => {
    const failedItem = screen.getByText('failed@example.com').closest('.admin-email-queue__item');
    expect(within(failedItem).getByRole('button', { name: 'Retry' })).toBeEnabled();
  });
  const queuedItem = screen.getByText('queued@example.com').closest('.admin-email-queue__item');
  fireEvent.click(within(queuedItem).getByRole('button', { name: 'Delete' }));
  await waitFor(() => {
    expect(axios.delete).toHaveBeenCalledWith(
      expect.stringMatching(/\/admin\/email\/queue\/11$/),
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });
  expect(window.confirm).toHaveBeenCalledWith('Delete the queued email to queued@example.com?');
});
