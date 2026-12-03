import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import CompanyPage from "./CompanyPage";

jest.mock("axios");
jest.mock("../startup/StartupReadinessProvider", () => ({
  useStartupReadiness: () => ({
    reportResource: jest.fn(),
    retryKey: 0,
    routeId: ""
  })
}));

const HERO_URL = "/api/files/branding/aboutHero-test.png";
const PRICING_HERO_URL = "/api/files/branding/pricingHero-test.png";

beforeEach(() => {
  axios.get.mockReset();
  axios.post.mockReset();
  axios.put.mockReset();
  axios.delete.mockReset();
  localStorage.clear();
  document.cookie = "authToken=; Max-Age=0; path=/";
  document.cookie = "session_id=; Max-Age=0; path=/";
});

afterEach(() => {
  jest.restoreAllMocks();
});

test("renders the saved company-page hero image from the branding config", async () => {
  axios.get.mockResolvedValue({ data: { aboutHero: HERO_URL } });

  render(<CompanyPage slug="about" />);

  expect(await screen.findByRole("img", { name: "About page hero" })).toHaveAttribute("src", HERO_URL);
  expect(screen.queryByRole("button", { name: "Delete uploaded image" })).not.toBeInTheDocument();
});

test.each([
  ["careers", "careersHero", "Careers"],
  ["contact", "contactHero", "Contact"]
])("renders the uploaded %s hero image on the page", async (slug, heroField, pageLabel) => {
  const heroUrl = `/api/files/branding/${heroField}-test.png`;
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/branding")) return Promise.resolve({ data: { [heroField]: heroUrl } });
    return Promise.resolve({ data: { content: null } });
  });

  render(<CompanyPage slug={slug} />);

  expect(await screen.findByRole("img", { name: `${pageLabel} page hero` })).toHaveAttribute(
    "src",
    heroUrl
  );
});

test("loads shared pricing content instead of a browser's stale cache", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  localStorage.setItem("company-page-content", JSON.stringify({
    pricing: { title: "Browser-only title" }
  }));
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/company-pages/pricing/content")) {
      return Promise.resolve({ data: { content: { title: "Shared pricing title" } } });
    }
    if (url.endsWith("/branding")) return Promise.resolve({ data: {} });
    if (url.endsWith("/subscription-plans")) return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });

  render(<CompanyPage slug="pricing" />);

  await waitFor(() => {
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Shared pricing title");
  });
  expect(axios.post).not.toHaveBeenCalled();
});

test("reset restores default pricing content and Save persists the reset", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  localStorage.setItem("company-page-content", JSON.stringify({
    pricing: { title: "Custom saved title", eyebrow: "Custom saved eyebrow" }
  }));
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/branding")) return Promise.resolve({ data: {} });
    if (url.endsWith("/subscription-plans")) return Promise.resolve({ data: [] });
    if (url.endsWith("/company-pages/pricing/content")) return Promise.resolve({ data: { content: null } });
    return Promise.resolve({ data: [] });
  });
  axios.post.mockImplementation((_url, content) => Promise.resolve({ data: { content, migrated: true } }));
  axios.put.mockImplementation((_url, content) => Promise.resolve({ data: { content } }));

  render(<CompanyPage slug="pricing" />);

  const titleInput = screen.getByRole("textbox", { name: "Title" });
  expect(titleInput).toHaveValue("Custom saved title");
  await waitFor(() => {
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining("/admin/company-pages/pricing/content/migrate"),
      expect.objectContaining({ title: "Custom saved title" }),
      expect.objectContaining({
        headers: { Authorization: "Bearer admin-session-token" },
        withCredentials: true
      })
    );
  });
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));

  expect(titleInput).toHaveValue("Simple pricing for every team");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Simple pricing for every team");
  expect(JSON.parse(localStorage.getItem("company-page-content")).pricing.title).toBe("Custom saved title");
  expect(screen.getByText("Default content restored. Save to apply it.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => {
    expect(JSON.parse(localStorage.getItem("company-page-content")).pricing.title).toBe("Simple pricing for every team");
  });
});

