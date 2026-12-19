import React from "react";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import { InactivitySessionProvider, useInactivitySession } from "./InactivitySessionContext";
import {
  INACTIVITY_STORAGE_KEY,
  INACTIVITY_TIMEOUT_MS,
} from "../utils/inactivitySession";

jest.mock("axios", () => ({
  __esModule: true,
  default: {
    post: jest.fn(() => Promise.resolve({ data: {} })),
  },
}));

jest.mock("react-router-dom", () => {
  const RouterReact = require("react");
  return {
    MemoryRouter: ({ children }) => <RouterReact.Fragment>{children}</RouterReact.Fragment>,
    useLocation: () => ({ pathname: "/", search: "" }),
    useNavigate: () => jest.fn(),
  };
});

function SessionTimerState() {
  const { remainingMs } = useInactivitySession();
  return <output data-testid="remaining-time">{remainingMs}</output>;
}

function renderSession() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <InactivitySessionProvider>
        <SessionTimerState />
      </InactivitySessionProvider>
    </MemoryRouter>
  );
}

describe("InactivitySessionProvider", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(1_700_000_000_000));
    localStorage.clear();
    localStorage.setItem("token", "test-token");
    axios.post.mockClear();
    axios.post.mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("preserves the saved countdown across reload and visibility changes", () => {
    const lastActivityAt = Date.now() - 2 * 60 * 1000;
    localStorage.setItem(INACTIVITY_STORAGE_KEY, String(lastActivityAt));

    const firstRender = renderSession();
    expect(screen.getByTestId("remaining-time").textContent).toBe(String(INACTIVITY_TIMEOUT_MS - 2 * 60 * 1000));
    firstRender.unmount();

    renderSession();
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });

    expect(localStorage.getItem(INACTIVITY_STORAGE_KEY)).toBe(String(lastActivityAt));
    expect(screen.getByTestId("remaining-time").textContent).toBe(String(INACTIVITY_TIMEOUT_MS - 2 * 60 * 1000));
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("does not treat programmatic scrolling as activity but tracks user wheel input", () => {
    const lastActivityAt = Date.now() - 2 * 60 * 1000;
    localStorage.setItem(INACTIVITY_STORAGE_KEY, String(lastActivityAt));
    renderSession();

    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });

    expect(localStorage.getItem(INACTIVITY_STORAGE_KEY)).toBe(String(lastActivityAt));
    expect(axios.post).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event("wheel"));
    });

    expect(localStorage.getItem(INACTIVITY_STORAGE_KEY)).toBe(String(Date.now()));
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining("/session/activity"),
      {},
      expect.objectContaining({ withCredentials: true })
    );
  });

  it("expires the session when a browser is reopened after the saved timeout", async () => {
    const lastActivityAt = Date.now() - 2 * 60 * 1000;
    localStorage.setItem(INACTIVITY_STORAGE_KEY, String(lastActivityAt));
    const firstRender = renderSession();
    firstRender.unmount();

    jest.setSystemTime(new Date(lastActivityAt + INACTIVITY_TIMEOUT_MS + 30 * 60 * 1000));
    await act(async () => {
      renderSession();
      await Promise.resolve();
    });

    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining("/logout"),
      {},
      expect.objectContaining({ withCredentials: true })
    );
    expect(localStorage.getItem("token")).toBeNull();
  });
});
