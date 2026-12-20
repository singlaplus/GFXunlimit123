import { getDownloadLocationHeaders } from "./browserLocation";

describe("getDownloadLocationHeaders", () => {
  const geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, "geolocation");

  afterEach(() => {
    if (geolocationDescriptor) {
      Object.defineProperty(navigator, "geolocation", geolocationDescriptor);
    } else {
      delete navigator.geolocation;
    }
    jest.restoreAllMocks();
  });

  it("returns browser coordinates as request headers when location is shared", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (onSuccess) => onSuccess({
          coords: { latitude: 30.3398, longitude: 76.3869, accuracy: 100 },
        }),
      },
    });

    await expect(getDownloadLocationHeaders()).resolves.toEqual({
      "X-Browser-Latitude": "30.3398",
      "X-Browser-Longitude": "76.3869",
    });
  });

  it("falls back to an empty header set when browser location is unavailable", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (_onSuccess, onError) => onError({ message: "Permission denied" }),
      },
    });
    jest.spyOn(console, "info").mockImplementation(() => {});

    await expect(getDownloadLocationHeaders()).resolves.toEqual({});
  });
});