test("reset confirms and deletes the uploaded pricing hero image", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/branding")) return Promise.resolve({ data: { pricingHero: PRICING_HERO_URL } });
    if (url.endsWith("/company-pages/pricing/content")) {
      return Promise.resolve({ data: { content: { title: "Custom pricing" } } });
    }
    if (url.endsWith("/subscription-plans")) return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  axios.delete.mockResolvedValue({ data: {} });
  jest.spyOn(window, "confirm").mockReturnValue(true);

  render(<CompanyPage slug="pricing" />);
  await screen.findByRole("img", { name: "Pricing page hero" });
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));

  await waitFor(() => {
    expect(axios.delete).toHaveBeenCalledWith(
      expect.stringContaining("/admin/branding/company-page-hero/pricing"),
      expect.objectContaining({
        headers: { Authorization: "Bearer admin-session-token" },
        withCredentials: true
      })
    );
    expect(screen.queryByRole("img", { name: "Pricing page hero" })).not.toBeInTheDocument();
  });
  expect(window.confirm).toHaveBeenCalledWith(
    "Reset this page and permanently delete its uploaded hero image?"
  );
  expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Simple pricing for every team");
  expect(screen.getByText("Default content restored and hero image deleted. Save to apply the content.")).toBeInTheDocument();
});

test.each([
  ["careers", "careersHero", "Join the team at GFXunlimit"],
  ["contact", "contactHero", "Contact GFXunlimit"]
])("reset confirms and deletes the uploaded %s hero image", async (slug, heroField, defaultTitle) => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/branding")) return Promise.resolve({ data: { [heroField]: HERO_URL } });
    if (url.endsWith(`/company-pages/${slug}/content`)) {
      return Promise.resolve({ data: { content: { title: `Custom ${slug}` } } });
    }
    return Promise.resolve({ data: [] });
  });
  axios.delete.mockResolvedValue({ data: {} });
  jest.spyOn(window, "confirm").mockReturnValue(true);

  render(<CompanyPage slug={slug} />);
  await screen.findByRole("img", { name: "Hero preview" });
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));

  await waitFor(() => {
    expect(axios.delete).toHaveBeenCalledWith(
      expect.stringContaining(`/admin/branding/company-page-hero/${slug}`),
      expect.objectContaining({
        headers: { Authorization: "Bearer admin-session-token" },
        withCredentials: true
      })
    );
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue(defaultTitle);
  });
});

test("uploads the company-page hero with admin auth and saves its server URL", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  axios.get.mockResolvedValue({ data: {} });
  axios.post.mockResolvedValue({ data: { aboutHero: HERO_URL } });
  axios.put.mockImplementation((_url, content) => Promise.resolve({ data: { content } }));

  const { container } = render(<CompanyPage slug="about" />);
  const fileInput = container.querySelector('input[type="file"]');
  const imageFile = new File(["hero image"], "about-hero.png", { type: "image/png" });

  fireEvent.change(fileInput, { target: { files: [imageFile] } });

  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  expect(axios.post).toHaveBeenCalledWith(
    expect.stringContaining("/admin/branding"),
    expect.any(FormData),
    expect.objectContaining({
      headers: { Authorization: "Bearer admin-session-token" },
      withCredentials: true
    })
  );
  expect(axios.post.mock.calls[0][1].get("aboutHero").name).toBe("about-hero.png");
  expect(await screen.findByRole("img", { name: "About page hero" })).toHaveAttribute("src", HERO_URL);
  expect(screen.getByRole("button", { name: "Delete uploaded image" })).toBeEnabled();

  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => {
    const saved = JSON.parse(localStorage.getItem("company-page-content"));
    expect(saved.about.heroImage).toBe(HERO_URL);
  });
  expect(axios.put).toHaveBeenCalledWith(
    expect.stringContaining("/admin/company-pages/about/content"),
    expect.objectContaining({ title: "About GFXunlimit" }),
    expect.objectContaining({
      headers: { Authorization: "Bearer admin-session-token" },
      withCredentials: true
    })
  );
});

