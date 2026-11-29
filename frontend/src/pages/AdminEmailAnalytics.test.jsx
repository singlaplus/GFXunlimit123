import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import AdminEmailAnalytics from './AdminEmailAnalytics';

jest.mock('axios');

describe('AdminEmailAnalytics', () => {
  it('renders premium summary cards and range presets', async () => {
    axios.get.mockResolvedValue({
      data: {
        totals: { sent: 12, delivered: 10, opened: 6, clicked: 2, total: 12 },
        daily: [],
        range: '7d'
      }
    });

    render(<AdminEmailAnalytics />);

    expect(await screen.findByText('Email Analytics')).toBeInTheDocument();
    expect(screen.getAllByText('Sent').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Delivered').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Opened').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Clicked').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /today/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /last 7 days/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /custom/i })).toBeInTheDocument();
  });

  it('shows a metric selector for the connected trend chart', async () => {
    axios.get.mockResolvedValue({
      data: {
        totals: { sent: 4, delivered: 2, opened: 1, clicked: 0, total: 4 },
        daily: [{ day: '2026-07-20', sent_count: 2, delivered_count: 1, opened_count: 0, clicked_count: 0 }, { day: '2026-07-21', sent_count: 4, delivered_count: 2, opened_count: 1, clicked_count: 0 }],
        range: '7d'
      }
    });

    render(<AdminEmailAnalytics />);

    expect(await screen.findByLabelText(/trend metric/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/trend metric/i), { target: { value: 'delivered' } });
    expect(screen.getByText('Delivered trend')).toBeInTheDocument();
  });

  it('keeps 30-day chart labels readable and exposes point values', async () => {
    const daily = Array.from({ length: 18 }, (_, index) => ({
      day: `2026-11-${String(index + 1).padStart(2, '0')}`,
      sent_count: index === 17 ? 20 : 2,
      delivered_count: 1,
      opened_count: 0,
      clicked_count: 0,
    })).filter((_, index) => index !== 5);
    axios.get.mockResolvedValue({
      data: {
        totals: { sent: 20, delivered: 18, opened: 4, clicked: 2 },
        daily,
        range: '30d',
      },
    });
    const { container } = render(<AdminEmailAnalytics />);

    expect(await screen.findByText('Sent trend')).toBeInTheDocument();
    expect(container.querySelectorAll('.admin-email-analytics__axis-label')).toHaveLength(5);
    expect([...container.querySelectorAll('.admin-email-analytics__axis-y-label')].map((tick) => tick.textContent)).toEqual(['0', '10', '20']);

    fireEvent.click(screen.getByRole('button', { name: '2026-11-18: 20 sent' }));
    expect(screen.getByRole('status')).toHaveTextContent('2026-11-18 · 20 sent');

    fireEvent.click(screen.getByRole('button', { name: '2026-11-06: 0 sent' }));
    expect(screen.getByRole('status')).toHaveTextContent('2026-11-06 · 0 sent');
  });

  it('scales long-range chart points by date and labels years', async () => {
    axios.get.mockResolvedValue({
      data: {
        totals: { sent: 7, delivered: 7, opened: 0, clicked: 0 },
        daily: [
          { day: '2011-01-01', sent_count: 2 },
          { day: '2011-01-02', sent_count: 3 },
          { day: '2018-01-01', sent_count: 7 },
        ],
        range: 'lifetime',
      },
    });
    const { container } = render(<AdminEmailAnalytics />);

    expect(await screen.findByText('Sent trend')).toBeInTheDocument();

    const firstX = Number(container.querySelector('[data-testid="analytics-bar-2011-01-01"]').getAttribute('cx'));
    const nextDayX = Number(container.querySelector('[data-testid="analytics-bar-2011-01-02"]').getAttribute('cx'));
    const lastX = Number(container.querySelector('[data-testid="analytics-bar-2018-01-01"]').getAttribute('cx'));
    expect(nextDayX - firstX).toBeLessThan(1);
    expect(lastX - firstX).toBeGreaterThan(250);
    expect([...container.querySelectorAll('.admin-email-analytics__axis-label')].map((label) => label.textContent)).toEqual(['2011', '2014', '2018']);
  });

  it('keeps the selected range during periodic refreshes', async () => {
    jest.useFakeTimers();
    axios.get.mockResolvedValue({
      data: {
        totals: { sent: 1, delivered: 1, opened: 0, clicked: 0 },
        daily: [],
        range: '7d',
      },
    });

    const view = render(<AdminEmailAnalytics />);
    try {
      await act(async () => {
        await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      expect(axios.get).toHaveBeenLastCalledWith(
        expect.stringContaining('/admin/email/analytics?range=30d'),
        expect.objectContaining({ headers: expect.any(Object) })
      );
    } finally {
      view.unmount();
      jest.useRealTimers();
    }
  });

  it('shows a clear error when analytics loading fails', async () => {
    axios.get.mockRejectedValue(new Error('network down'));

    render(<AdminEmailAnalytics />);

    expect(await screen.findByText('Unable to load analytics data right now.')).toBeInTheDocument();
  });

  it('exports CSV for the current email analytics range', async () => {
    localStorage.setItem('token', 'test-token');
    axios.get.mockResolvedValue({
      data: {
        totals: { sent: 3, delivered: 2, opened: 1, clicked: 0, total: 3 },
        daily: [],
        range: '7d'
      }
    });

    render(<AdminEmailAnalytics />);

    expect(await screen.findByText('Email Analytics')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /export csv/i }));

    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining('/admin/email/analytics/export?range=7d'),
      expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
    );
  });
});
