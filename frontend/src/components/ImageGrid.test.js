import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ImageGrid from './ImageGrid';
import {
  useStartupReadiness,
  useUpcomingAssetStatus,
} from "../startup/StartupReadinessProvider";

jest.mock("../startup/StartupReadinessProvider", () => ({
  useStartupReadiness: jest.fn(),
  useUpcomingAssetStatus: jest.fn(),
}));

beforeEach(() => {
  useStartupReadiness.mockReturnValue({ getServerNow: () => Date.now() });
  useUpcomingAssetStatus.mockReturnValue({ statuses: {}, registerAsset: () => () => {} });
});

describe('ImageGrid dark mode', () => {
  it("uses the database clock supplied by the startup provider", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-20T06:00:00Z"));
    useStartupReadiness.mockReturnValue({
      getServerNow: () => Date.parse("2026-12-22T05:35:00Z"),
    });

    try {
      render(
        <ImageGrid
          filteredImages={[{
            id: 8,
            filename: "server-clock.jpg",
            title: "Server clock",
            is_upcoming: true,
            upcoming_starts_at: "2026-12-23T06:00:00Z",
          }]}
          darkMode={false}
        />
      );

      expect(screen.getByRole("status", { name: "1 day left remaining" }))
        .toHaveTextContent("1 day left");
      expect(screen.getByRole("status", { name: "Upcoming asset" }).firstChild)
        .toHaveClass("upcoming-text-animation-30");
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows an Upcoming badge with days remaining and hours for less than a day', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-20T06:00:00Z"));
    try {
      const upcomingDays = new Date("2026-12-23T06:00:00Z").toISOString();
      const { rerender } = render(
        <ImageGrid
          filteredImages={[{
            id: 1,
            filename: "sample.jpg",
            title: "Three days",
            is_upcoming: true,
            upcoming_starts_at: upcomingDays,
          }]}
          darkMode={false}
        />
      );

      expect(screen.getByRole("status", { name: "Upcoming asset" })).toHaveTextContent("UPCOMING");
      expect(screen.getByRole("status", { name: /3 days left remaining/i })).toHaveTextContent("3 days left");

      const topRibbon = screen.getByRole("status", { name: "Upcoming asset" });
      const bottomRibbon = screen.getByRole("status", { name: /3 days left remaining/i });
      const getAnimationIndex = (ribbon) => (
        Number(ribbon.className.match(/upcoming-animation-(\d+)/)[1])
      );
      const getTextAnimationIndex = (ribbon) => (
        Number(ribbon.querySelector("span").className.match(/upcoming-text-animation-(\d+)/)[1])
      );
      const initialTopAnimation = getAnimationIndex(topRibbon);
      const initialBottomAnimation = getAnimationIndex(bottomRibbon);
      const allowedTextAnimationIndices = [
        0, 2, 3, 4, 7, 10, 13, 15, 16, 18, 20, 21, 23, 24, 25, 26, 28,
      ];
      expect(initialTopAnimation).not.toBe(initialBottomAnimation);
      expect(allowedTextAnimationIndices).toContain(getTextAnimationIndex(topRibbon));
      expect(allowedTextAnimationIndices).toContain(getTextAnimationIndex(bottomRibbon));
      expect(getTextAnimationIndex(topRibbon)).not.toBe(getTextAnimationIndex(bottomRibbon));

      act(() => jest.advanceTimersByTime(9999));
      expect(getTextAnimationIndex(topRibbon)).not.toBe(30);
      expect(getTextAnimationIndex(bottomRibbon)).not.toBe(30);

      act(() => jest.advanceTimersByTime(1));
      expect(getTextAnimationIndex(topRibbon)).not.toBe(30);
      expect(getTextAnimationIndex(bottomRibbon)).not.toBe(30);

      act(() => jest.advanceTimersByTime(3589999));
      expect(getAnimationIndex(topRibbon)).toBe(initialTopAnimation);
      expect(getAnimationIndex(bottomRibbon)).toBe(initialBottomAnimation);

      act(() => jest.advanceTimersByTime(1));
      const nextTopAnimation = getAnimationIndex(topRibbon);
      const nextBottomAnimation = getAnimationIndex(bottomRibbon);
      expect(nextTopAnimation).not.toBe(initialTopAnimation);
      expect(nextBottomAnimation).not.toBe(initialBottomAnimation);
      expect(nextTopAnimation).not.toBe(nextBottomAnimation);
      expect(getTextAnimationIndex(topRibbon)).not.toBe(30);
      expect(getTextAnimationIndex(bottomRibbon)).not.toBe(30);

      rerender(
        <ImageGrid
          filteredImages={[{
            id: 1,
            filename: "sample.jpg",
            title: "Twelve hours",
            is_upcoming: true,
            upcoming_starts_at: "2026-12-20T18:00:00Z",
          }]}
          darkMode={false}
        />
      );

      expect(screen.getByRole("status", { name: "Upcoming asset" })).toHaveTextContent("UPCOMING");
      expect(screen.getByRole("status", { name: /11 hours left remaining/i })).toHaveTextContent("11 hours left");
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows typed text at the scheduled IST times and changes distinct base effects every four hours', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T07:29:45Z'));
    try {
      render(
        <ImageGrid
          filteredImages={[{
            id: 2,
            filename: 'scheduled.jpg',
            title: 'Scheduled asset',
            is_upcoming: true,
            upcoming_starts_at: '2026-12-23T06:00:00Z',
          }]}
          darkMode={false}
        />
      );

      const topRibbon = screen.getByRole('status', { name: 'Upcoming asset' });
      const bottomRibbon = screen.getByRole('status', { name: /2 days left remaining/i });
      const getTextAnimationIndex = (ribbon) => (
        Number(ribbon.querySelector('span').className.match(/upcoming-text-animation-(\d+)/)[1])
      );

      const initialTopAnimation = getTextAnimationIndex(topRibbon);
      const initialBottomAnimation = getTextAnimationIndex(bottomRibbon);
      expect(initialTopAnimation).not.toBe(30);
      expect(initialBottomAnimation).not.toBe(30);
      expect(initialTopAnimation).not.toBe(initialBottomAnimation);

      act(() => jest.advanceTimersByTime(15000));
      expect(getTextAnimationIndex(topRibbon)).toBe(30);
      expect(getTextAnimationIndex(bottomRibbon)).toBe(30);

      act(() => jest.advanceTimersByTime(15 * 60 * 1000));
      expect(getTextAnimationIndex(topRibbon)).toBe(initialTopAnimation);
      expect(getTextAnimationIndex(bottomRibbon)).toBe(initialBottomAnimation);

      act(() => jest.advanceTimersByTime(105 * 60 * 1000));
      expect(getTextAnimationIndex(topRibbon)).toBe(30);
      expect(getTextAnimationIndex(bottomRibbon)).toBe(30);

      act(() => jest.advanceTimersByTime(15 * 60 * 1000));
      const nextTopAnimation = getTextAnimationIndex(topRibbon);
      const nextBottomAnimation = getTextAnimationIndex(bottomRibbon);
      expect(nextTopAnimation).not.toBe(30);
      expect(nextBottomAnimation).not.toBe(30);
      expect(nextTopAnimation).not.toBe(initialTopAnimation);
      expect(nextBottomAnimation).not.toBe(initialBottomAnimation);
      expect(nextTopAnimation).not.toBe(nextBottomAnimation);
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows whole days until less than 24 hours remain, then shows whole hours', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T06:00:00Z'));
    try {
      render(
        <ImageGrid
          filteredImages={[
            {
              id: 3,
              filename: 'countdown.jpg',
              title: 'Ten days and sixteen hours',
              is_upcoming: true,
              upcoming_starts_at: '2026-12-30T22:00:00Z',
            },
            {
              id: 4,
              filename: 'countdown-under-day.jpg',
              title: 'Nine days and nearly twenty-four hours',
              is_upcoming: true,
              upcoming_starts_at: '2026-12-30T05:57:00Z',
            },
            {
              id: 5,
              filename: 'countdown-hours.jpg',
              title: 'Twenty-three hours and fifty-seven minutes',
              is_upcoming: true,
              upcoming_starts_at: '2026-12-21T05:57:00Z',
            },
            {
              id: 6,
              filename: 'countdown-minutes.jpg',
              title: 'Fifty-nine minutes',
              is_upcoming: true,
              upcoming_starts_at: '2026-12-20T06:59:30Z',
            },
            {
              id: 7,
              filename: 'countdown-seconds.jpg',
              title: 'Fifty-nine seconds',
              is_upcoming: true,
              upcoming_starts_at: '2026-12-20T06:00:59Z',
            },
          ]}
          darkMode={false}
        />
      );

      expect(screen.getByRole('status', { name: /10 days left remaining/i }))
        .toHaveTextContent('10 days left');
      expect(screen.getByRole('status', { name: /9 days left remaining/i }))
        .toHaveTextContent('9 days left');
      expect(screen.getByRole('status', { name: /23 hours 57 minutes left remaining/i }))
        .toHaveTextContent('23 hours 57 minutes left');
      expect(screen.getByRole('status', { name: /59 minutes left remaining/i }))
        .toHaveTextContent('59 minutes left');
      expect(screen.getByRole('status', { name: /59 seconds left remaining/i }))
        .toHaveTextContent('59 seconds left');

      act(() => jest.advanceTimersByTime(1000));
      expect(screen.getByRole('status', { name: /58 seconds left remaining/i }))
        .toHaveTextContent('58 seconds left');
    } finally {
      jest.useRealTimers();
    }
  });

  it("counts down every second as it crosses the one-minute boundary", () => {
    jest.useFakeTimers();
    const now = Date.parse("2026-12-20T06:00:00.000Z");
    jest.setSystemTime(now);
    useStartupReadiness.mockReturnValue({ getServerNow: () => Date.now() });

    try {
      render(
        <ImageGrid
          filteredImages={[{
            id: 9,
            filename: "one-minute-countdown.jpg",
            title: "One-minute countdown",
            is_upcoming: true,
            upcoming_starts_at: new Date(now + 61000).toISOString(),
          }]}
          darkMode={false}
        />
      );

      expect(screen.getByRole("status", { name: /1 minute left remaining/ }))
        .toHaveTextContent("1 minute left");

      act(() => jest.advanceTimersByTime(1000));
      expect(screen.getByRole("status", { name: "60 seconds left remaining" }))
        .toHaveTextContent("60 seconds left");

      act(() => jest.advanceTimersByTime(1000));
      expect(screen.getByRole("status", { name: "59 seconds left remaining" }))
        .toHaveTextContent("59 seconds left");

      act(() => jest.advanceTimersByTime(1000));
      expect(screen.getByRole("status", { name: "58 seconds left remaining" }))
        .toHaveTextContent("58 seconds left");
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps an upcoming badge until the server confirms the launch time", () => {
    jest.useFakeTimers();
    const startsAt = "2026-12-20T06:00:01.000Z";
    useStartupReadiness.mockReturnValue({
      getServerNow: () => Date.parse("2026-12-20T06:00:05.000Z"),
    });
    const statuses = {};
    useUpcomingAssetStatus.mockReturnValue({
      statuses,
      registerAsset: () => () => {},
    });

    try {
      const { rerender } = render(
        <ImageGrid
          filteredImages={[{
            id: 8,
            filename: "launching.jpg",
            title: "Launching asset",
            is_upcoming: true,
            upcoming_starts_at: startsAt,
          }]}
          darkMode={false}
        />
      );

      expect(screen.getByRole("status", { name: "Upcoming asset" })).toBeInTheDocument();
      expect(screen.getByRole("status", { name: "Checking asset availability" }))
        .toHaveTextContent("Checking");

      statuses["8"] = {
        is_upcoming: true,
        upcoming_starts_at: startsAt,
        server_now: "2026-12-20T06:00:00.000Z",
      };
      rerender(
        <ImageGrid
          filteredImages={[{
            id: 8,
            filename: "launching.jpg",
            title: "Launching asset",
            is_upcoming: true,
            upcoming_starts_at: startsAt,
          }]}
          darkMode={false}
        />
      );
      expect(screen.getByRole("status", { name: "Upcoming asset" })).toBeInTheDocument();

      statuses["8"] = {
        ...statuses["8"],
        server_now: startsAt,
      };
      rerender(
        <ImageGrid
          filteredImages={[{
            id: 8,
            filename: "launching.jpg",
            title: "Launching asset",
            is_upcoming: true,
            upcoming_starts_at: startsAt,
          }]}
          darkMode={false}
        />
      );
      expect(screen.queryByRole("status", { name: "Upcoming asset" })).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not render a title caption in the explore asset grid', () => {
    const props = {
      filteredImages: [
        {
          id: 1,
          filename: 'sample.jpg',
          title: 'Sample Title',
          category: 'Photos',
          collection: 'Summer',
          uploaded_by: 'Alice',
          keywords: 'sunset',
          likes: 5,
          views: 10,
          downloads: 2,
          created_at: '2024-01-01T00:00:00.000Z',
        },
      ],
      darkMode: false,
      fetchSingleImage: jest.fn(),
      likeImage: jest.fn(),
      addFavorite: jest.fn(),
      downloadImage: jest.fn(),
      shareImage: jest.fn(),
    };

    render(<ImageGrid {...props} />);

    expect(screen.queryByRole('heading', { name: /sample title/i })).not.toBeInTheDocument();
  });

  it('sizes thumbnails by their natural proportions without cropping', () => {
    const props = {
      filteredImages: [
        {
          id: 1,
          filename: 'sample.jpg',
          title: 'Sample Title',
          category: 'Photos',
          collection: 'Summer',
          uploaded_by: 'Alice',
          keywords: 'sunset',
          likes: 5,
          views: 10,
          downloads: 2,
          created_at: '2024-01-01T00:00:00.000Z',
        },
      ],
      darkMode: false,
      fetchSingleImage: jest.fn(),
      likeImage: jest.fn(),
      addFavorite: jest.fn(),
      downloadImage: jest.fn(),
      shareImage: jest.fn(),
    };

    render(<ImageGrid {...props} />);

    const image = screen.getByRole('img', { name: /sample title/i });
    expect(image.style.height).toBe('auto');
    expect(image.style.aspectRatio).toBe('16 / 9');
    expect(image.style.objectFit).toBe('contain');
    expect(image.getAttribute('src')).toContain('/api/catalog-preview/1?quality=63');

    const grid = image.parentElement.parentElement;
    expect(grid).toHaveClass('explore-asset-grid');
    expect(image.parentElement.style.minWidth).toBe('0');

    image.parentElement.getBoundingClientRect = () => ({ width: 220 });
    Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 300 });
    Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 600 });
    fireEvent.load(image);

    expect(image.style.aspectRatio).toBe('300 / 600');
    expect(image.parentElement.style.gridRowEnd).toBe('span 19');
  });

  it('recalculates masonry row spans when the grid becomes measurable', () => {
    const originalResizeObserver = global.ResizeObserver;
    let resize;
    global.ResizeObserver = class MockResizeObserver {
      constructor(callback) {
        resize = callback;
      }

      observe() {}
      disconnect() {}
    };

    try {
      render(
        <ImageGrid
          filteredImages={[{ id: 1, filename: 'sample.jpg', title: 'Sample' }]}
          darkMode={false}
        />
      );

      const image = screen.getByRole('img', { name: 'Sample' });
      const card = image.parentElement;
      let cardWidth = 0;
      card.getBoundingClientRect = () => ({ width: cardWidth });
      Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 300 });
      Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 600 });
      fireEvent.load(image);
      expect(card.style.gridRowEnd).toBe('span 1');

      cardWidth = 220;
      act(() => resize([{ target: card.parentElement }]));

      expect(card.style.gridRowEnd).toBe('span 19');
    } finally {
      global.ResizeObserver = originalResizeObserver;
    }
  });

  it('uses the generated thumbnail for vector and layered assets in Explore', () => {
    render(
      <ImageGrid
        filteredImages={[
          { id: 218, filename: 'new-year.eps', title: 'New Year', thumbnail_url: '/api/thumbnail?file=eps.webp', thumbnail_status: 'READY' },
          { id: 197, filename: 'layered.psd', title: 'Layered asset', thumbnail_url: '/api/thumbnail?file=psd.webp', thumbnail_status: 'READY' },
        ]}
        darkMode={false}
      />
    );

    const vectorImage = screen.getByRole('img', { name: 'New Year' });
    expect(vectorImage.getAttribute('src')).toContain('/api/assets/218/thumbnail');
    expect(screen.getByRole('img', { name: 'Layered asset' }).getAttribute('src'))
      .toContain('/api/assets/197/thumbnail');
    expect(vectorImage.getAttribute('src')).not.toContain('watermark=true');
    expect(screen.queryByTestId('asset-watermark')).not.toBeInTheDocument();

    Object.defineProperty(vectorImage, 'naturalWidth', { configurable: true, value: 144 });
    Object.defineProperty(vectorImage, 'naturalHeight', { configurable: true, value: 360 });
    fireEvent.load(vectorImage);

    expect(vectorImage.style.aspectRatio).toBe('144 / 360');
  });

  it.each(['jpg', 'jpeg', 'eps', 'ai', 'psd', 'psb'])(
    'uses the central generated thumbnail for READY %s assets',
    (extension) => {
      render(
        <ImageGrid
          filteredImages={[
            {
              id: 21,
              filename: `asset.${extension}`,
              title: `Ready ${extension}`,
              thumbnail_url: '/api/thumbnail?file=asset.webp',
              thumbnail_status: 'READY',
            },
          ]}
          darkMode={false}
        />
      );

      const image = screen.getByRole('img', { name: `Ready ${extension}` });
      expect(image.getAttribute('src')).toContain('/api/assets/21/thumbnail');
      expect(image.getAttribute('src')).not.toContain('/api/catalog-preview/21');
      expect(image.getAttribute('src')).not.toContain('watermark=true');
    }
  );

  it.each([
    [1000, 2000, '1000 / 2000'],
    [2000, 1000, '2000 / 1000'],
    [1000, 1000, '1000 / 1000'],
    [3000, 3000, '3000 / 3000'],
  ])('uses original %s×%s dimensions for Masonry aspect ratio', (width, height, expected) => {
    render(
      <ImageGrid
        filteredImages={[
          {
            id: 500,
            filename: 'proportional.jpg',
            title: 'Proportional source',
            original_width: width,
            original_height: height,
          },
        ]}
        darkMode={false}
      />
    );

    const aspectRatio = screen.getByRole('img', { name: 'Proportional source' }).style.aspectRatio;
    const [renderedWidth, renderedHeight] = aspectRatio.split('/').map(Number);
    expect(aspectRatio).toBe(expected);
    expect(renderedWidth / renderedHeight).toBe(width / height);
  });

  it('falls back to the preview processor if a READY central thumbnail is missing', () => {
    render(
      <ImageGrid
        filteredImages={[
          {
            id: 501,
            filename: 'missing.jpg',
            title: 'Missing central thumbnail',
            thumbnail_status: 'READY',
          },
        ]}
        darkMode={false}
      />
    );

    const image = screen.getByRole('img', { name: 'Missing central thumbnail' });
    expect(image.getAttribute('src')).toContain('/api/assets/501/thumbnail');
    fireEvent.error(image);
    expect(image.getAttribute('src')).toContain('/api/catalog-preview/501?quality=63');
    expect(image.getAttribute('src')).not.toContain('watermark=true');
  });

  it('uses the central thumbnail for READY metadata without a legacy thumbnail URL', () => {
    render(
      <ImageGrid
        filteredImages={[
          {
            id: 218,
            filename: 'asset.jpg',
            title: 'Central thumbnail',
            thumbnail_url: null,
            generated_thumbnail_status: 'READY',
            thumbnail_path: '2026/10/04/asset-218.webp',
            format: 'webp',
          },
        ]}
        darkMode={false}
      />
    );

    const image = screen.getByRole('img', { name: 'Central thumbnail' });
    expect(image.getAttribute('src')).toContain('/api/assets/218/thumbnail');
    expect(image.getAttribute('src')).not.toContain('/api/catalog-preview/218');
  });

  it('uses the API COMPLETED status when a central thumbnail has no legacy URL', () => {
    render(
      <ImageGrid
        filteredImages={[
          {
            id: 219,
            filename: 'asset.png',
            title: 'Completed thumbnail',
            thumbnail_url: null,
            thumbnail_status: 'COMPLETED',
          },
        ]}
        darkMode={false}
      />
    );

    expect(screen.getByRole('img', { name: 'Completed thumbnail' }).getAttribute('src'))
      .toContain('/api/assets/219/thumbnail');
  });

  it.each(['pending', 'processing', 'retrying', 'failed'])(
    'uses preview fallback instead of a generated-thumbnail request for %s assets',
    (thumbnailStatus) => {
      render(
        <ImageGrid
          filteredImages={[
            {
              id: 21,
              filename: 'asset.jpg',
              title: `Asset ${thumbnailStatus}`,
              thumbnail_url: '/api/thumbnail?file=asset.webp',
              thumbnail_status: thumbnailStatus,
            },
            {
              id: 22,
              filename: 'asset.eps',
              title: `Vector ${thumbnailStatus}`,
              thumbnail_url: '/api/thumbnail?file=vector.webp',
              thumbnail_status: thumbnailStatus,
            },
          ]}
          darkMode={false}
        />
      );

      const rasterPreview = screen.getByRole('img', { name: `Asset ${thumbnailStatus}` });
      const vectorPreview = screen.getByRole('img', { name: `Vector ${thumbnailStatus}` });
      expect(rasterPreview.getAttribute('src')).toContain('/api/catalog-preview/21?quality=63');
      expect(vectorPreview.getAttribute('src')).toContain('/api/catalog-preview/22?quality=63');
      expect(rasterPreview.getAttribute('src')).not.toContain('/api/assets/21/thumbnail');
      expect(vectorPreview.getAttribute('src')).not.toContain('/api/assets/22/thumbnail');
    }
  );

  it('uses the EPS source bounding box when cached thumbnails still have a 16:9 canvas', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 206,
      arrayBuffer: jest.fn().mockResolvedValue(
        Uint8Array.from(
          [...'%!PS-Adobe-3.0 EPSF-3.0\n%%HiResBoundingBox: 0 0 595.2756 841.8898\n']
            .map((character) => character.charCodeAt(0))
        ).buffer
      ),
    });

    try {
      render(
        <ImageGrid
          filteredImages={[{ id: 218, filename: 'new-year.eps', title: 'New Year' }]}
          darkMode={false}
        />
      );

      const image = screen.getByRole('img', { name: 'New Year' });
      image.parentElement.getBoundingClientRect = () => ({ width: 220 });
      Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 640 });
      Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 360 });
      fireEvent.load(image);

      await waitFor(() => {
        expect(image.style.aspectRatio).toBe('595.2756 / 841.8898');
      });
      expect(image.style.objectFit).toBe('contain');
      expect(image.parentElement.style.gridRowEnd).toBe('span 14');
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:5000/api/images/218',
        expect.objectContaining({
          credentials: 'include',
          headers: { Range: 'bytes=0-65535' },
        })
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  it.each([
    ['psd', 1],
    ['psb', 2],
  ])('uses the %s source dimensions instead of a stale 16:9 thumbnail', async (extension, version) => {
    const originalFetch = global.fetch;
    const header = new ArrayBuffer(26);
    const view = new DataView(header);
    new Uint8Array(header, 0, 4).set([0x38, 0x42, 0x50, 0x53]);
    view.setUint16(4, version, false);
    view.setUint16(12, 3, false);
    view.setUint32(14, 2400, false);
    view.setUint32(18, 1600, false);
    view.setUint16(22, 8, false);
    view.setUint16(24, 3, false);

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 206,
      arrayBuffer: jest.fn().mockResolvedValue(header),
    });

    try {
      render(
        <ImageGrid
          filteredImages={[{ id: 197, filename: `layered.${extension}`, title: 'Layered asset' }]}
          darkMode={false}
        />
      );

      const image = screen.getByRole('img', { name: 'Layered asset' });
      image.parentElement.getBoundingClientRect = () => ({ width: 220 });
      Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 640 });
      Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 360 });
      fireEvent.load(image);

      await waitFor(() => {
        expect(image.style.aspectRatio).toBe('1600 / 2400');
      });
      expect(image.style.objectFit).toBe('contain');
      expect(image.parentElement.style.gridRowEnd).toBe('span 15');
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost:5000/api/images/197',
        expect.objectContaining({
          credentials: 'include',
          headers: { Range: 'bytes=0-65535' },
        })
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('renders assets in the provided newest-first order across the grid', () => {
    const firstAsset = { id: 1, filename: 'first.jpg', title: 'First image' };
    const secondAsset = { id: 2, filename: 'second.jpg', title: 'Second image' };
    render(
      <ImageGrid filteredImages={[firstAsset, secondAsset]} darkMode={false} />
    );
    const firstCard = screen.getByRole('img', { name: 'First image' }).parentElement;
    expect(screen.getByRole('img', { name: 'First image' }).parentElement).toBe(firstCard);
    expect([...document.querySelectorAll('.explore-asset-grid img')].map((image) => image.alt))
      .toEqual(['First image', 'Second image']);
    expect(screen.getByRole('img', { name: 'Second image' })).toBeInTheDocument();
  });

  it('requests each thumbnail only when it approaches the viewport', () => {
    const observers = [];
    const observerOptions = [];
    const OriginalIntersectionObserver = global.IntersectionObserver;
    global.IntersectionObserver = class MockIntersectionObserver {
      constructor(callback, options) {
        this.callback = callback;
        observerOptions.push(options);
        observers.push(this);
      }

      observe() {}
      unobserve() {}
      disconnect() {}
    };

    try {
      render(
        <ImageGrid
          filteredImages={[
            { id: 1, filename: 'one.jpg', title: 'First image' },
            { id: 2, filename: 'two.jpg', title: 'Second image' },
          ]}
          darkMode={false}
        />
      );

      const firstImage = screen.getByRole('img', { name: 'First image' });
      const secondImage = screen.getByRole('img', { name: 'Second image' });
      expect(firstImage).not.toHaveAttribute('src');
      expect(secondImage).not.toHaveAttribute('src');
      expect(observers).toHaveLength(1);
      expect(observerOptions[0]).toEqual({ rootMargin: '200px 0px' });

      firstImage.getBoundingClientRect = () => ({
        top: window.innerHeight + 20,
        bottom: window.innerHeight + 220,
      });
      act(() => {
        observers[0].callback([{ target: firstImage, isIntersecting: true }]);
      });

      expect(firstImage.getAttribute('src')).toContain('/api/catalog-preview/1?quality=63');
      expect(secondImage).not.toHaveAttribute('src');
    } finally {
      global.IntersectionObserver = OriginalIntersectionObserver;
    }
  });

  it('applies dark styling to cards and text when dark mode is enabled', () => {
    const props = {
      filteredImages: [
        {
          id: 1,
          filename: 'sample.jpg',
          title: 'Sample Title',
          category: 'Photos',
          collection: 'Summer',
          uploaded_by: 'Alice',
          keywords: 'sunset',
          likes: 5,
          views: 10,
          downloads: 2,
          created_at: '2024-01-01T00:00:00.000Z',
        },
      ],
      darkMode: true,
      fetchSingleImage: jest.fn(),
      likeImage: jest.fn(),
      addFavorite: jest.fn(),
      downloadImage: jest.fn(),
      shareImage: jest.fn(),
    };

    const { container } = render(<ImageGrid {...props} />);

    const card = screen.getByRole('img', { name: /sample title/i }).parentElement;
    expect(card.style.background).toBe('rgb(30, 30, 30)');
  });
});