test("uploads and deletes the pricing hero image in the live preview", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/branding")) return Promise.resolve({ data: {} });
    if (url.endsWith("/subscription-plans")) return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  axios.post.mockResolvedValue({ data: { pricingHero: PRICING_HERO_URL } });
  axios.delete.mockResolvedValue({ data: {} });
  jest.spyOn(window, "confirm").mockReturnValue(true);

  const { container } = render(<CompanyPage slug="pricing" />);
  const fileInput = container.querySelector('input[type="file"]');
  const imageFile = new File(["pricing hero"], "pricing-hero.png", { type: "image/png" });

  fireEvent.change(fileInput, { target: { files: [imageFile] } });

  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  expect(axios.post.mock.calls[0][1].get("pricingHero").name).toBe("pricing-hero.png");
  expect(await screen.findByRole("img", { name: "Pricing page hero" })).toHaveAttribute("src", PRICING_HERO_URL);

  fireEvent.click(screen.getByRole("button", { name: "Delete uploaded image" }));

  await waitFor(() => {
    expect(axios.delete).toHaveBeenCalledWith(
      expect.stringContaining("/admin/branding/company-page-hero/pricing"),
      expect.objectContaining({
        headers: { Authorization: "Bearer admin-session-token" },
        withCredentials: true
      })
    );
    expect(screen.queryByRole("img", { name: "Pricing page hero" })).not.toBeInTheDocument();
  });
  expect(JSON.parse(localStorage.getItem("company-page-content")).pricing.heroImage).toBeNull();
});

test("stops showing a cached pricing hero when the server has no active hero", async () => {
  localStorage.setItem("company-page-content", JSON.stringify({
    pricing: { heroImage: PRICING_HERO_URL }
  }));
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/branding")) return Promise.resolve({ data: {} });
    if (url.endsWith("/subscription-plans")) return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });

  render(<CompanyPage slug="pricing" />);
  expect(screen.getByRole("img", { name: "Pricing page hero" })).toHaveAttribute("src", PRICING_HERO_URL);

  await waitFor(() => {
    expect(screen.queryByRole("img", { name: "Pricing page hero" })).not.toBeInTheDocument();
  });
  expect(document.querySelector(".company-page-pricing-hero-image")).not.toBeInTheDocument();
});

test("restores the pricing hero fallback when its image URL no longer loads", async () => {
  axios.get.mockImplementation((url) => {
    if (url.endsWith("/branding")) return Promise.resolve({ data: { pricingHero: PRICING_HERO_URL } });
    if (url.endsWith("/subscription-plans")) return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });

  render(<CompanyPage slug="pricing" />);
  const heroImage = await screen.findByRole("img", { name: "Pricing page hero" });

  jest.spyOn(console, "error").mockImplementation(() => {});
  fireEvent.error(heroImage);

  await waitFor(() => {
    expect(screen.queryByRole("img", { name: "Pricing page hero" })).not.toBeInTheDocument();
  });
  expect(document.querySelector(".company-page-pricing-hero-image")).not.toBeInTheDocument();
});

test("allows admins to delete the hero image and restore the default artwork", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  axios.get.mockResolvedValue({ data: { aboutHero: HERO_URL } });
  axios.delete.mockResolvedValue({ data: {} });
  jest.spyOn(window, "confirm").mockReturnValue(true);

  render(<CompanyPage slug="about" />);
  await screen.findByRole("img", { name: "About page hero" });
  const deleteButton = screen.getByRole("button", { name: "Delete uploaded image" });
  expect(deleteButton).toBeEnabled();
  fireEvent.click(deleteButton);

  await waitFor(() => {
    expect(axios.delete).toHaveBeenCalledWith(
      expect.stringContaining("/admin/branding/company-page-hero/about"),
      expect.objectContaining({
        headers: { Authorization: "Bearer admin-session-token" },
        withCredentials: true
      })
    );
    expect(screen.queryByRole("img", { name: "About page hero" })).not.toBeInTheDocument();
  });
  expect(document.querySelector(".company-page-about-art")).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem("company-page-content")).about.heroImage).toBeNull();
});
