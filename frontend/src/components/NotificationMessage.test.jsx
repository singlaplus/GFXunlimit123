import React from "react";
import { render, screen } from "@testing-library/react";
import NotificationMessage from "./NotificationMessage";

describe("NotificationMessage", () => {
  it("renders approximate Google Maps URLs as safe links", () => {
    const message = "Failed login. Approximate Google Maps location: https://www.google.com/maps/search/?api=1&query=19.076%2C72.8777";

    render(<p><NotificationMessage message={message} isAdmin /></p>);

    const link = screen.getByRole("link", {
      name: "Open approximate login location in Google Maps",
    });
    expect(link).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=19.076%2C72.8777"
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("Open in Google Maps");
  });

  it("links every map URL, including browser coordinates encoded with a space", () => {
    const message = [
      "IP location (https://www.google.com/maps/search/?api=1&query=30.79873%2C76.91822)",
      "Browser location (https://www.google.com/maps/search/?api=1&query=30.36746793964724%2C%2076.37447749851039)",
    ].join(" | ");

    render(<p><NotificationMessage message={message} isAdmin /></p>);

    const links = screen.getAllByRole("link", {
      name: "Open approximate login location in Google Maps",
    });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=30.79873%2C76.91822"
    );
    expect(links[1]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=30.36746793964724%2C76.37447749851039"
    );
    links.forEach((link) => {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });
  });

  it("formats login security escalation details as a readable attempt list", () => {
    const message = [
      "Login security escalation for cust1: locked_30m.",
      "Failed attempts:",
      "2026-12-06T12:32:15.442Z | IP 2409:40d1:8e:f4e:3931:4e90:cfa0:e83a | IP location Pinjaur, Haryana, India (https://www.google.com/maps/search/?api=1&query=30.79873%2C76.91822) | Browser location 30.36746793964724, 76.37447749851039 (accuracy 35m) (https://www.google.com/maps/search/?api=1&query=30.36746793964724%2C%2076.37447749851039)",
    ].join("\n");

    render(<NotificationMessage message={message} isAdmin />);

    const alert = screen.getByRole("region", { name: "Login security alert for cust1" });
    expect(alert).toHaveTextContent("30-minute lock");
    expect(screen.getByText("IPv6 2409:40d1:8e:f4e:3931:4e90:cfa0:e83a")).toBeInTheDocument();
    expect(alert).toHaveTextContent(/Browser location\s*30\.36746793964724, 76\.37447749851039 \(accuracy 35m\)/);
    expect(alert).not.toHaveTextContent("India (");
    expect(screen.getAllByRole("link", {
      name: "Open approximate login location in Google Maps",
    })).toHaveLength(2);
  });

  it("shows attempt timestamps in Indian 12-hour time and labels IPv4 and IPv6", () => {
    const message = [
      "Login security escalation for cust1: locked_30m.",
      "Failed attempts:",
      "2026-12-06T12:32:15.442Z | IP 2409:40d1:8e:f4e:3931:4e90:cfa0:e83a | IP location Pinjaur, Haryana, India | Browser location Unavailable / not granted",
      "2026-12-06T06:02:15.442Z | IP 192.168.1.25 | IP location Local network | Browser location Unavailable / not granted",
    ].join("\n");

    render(<NotificationMessage message={message} isAdmin />);

    expect(screen.getByText("06-12-2026 06:02:15 PM IST")).toBeInTheDocument();
    expect(screen.getByText("06-12-2026 11:32:15 AM IST")).toBeInTheDocument();
    expect(screen.getByText("IPv6 2409:40d1:8e:f4e:3931:4e90:cfa0:e83a")).toBeInTheDocument();
    expect(screen.getByText("IP4 192.168.1.25")).toBeInTheDocument();
  });

  it("leaves unrelated URLs as plain text", () => {
    render(
      <NotificationMessage message="See https://example.com for details." />
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("See https://example.com for details.")).toBeInTheDocument();
  });

  it("hides legacy failed-login IP and location details from non-admins", () => {
    const message = "Failed login attempt for cust1: invalid password from 203.0.113.8, geo location: Mumbai, India. Approximate Google Maps location: https://www.google.com/maps/search/?api=1&query=19.076%2C72.8777";

    render(<NotificationMessage message={message} />);

    expect(screen.getByText("Login attempt failed.")).toBeInTheDocument();
    expect(screen.queryByText(/cust1|203\.0\.113\.8|Mumbai/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
