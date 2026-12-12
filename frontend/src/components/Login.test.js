import { StrictMode } from "react";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import axios from "axios";
import Login from "./Login";
import LoginModal from "./LoginModal";
import {
  consumeLoginRefreshToast,
  LOGIN_REFRESH_TOAST_STORAGE_KEY,
  LOGIN_SECURITY_RESUME_STORAGE_KEY,
} from "../utils/loginSecurityResume";

jest.mock("axios");

describe("Login", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.REACT_APP_API_BASE_URL;
    sessionStorage.removeItem(LOGIN_SECURITY_RESUME_STORAGE_KEY);
    sessionStorage.removeItem(LOGIN_REFRESH_TOAST_STORAGE_KEY);
    sessionStorage.removeItem("adminLoginEscalatedIdentifier");
    window.alert = jest.fn();
  });

  it("submits the login identifier so users can sign in with either email or username", async () => {
    axios.post.mockResolvedValue({
      data: {
        token: "demo-token",
        username: "admin",
        userId: 1,
        role: "admin"
      }
    });

    render(<Login />);

    fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
      target: { value: "admin" }
    });
    fireEvent.change(screen.getByPlaceholderText(/password/i), {
      target: { value: "secret" }
    });
    fireEvent.click(screen.getByRole("button", { name: /login/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        "http://localhost:5000/login",
        expect.objectContaining({
          identifier: "admin",
          password: "secret"
        })
      );
    });
  });

  it("submits login immediately and saves browser location after it arrives", async () => {
    const geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, "geolocation");
    const browserLocation = { latitude: 37.7749, longitude: -122.4194, accuracy: 18 };
    let resolveLocation;
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: jest.fn((onSuccess) => {
          resolveLocation = onSuccess;
        }),
      },
    });
    axios.post.mockImplementation((url) => {
      if (url.endsWith("/login")) {
        return Promise.resolve({
          data: { token: "demo-token", username: "admin", userId: 1, role: "admin" },
        });
      }
      return Promise.resolve({ data: { success: true } });
    });

    try {
      render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "admin" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

      await waitFor(() => {
        expect(axios.post).toHaveBeenCalledWith(
          "http://localhost:5000/login",
          expect.objectContaining({ identifier: "admin", password: "secret" })
        );
      });
      expect(axios.post.mock.calls[0][1]).not.toHaveProperty("browserLocation");

      act(() => resolveLocation({ coords: browserLocation }));

      await waitFor(() => {
        expect(axios.post).toHaveBeenCalledWith(
          "http://localhost:5000/login/location",
          { browserLocation },
          { headers: { Authorization: "Bearer demo-token" } }
        );
      });
    } finally {
      if (geolocationDescriptor) {
        Object.defineProperty(navigator, "geolocation", geolocationDescriptor);
      } else {
        delete navigator.geolocation;
      }
    }
  });

  it("blocks admin password attempts during the server cooldown but keeps Forgot Password available", async () => {
    axios.post.mockRejectedValue({
      response: {
        status: 429,
        data: {
          code: "ADMIN_LOGIN_COOLDOWN",
          message: "Too many incorrect admin passwords.",
          cooldownUntil: new Date(Date.now() + 60_000).toISOString(),
          challengeId: "admin-delay-1",
          delaySeconds: 60,
        },
      },
    });

    render(<Login />);
    fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
      target: { value: "admin" },
    });
    fireEvent.change(screen.getByPlaceholderText(/password/i), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));

    const cooldownMessage = await screen.findByRole("timer");
    expect(cooldownMessage).toHaveTextContent("Admin login is locked");
    expect(cooldownMessage).toHaveTextContent("Please re-login after");
    expect(cooldownMessage.querySelectorAll("strong")).toHaveLength(1);
    expect(cooldownMessage).not.toHaveTextContent("Forgot Password is still available");
    expect(screen.queryByText(/Try again in/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^login$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /forgot password/i })).toBeInTheDocument();
  });

  it("uses the escalated admin OTP step after the password is accepted", async () => {
    axios.post
      .mockRejectedValueOnce({
        response: {
          status: 429,
          data: {
            code: "ADMIN_LOGIN_COOLDOWN",
            message: "Cooldown complete. Submit Login to continue.",
            cooldownUntil: new Date(Date.now() - 1000).toISOString(),
            challengeId: "admin-delay-1",
            delaySeconds: 0,
          },
        },
      })
      .mockRejectedValueOnce({
        response: {
          status: 401,
          data: {
            code: "ADMIN_LOGIN_ESCALATED",
            message: "Future successful sign-ins require admin email verification.",
          },
        },
      })
      .mockResolvedValueOnce({
        status: 202,
        data: { message: "A security OTP was sent to the configured admin email." },
      })
      .mockResolvedValueOnce({
        status: 200,
        data: { token: "admin-token", username: "admin", userId: 1, role: "admin" },
      });

    render(<Login />);
    fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
      target: { value: "admin" },
    });
    fireEvent.change(screen.getByPlaceholderText(/password/i), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));
    expect(await screen.findByRole("timer")).toHaveTextContent("Cooldown complete");
    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));
    expect(await screen.findByText(/future successful sign-ins require admin email verification/i)).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^login$/i }));
    expect(await screen.findByText("A security OTP was sent to the configured admin email.")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/enter otp/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /verify otp & login/i }));

    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(4));
    expect(axios.post).toHaveBeenNthCalledWith(
      2,
      "http://localhost:5000/login",
      expect.objectContaining({ identifier: "admin", password: "secret", adminChallengeId: "admin-delay-1" })
    );
    expect(axios.post).toHaveBeenNthCalledWith(
      4,
      "http://localhost:5000/login",
      expect.objectContaining({ identifier: "admin", password: "secret", otp: "123456" })
    );
  });

  it("does not block an escalated admin password attempt on browser location", async () => {
    const calls = [];
    const geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, "geolocation");
    const browserLocation = { latitude: 37.7749, longitude: -122.4194, accuracy: 18 };
    const getCurrentPosition = jest.fn((onSuccess) => {
      calls.push("location");
      onSuccess({ coords: browserLocation });
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });
    axios.post
      .mockImplementationOnce(() => {
        calls.push("first attempt");
        return Promise.reject({
          response: {
            status: 401,
            data: {
              code: "ADMIN_LOGIN_ESCALATED",
              message: "Future successful sign-ins require admin email verification.",
            },
          },
        });
      })
      .mockImplementationOnce(() => {
        calls.push("escalated attempt");
        return Promise.reject({
          response: {
            status: 401,
            data: {
              code: "ADMIN_LOGIN_ESCALATED",
              message: "Invalid password. A security alert was sent.",
            },
          },
        });
      });

    try {
      const loginView = render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "admin" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^login$/i }));
      expect(await screen.findByText(/future successful sign-ins require admin email verification/i)).toBeInTheDocument();

      loginView.unmount();
      render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "admin" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^login$/i }));
      await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));

      expect(calls).toEqual(["location", "first attempt", "location", "escalated attempt"]);
      expect(getCurrentPosition).toHaveBeenCalledTimes(2);
      expect(getCurrentPosition).toHaveBeenCalledWith(
        expect.any(Function),
        expect.any(Function),
        expect.objectContaining({ enableHighAccuracy: true, maximumAge: 0 })
      );
      expect(axios.post).toHaveBeenNthCalledWith(
        2,
        "http://localhost:5000/login",
        { identifier: "admin", password: "secret" }
      );
    } finally {
      if (geolocationDescriptor) {
        Object.defineProperty(navigator, "geolocation", geolocationDescriptor);
      } else {
        delete navigator.geolocation;
      }
    }
  });

  it("continues an escalated login attempt when browser location is denied", async () => {
    const geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, "geolocation");
    const getCurrentPosition = jest.fn((_onSuccess, onError) => onError(new Error("Permission denied")));
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });
    axios.post
      .mockRejectedValueOnce({
        response: {
          status: 401,
          data: {
            code: "ADMIN_LOGIN_ESCALATED",
            message: "Future successful sign-ins require admin email verification.",
          },
        },
      })
      .mockRejectedValueOnce({
        response: {
          status: 401,
          data: {
            code: "ADMIN_LOGIN_ESCALATED",
            message: "Invalid password. A security alert was sent.",
          },
        },
      });

    try {
      render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "admin" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^login$/i }));
      expect(await screen.findByText(/future successful sign-ins require admin email verification/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /^login$/i }));
      await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
      expect(axios.post.mock.calls[1][1]).not.toHaveProperty("browserLocation");
    } finally {
      if (geolocationDescriptor) {
        Object.defineProperty(navigator, "geolocation", geolocationDescriptor);
      } else {
        delete navigator.geolocation;
      }
    }
  });

  it("shows the backend recovery message for the shared admin OTP", async () => {
    axios.post.mockResolvedValue({
      data: { message: "The same recovery OTP was sent to your registered email and the configured admin email." },
    });

    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: /forgot password/i }));
    fireEvent.change(screen.getAllByPlaceholderText(/email or username/i)[1], {
      target: { value: "admin" },
    });
    fireEvent.click(screen.getByRole("button", { name: /send recovery otp/i }));

    expect(await screen.findByText(/same recovery otp was sent to your registered email and the configured admin email/i)).toBeInTheDocument();
  });

  it("submits the form when Enter is pressed in the password field", async () => {
    axios.post.mockResolvedValue({
      data: {
        token: "demo-token",
        username: "admin",
        userId: 1,
        role: "admin"
      }
    });

    render(<Login />);

    fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
      target: { value: "admin" }
    });
    fireEvent.change(screen.getByPlaceholderText(/password/i), {
      target: { value: "secret" }
    });
    fireEvent.keyDown(screen.getByPlaceholderText(/password/i), { key: "Enter", code: "Enter" });

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        "http://localhost:5000/login",
        expect.objectContaining({
          identifier: "admin",
          password: "secret"
        })
      );
    });
  });

  it("reloads the whole page after the server rejects an incorrect password", async () => {
    const originalLocation = window.location;
    const reload = jest.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, reload },
    });
    axios.post.mockRejectedValue({
      response: { status: 401, data: "Invalid password" },
    });

    try {
      render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "customer" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "incorrect" },
      });
      fireEvent.click(screen.getByRole("button", { name: /login/i }));

      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(sessionStorage.getItem(LOGIN_REFRESH_TOAST_STORAGE_KEY)).toBe("Invalid password");
      expect(consumeLoginRefreshToast()).toBe("Invalid password");
      expect(consumeLoginRefreshToast()).toBeNull();
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it("reloads after an unknown user and shows a user-not-available toast", async () => {
    const originalLocation = window.location;
    const reload = jest.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, reload },
    });
    axios.post.mockRejectedValue({
      response: { status: 401, data: "Invalid email or username" },
    });

    try {
      render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "unknown-user" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "incorrect" },
      });
      fireEvent.click(screen.getByRole("button", { name: /login/i }));

      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(sessionStorage.getItem(LOGIN_REFRESH_TOAST_STORAGE_KEY)).toBe("User not available");
      expect(consumeLoginRefreshToast()).toBe("User not available");
      expect(consumeLoginRefreshToast()).toBeNull();
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it("retries a location challenge when background location arrives", async () => {
    const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, "geolocation");
    const browserLocation = { latitude: 43.6, longitude: -79.3, accuracy: 18 };
    let resolveLocation;
    axios.post
      .mockRejectedValueOnce({
        response: {
          status: 429,
          data: {
            code: "LOGIN_LOCATION_CHALLENGE",
            message: "Share browser location to continue.",
            challengeId: "challenge-1",
            cooldownUntil: new Date(Date.now() + 60_000).toISOString(),
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          token: "customer-token",
          username: "customer",
          userId: 7,
          role: "customer",
        },
      })
      .mockResolvedValueOnce({
        data: { success: true },
      });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (onSuccess) => {
          resolveLocation = onSuccess;
        },
      },
    });

    try {
      render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "customer" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: /login/i }));

      await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
      expect(axios.post.mock.calls[0][1]).not.toHaveProperty("browserLocation");

      act(() => resolveLocation({ coords: browserLocation }));

      await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(3));
      expect(axios.post).toHaveBeenNthCalledWith(
        2,
        "http://localhost:5000/login",
        expect.objectContaining({
          identifier: "customer",
          password: "secret",
          challengeId: "challenge-1",
          browserLocation,
        })
      );
      expect(axios.post).toHaveBeenNthCalledWith(
        3,
        "http://localhost:5000/login/location",
        { browserLocation },
        { headers: { Authorization: "Bearer customer-token" } }
      );
    } finally {
      sessionStorage.removeItem(LOGIN_SECURITY_RESUME_STORAGE_KEY);
      if (originalGeolocation) {
        Object.defineProperty(navigator, "geolocation", originalGeolocation);
      } else {
        delete navigator.geolocation;
      }
    }
  });

  it("reloads when the one-minute hold finishes and preserves the challenge", async () => {
    const originalLocation = window.location;
    const reload = jest.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, reload },
    });
    axios.post.mockRejectedValue({
      response: {
        status: 429,
        data: {
          code: "LOGIN_LOCATION_CHALLENGE",
          message: "Share browser location to continue.",
          challengeId: "challenge-timer",
          cooldownUntil: new Date(Date.now() + 1000).toISOString(),
        },
      },
    });

    try {
      render(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
        target: { value: "customer" },
      });
      fireEvent.change(screen.getByPlaceholderText(/password/i), {
        target: { value: "secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: /login/i }));

      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1), { timeout: 3000 });
      expect(JSON.parse(sessionStorage.getItem(LOGIN_SECURITY_RESUME_STORAGE_KEY))).toMatchObject({
        identifier: "customer",
        loginSecurity: { challengeId: "challenge-timer" },
        verifiedBrowserLocation: null,
      });
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
      sessionStorage.removeItem(LOGIN_SECURITY_RESUME_STORAGE_KEY);
    }
  });

  it("allows an eligible locked user to send an administrator support message", async () => {
    axios.post
      .mockRejectedValueOnce({
        response: {
          status: 423,
          data: {
            code: "LOGIN_TEMPORARILY_BLOCKED",
            stage: "locked_7d",
            lockUntil: new Date(Date.now() + 6 * 86400_000).toISOString(),
            message: "Login is locked.",
            supportToken: "restricted-support-token",
            account: { maskedUsername: "c*s*1", maskedEmail: "c***1@example.com" },
            support: { available: true, sent: 0, nextAllowedAt: new Date(Date.now() - 1000).toISOString() },
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          supportToken: "restricted-support-token",
          support: { available: true, sent: 0, nextAllowedAt: new Date(Date.now() - 1000).toISOString() },
          account: { maskedUsername: "c*s*1", maskedEmail: "c***1@example.com" },
        },
      })
      .mockResolvedValueOnce({
        status: 201,
        data: {
          sent: true,
          support: { available: false, sent: 1, nextAllowedAt: new Date(Date.now() + 72 * 3600_000).toISOString() },
        },
      });

    render(<Login />);
    fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
      target: { value: "customer" },
    });
    fireEvent.change(screen.getByPlaceholderText(/password/i), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: /login/i }));

    expect(await screen.findByRole("heading", { name: "Message to our support team" })).toBeInTheDocument();
    expect(screen.getByText("c*s*1")).toBeInTheDocument();
    expect(screen.getByText("c***1@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Message to our support team" }));
    await waitFor(() => {
      expect(axios.post).toHaveBeenLastCalledWith(
        "http://localhost:5000/login/security-support/access",
        { identifier: "customer" }
      );
    });
    fireEvent.change(screen.getByLabelText("Communication email (optional)"), {
      target: { value: "reply@example.org" },
    });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Please review my account." },
    });
    expect(screen.getByLabelText("Message")).toHaveAttribute("maxLength", "1000");
    fireEvent.click(screen.getByRole("button", { name: "Submit message" }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenLastCalledWith(
        "http://localhost:5000/login/security-message",
        {
          supportToken: "restricted-support-token",
          message: "Please review my account.",
          replyEmail: "reply@example.org",
        }
      );
    });
    expect(await screen.findByText("Your message was sent to the administrator.")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("Next message available in:");
  });

  it("uses a horizontal two-column modal for locked accounts with support access", async () => {
    axios.post
      .mockRejectedValueOnce({
        response: {
          status: 423,
          data: {
            code: "LOGIN_TEMPORARILY_BLOCKED",
            stage: "locked_7d",
            lockUntil: new Date(Date.now() + 6 * 86400_000).toISOString(),
            message: "Login is locked.",
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          supportToken: "support-token",
          support: { available: true, sent: 0, nextAllowedAt: null },
          account: { maskedUsername: "c*s*1", maskedEmail: "c***1@example.com" },
        },
      });

    render(<LoginModal show onClose={jest.fn()} />);
    fireEvent.change(screen.getByPlaceholderText(/email or username/i), {
      target: { value: "customer" },
    });
    fireEvent.change(screen.getByPlaceholderText(/password/i), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByRole("heading", { name: "Message to our support team" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Login" })).toHaveStyle({ width: "min(900px, calc(100vw - 32px))" });
    expect(screen.getByRole("dialog", { name: "Login" }).querySelector(".login-form-shell")).toHaveClass("is-horizontal");

    fireEvent.click(screen.getByRole("button", { name: "Message to our support team" }));

    expect(await screen.findByText("c*s*1")).toBeInTheDocument();
    expect(screen.getByText("c***1@example.com")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/password/i)).not.toBeVisible();
    expect(axios.post).toHaveBeenLastCalledWith(
      "http://localhost:5000/login/security-support/access",
      { identifier: "customer" }
    );
  });
});
