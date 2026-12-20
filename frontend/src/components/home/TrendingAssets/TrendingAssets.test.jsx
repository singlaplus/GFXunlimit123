import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import TrendingImages from "./TrendingAssets";

jest.mock("axios");
jest.mock("react-router-dom", () => ({
  useNavigate: () => jest.fn()
}));
jest.mock("../../../startup/StartupReadinessProvider", () => ({
  useStartupReadiness: () => ({ getServerNow: () => Date.now() }),
  useUpcomingAssetStatus: () => ({ statuses: {}, registerAsset: () => () => {} }),
}));

describe("TrendingImages", () => {
  it("shows a live flame beside Trending Assets", () => {
    axios.get.mockResolvedValue({ data: [] });

    render(<TrendingImages trendingImages={[]} darkMode={false} />);

    const heading = screen.getByRole("heading", { name: "Trending Assets" });
    expect(heading.querySelector(".trending-flame")).toBeInTheDocument();
    expect(heading.querySelector(".trending-flame__video")).not.toBeInTheDocument();
    expect(heading.querySelector(".trending-flame__outer")).toBeInTheDocument();
    expect(heading.querySelector(".trending-flame__lick")).toBeInTheDocument();
    expect(heading.querySelector(".trending-flame__highlight")).toBeInTheDocument();
    expect(heading.querySelector(".trending-flame__inner")).toBeInTheDocument();
  });

  it("ranks automatically selected assets by their configured-window downloads", async () => {
    const intervalSpy = jest.spyOn(window, "setInterval");
    axios.get.mockResolvedValue({
      data: [
        { id: 1, title: "Trending 1", downloads: 2, isAutoTrending: true, autoTrendingDownloads: 90 },
        { id: 2, title: "Trending 2", downloads: 7 },
        { id: 3, title: "Trending 3", downloads: 1 },
        { id: 4, title: "Trending 4", downloads: 9 },
        { id: 5, title: "Trending 5", downloads: 3 },
        { id: 6, title: "Trending 6", downloads: 5 },
        { id: 7, title: "Trending 7", downloads: 4 }
      ]
    });

    render(<TrendingImages trendingImages={[]} darkMode={false} />);

    const viewport = await screen.findByRole("region", { name: "Trending assets" });
    await waitFor(() => {
      expect(viewport.querySelectorAll(".trending-carousel-card")).toHaveLength(12);
    });
    expect(intervalSpy.mock.calls.some(([, delay]) => delay === 15000)).toBe(true);

    const cardAltTexts = Array.from(viewport.querySelectorAll(".trending-carousel-card img"))
      .slice(0, 7)
      .map((image) => image.alt);
    expect(cardAltTexts).toEqual([
      "Trending 1",
      "Trending 4",
      "Trending 2",
      "Trending 6",
      "Trending 7",
      "Trending 5",
      "Trending 3"
    ]);
    expect(
      Array.from(viewport.querySelectorAll(".trending-carousel-card"))
        .every((card) => !card.querySelector(".trending-carousel-card-details"))
    ).toBe(true);
    expect(axios.get).toHaveBeenCalledWith(
      expect.stringMatching(/\/images\/trending$/)
    );

    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 500 });
    Object.defineProperty(viewport, "scrollWidth", { configurable: true, value: 1400 });
    fireEvent.scroll(viewport);
    expect(screen.getByRole("button", { name: "Scroll trending assets right" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Scroll trending assets left" })).toBeDisabled();
    intervalSpy.mockRestore();
  });

  it("does not fall back to stale assets when no assets are manually selected", async () => {
    axios.get.mockResolvedValue({ data: [] });

    render(
      <TrendingImages
        trendingImages={[{ id: 1, title: "Previously Trending", downloads: 10 }]}
        darkMode={false}
      />
    );

    expect(await screen.findByText("No trending assets yet.")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Previously Trending" })).not.toBeInTheDocument();
  });

  it("shows both distinct scheduled Upcoming ribbons on trending upcoming assets", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-20T01:45:00Z"));
    axios.get.mockReturnValue(new Promise(() => {}));

    try {
      const { unmount } = render(
        <TrendingImages
          trendingImages={[{
            id: 22,
            title: "Trending upcoming",
            downloads: 10,
            is_upcoming: true,
            upcoming_starts_at: "2026-12-23T01:45:00Z",
          }]}
          darkMode={false}
        />
      );

      expect(screen.getByRole("status", { name: "Upcoming asset" })).toBeInTheDocument();
      expect(screen.getByRole("status", { name: /3 days left remaining/i })).toBeInTheDocument();
      const animationIndices = Array.from(
        document.querySelectorAll(
          ".trending-carousel-card .explore-upcoming-badge span, .trending-carousel-card .explore-upcoming-time span"
        )
      ).map((element) => Number(element.className.match(/upcoming-text-animation-(\d+)/)[1]));
      expect(animationIndices).toHaveLength(2);
      expect(animationIndices).not.toContain(30);
      expect(animationIndices[0]).not.toBe(animationIndices[1]);
      unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});
