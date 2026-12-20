import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import FeaturedImages from "./FeaturedAssets";

jest.mock("axios");
jest.mock("react-router-dom", () => ({
  useNavigate: () => jest.fn()
}));
jest.mock("../../../startup/StartupReadinessProvider", () => ({
  useStartupReadiness: () => ({ getServerNow: () => Date.now() }),
  useUpcomingAssetStatus: () => ({ statuses: {}, registerAsset: () => () => {} }),
}));

describe("FeaturedImages", () => {
  beforeEach(() => {
    axios.get.mockResolvedValue({
      data: {
        images: [
          { id: 1, title: "Featured 1", created_at: "2026-01-01T00:00:00.000Z" },
          { id: 2, title: "Featured 2", created_at: "2026-02-01T00:00:00.000Z" },
          { id: 3, title: "Featured 3", created_at: "2026-03-01T00:00:00.000Z" },
          { id: 4, title: "Featured 4", created_at: "2026-04-01T00:00:00.000Z" },
          { id: 5, title: "Featured 5", created_at: "2026-05-01T00:00:00.000Z" },
          { id: 6, title: "Featured 6", created_at: "2026-06-01T00:00:00.000Z" },
          { id: 7, title: "Featured 7", created_at: "2026-07-01T00:00:00.000Z" }
        ]
      }
    });
  });

  it("shows newest featured assets first and scrolls one card per arrow click", async () => {
    const intervalSpy = jest.spyOn(window, "setInterval");
    render(<FeaturedImages featuredImages={[]} darkMode={false} />);

    expect(screen.getByRole("heading", { name: "Featured Assets" })).toBeInTheDocument();
    const viewport = await screen.findByRole("region", { name: "Featured assets" });
    await waitFor(() => {
      expect(viewport.querySelectorAll(".featured-carousel-card")).toHaveLength(12);
    });
    const cards = Array.from(viewport.querySelectorAll(".featured-carousel-card"));
    const cardTitles = cards
      .slice(0, 7)
      .map((card) => card.querySelector("img").alt);
    expect(cards).toHaveLength(12);
    expect(cards.every((card) => !card.querySelector(".featured-carousel-card-details"))).toBe(true);
    expect(cardTitles).toEqual([
      "Featured 7",
      "Featured 6",
      "Featured 5",
      "Featured 4",
      "Featured 3",
      "Featured 2",
      "Featured 1"
    ]);

    const track = viewport.querySelector(".featured-carousel-track");
    const firstCard = track.firstElementChild;
    const firstLoopClone = track.children[7];
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 500 });
    Object.defineProperty(viewport, "scrollWidth", { configurable: true, value: 1400 });
    Object.defineProperty(firstCard, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 0, width: 100 })
    });
    Object.defineProperty(firstLoopClone, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 700, width: 100 })
    });
    viewport.scrollBy = jest.fn(({ left }) => {
      viewport.scrollLeft += left;
      fireEvent.scroll(viewport);
    });
    fireEvent.scroll(viewport);

    const rightArrow = screen.getByRole("button", { name: "Scroll featured assets right" });
    const leftArrow = screen.getByRole("button", { name: "Scroll featured assets left" });
    await waitFor(() => expect(rightArrow).toBeEnabled());
    expect(leftArrow).toBeDisabled();
    fireEvent.click(rightArrow);
    expect(viewport.scrollBy).toHaveBeenCalledWith({
      left: 100 + (Number.parseFloat(window.getComputedStyle(track).columnGap) || 0),
      behavior: "smooth"
    });
    await waitFor(() => expect(leftArrow).toBeEnabled());

    const autoScroll = intervalSpy.mock.calls.find(([, delay]) => delay === 9000)?.[0];
    expect(autoScroll).toEqual(expect.any(Function));
    viewport.scrollLeft = 600;
    fireEvent.scroll(viewport);
    autoScroll();
    expect(viewport.scrollLeft).toBe(700);
    fireEvent(viewport, new Event("scrollend"));
    expect(viewport.scrollLeft).toBe(0);
    intervalSpy.mockRestore();
  });

  it("does not autoplay when there are five or fewer featured images", async () => {
    const intervalSpy = jest.spyOn(window, "setInterval");
    axios.get.mockResolvedValue({
      data: {
        images: [
          { id: 1, title: "Featured 1", created_at: "2026-01-01T00:00:00.000Z" },
          { id: 2, title: "Featured 2", created_at: "2026-02-01T00:00:00.000Z" },
          { id: 3, title: "Featured 3", created_at: "2026-03-01T00:00:00.000Z" },
          { id: 4, title: "Featured 4", created_at: "2026-04-01T00:00:00.000Z" },
          { id: 5, title: "Featured 5", created_at: "2026-05-01T00:00:00.000Z" }
        ]
      }
    });

    render(<FeaturedImages featuredImages={[]} darkMode={false} />);
    const viewport = await screen.findByRole("region", { name: "Featured assets" });
    await waitFor(() => {
      expect(viewport.querySelectorAll(".featured-carousel-card")).toHaveLength(5);
    });

    expect(intervalSpy.mock.calls.some(([, delay]) => delay === 9000)).toBe(false);
    expect(screen.getByRole("button", { name: "Scroll featured assets right" })).toBeDisabled();
    intervalSpy.mockRestore();
  });

  it("shows a single gold starburst before Featured Assets", () => {
    render(<FeaturedImages featuredImages={[]} darkMode={false} />);
    const heading = screen.getByRole("heading", { name: "Featured Assets" });

    expect(heading.querySelectorAll("svg")).toHaveLength(1);
    expect(heading.querySelector(".featured-starburst__core")).toBeInTheDocument();
    expect(heading.querySelector(".featured-starburst__burst")).toBeInTheDocument();
    expect(heading.querySelector(".featured-starburst__burst--secondary")).toBeInTheDocument();
    expect(heading.querySelector(".featured-live-icon")).not.toBeInTheDocument();
  });

  it("shows both scheduled Upcoming ribbons on featured upcoming assets", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-20T01:30:00Z"));
    axios.get.mockReturnValue(new Promise(() => {}));

    try {
      const { unmount } = render(
        <FeaturedImages
          featuredImages={[{
            id: 21,
            title: "Featured upcoming",
            created_at: "2026-12-20T00:00:00Z",
            is_upcoming: true,
            upcoming_starts_at: "2026-12-23T01:30:00Z",
          }]}
          darkMode={false}
        />
      );

      expect(screen.getByRole("status", { name: "Upcoming asset" })).toBeInTheDocument();
      expect(screen.getByRole("status", { name: /3 days left remaining/i })).toBeInTheDocument();
      expect(document.querySelectorAll(".featured-carousel-card .upcoming-text-animation-30"))
        .toHaveLength(2);
      unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});
