import React from "react";
import { render, screen } from "@testing-library/react";
import NotificationsPanel from "./NotificationsPanel";

it("renders failed-login map locations as Google Maps links", () => {
  render(
    <NotificationsPanel
      showNotifications
      notifications={[{
        id: 12,
        message: "Failed login attempt. Approximate Google Maps location: https://www.google.com/maps/search/?api=1&query=19.076%2C72.8777",
      }]}
      clearAllNotifications={() => {}}
      darkMode={false}
      userRole="admin"
    />
  );

  expect(screen.getByRole("link", {
    name: "Open approximate login location in Google Maps",
  })).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=19.076%2C72.8777"
  );
});
