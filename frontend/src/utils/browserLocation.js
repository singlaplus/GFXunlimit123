export const requestBrowserLocation = ({
  enableHighAccuracy = true,
  timeout = 10000,
  maximumAge = 0,
} = {}) => {
  if (!navigator.geolocation) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
        (error) => {
          console.info("Browser location was not shared:", error.message || error);
          resolve(null);
        },
        { enableHighAccuracy, timeout, maximumAge }
      );
    } catch (error) {
      console.info("Browser location could not be requested:", error.message || error);
      resolve(null);
    }
  });
};

export const getDownloadLocationHeaders = async () => {
  const location = await requestBrowserLocation({
    enableHighAccuracy: false,
    timeout: 5000,
    maximumAge: 30000,
  });
  if (!location) return {};

  return {
    "X-Browser-Latitude": String(location.latitude),
    "X-Browser-Longitude": String(location.longitude),
  };
};
