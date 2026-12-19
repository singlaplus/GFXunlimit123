import { getBrowserUploadLocation } from "./uploadLocation";

describe("getBrowserUploadLocation", () => {
  const originalGeolocation = navigator.geolocation;

  afterEach(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: originalGeolocation
    });
  });

  it("returns validated browser coordinates for upload metadata", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: jest.fn((onSuccess) => onSuccess({
          coords: { latitude: 12.5, longitude: 77.25 }
        }))
      }
    });

    await expect(getBrowserUploadLocation()).resolves.toEqual({
      uploadLatitude: "12.5",
      uploadLongitude: "77.25"
    });
  });

  it("returns no browser coordinates when location access is unavailable", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: jest.fn((_onSuccess, onError) => onError(new Error("Permission denied")))
      }
    });

    await expect(getBrowserUploadLocation()).resolves.toBeNull();
  });
});
