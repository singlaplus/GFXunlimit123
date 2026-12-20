import { useEffect, useRef, useState } from "react";
import "./MarketplaceContainer.css";
import {
  useStartupReadiness,
  useUpcomingAssetStatus,
} from "../startup/StartupReadinessProvider";

const TEXT_ANIMATION_INDICES = [0, 2, 3, 4, 7, 10, 13, 15, 16, 18, 20, 21, 23, 24, 25, 26, 28];

function getIndiaDate(date) {
  return new Date(date.getTime() + 330 * 60000);
}

function getTextAnimationPeriod(date) {
  const indiaDate = getIndiaDate(date);
  const hour = indiaDate.getUTCHours();
  const periodDate = new Date(Date.UTC(
    indiaDate.getUTCFullYear(),
    indiaDate.getUTCMonth(),
    indiaDate.getUTCDate()
  ));
  const startHour = hour < 3 ? 23 : 3 + Math.floor((hour - 3) / 4) * 4;

  if (hour < 3) periodDate.setUTCDate(periodDate.getUTCDate() - 1);
  return `${periodDate.toISOString().slice(0, 10)}-${startHour}`;
}

function isTypedTextAnimationTime(date) {
  const indiaDate = getIndiaDate(date);
  const minuteOfDay = indiaDate.getUTCHours() * 60 + indiaDate.getUTCMinutes();

  return Array.from({ length: 12 }, (_, index) => 60 + index * 120)
    .some((startMinute) => {
      const elapsedMinutes = (minuteOfDay - startMinute + 1440) % 1440;
      return elapsedMinutes < 15;
    });
}

function pickDifferentTextAnimationIndices(excludedIndices = []) {
  const availableTopIndices = TEXT_ANIMATION_INDICES.filter(
    (index) => !excludedIndices.includes(index)
  );
  const top = availableTopIndices[Math.floor(Math.random() * availableTopIndices.length)];
  const availableBottomIndices = TEXT_ANIMATION_INDICES.filter(
    (index) => index !== top && index !== excludedIndices[1]
  );

  return {
    top,
    bottom: availableBottomIndices[Math.floor(Math.random() * availableBottomIndices.length)],
  };
}

function pickDifferentRibbonAnimationIndex(excludedIndices) {
  const availableIndices = Array.from({ length: 30 }, (_, index) => index)
    .filter((index) => !excludedIndices.includes(index));
  return availableIndices[Math.floor(Math.random() * availableIndices.length)];
}

function getCountdownRefreshDelay(remainingMs) {
  return remainingMs > 60000
    ? Math.min(15000, remainingMs - 60000)
    : 1000;
}

function UpcomingAssetRibbons({ image }) {
  const { getServerNow } = useStartupReadiness();
  const { statuses, registerAsset } = useUpcomingAssetStatus();
  const assetStatus = statuses[String(image.id)] || null;
  const upcomingStartsAt = assetStatus
    ? assetStatus.upcoming_starts_at
    : image.upcoming_starts_at || image.upcomingStartsAt;
  const upcomingLiveTime = Date.parse(upcomingStartsAt || "");
  const checkedServerTime = Date.parse(assetStatus?.server_now || "");
  const [clock, setClock] = useState(() => (
    typeof getServerNow === "function" ? getServerNow() : null
  ));
  const assetIsUpcoming = assetStatus
    ? Boolean(assetStatus.is_upcoming)
    : Boolean(image.is_upcoming ?? image.isUpcoming);
  const serverConfirmedLive = assetStatus && (
    !assetIsUpcoming ||
    (
      Number.isFinite(checkedServerTime) &&
      Number.isFinite(upcomingLiveTime) &&
      upcomingLiveTime <= checkedServerTime
    )
  );
  const isUpcoming = assetIsUpcoming && !serverConfirmedLive;
  const [textAnimationIndices, setTextAnimationIndices] = useState(
    pickDifferentTextAnimationIndices
  );
  const textAnimationPeriodRef = useRef(
    Number.isFinite(clock) ? getTextAnimationPeriod(new Date(clock)) : null
  );
  const [ribbonAnimationIndices, setRibbonAnimationIndices] = useState(() => {
    const top = Math.floor(Math.random() * 30);
    return {
      top,
      bottom: pickDifferentRibbonAnimationIndex([top]),
    };
  });
  const remainingMs = Number.isFinite(clock) && Number.isFinite(upcomingLiveTime)
    ? upcomingLiveTime - clock
    : 0;
  const checkingAvailability = !Number.isFinite(clock) || remainingMs <= 0;
  const displayRemainingMs = Math.max(1000, remainingMs);
  const countdownRefreshDelay = getCountdownRefreshDelay(remainingMs);

  useEffect(() => {
    if (!isUpcoming || !Number.isFinite(upcomingLiveTime)) return undefined;

    const timer = window.setInterval(() => {
      setRibbonAnimationIndices((previous) => {
        const top = pickDifferentRibbonAnimationIndex([previous.top]);
        const bottom = pickDifferentRibbonAnimationIndex([previous.bottom, top]);
        return { top, bottom };
      });
    }, 3600000);
    return () => window.clearInterval(timer);
  }, [isUpcoming, upcomingLiveTime]);

  useEffect(() => {
    if (!isUpcoming || !image.id || !upcomingStartsAt) return undefined;
    return registerAsset(image.id, upcomingStartsAt);
  }, [image.id, isUpcoming, registerAsset, upcomingStartsAt]);

  useEffect(() => {
    if (!Number.isFinite(checkedServerTime)) return;
    setClock(checkedServerTime);
  }, [checkedServerTime]);

  useEffect(() => {
    if (!isUpcoming || !Number.isFinite(upcomingLiveTime)) return undefined;

    let timer;
    const refreshClock = () => {
      const currentTime = typeof getServerNow === "function" ? getServerNow() : null;
      const nextTime = Number.isFinite(currentTime) ? currentTime : clock;
      if (Number.isFinite(currentTime)) setClock(currentTime);

      timer = window.setTimeout(
        refreshClock,
        Number.isFinite(nextTime)
          ? Math.max(1, getCountdownRefreshDelay(upcomingLiveTime - nextTime))
          : 1000
      );
    };
    timer = window.setTimeout(refreshClock, Math.max(1, countdownRefreshDelay));
    return () => window.clearTimeout(timer);
  }, [checkedServerTime, clock, countdownRefreshDelay, getServerNow, isUpcoming, upcomingLiveTime]);

  useEffect(() => {
    if (!isUpcoming || !Number.isFinite(clock)) return;

    const period = getTextAnimationPeriod(new Date(clock));
    if (period === textAnimationPeriodRef.current) return;

    textAnimationPeriodRef.current = period;
    setTextAnimationIndices((previous) => (
      pickDifferentTextAnimationIndices([previous.top, previous.bottom])
    ));
  }, [isUpcoming, clock]);

  if (!isUpcoming || displayRemainingMs <= 0) return null;

  const remainingDays = Math.floor(displayRemainingMs / 86400000);
  const remainingHours = Math.floor(displayRemainingMs / 3600000);
  const remainingMinutes = Math.floor((displayRemainingMs % 3600000) / 60000);
  const remainingMinutesTotal = displayRemainingMs > 60000
    ? Math.floor(displayRemainingMs / 60000)
    : 0;
  const remainingSeconds = Math.max(1, Math.floor(displayRemainingMs / 1000));
  const countdownText = checkingAvailability
    ? "Checking"
    : remainingDays > 0
      ? `${remainingDays} ${remainingDays === 1 ? "day" : "days"} left`
      : remainingHours > 0
        ? `${remainingHours} ${remainingHours === 1 ? "hour" : "hours"}${remainingMinutes > 0
          ? ` ${remainingMinutes} ${remainingMinutes === 1 ? "minute" : "minutes"}`
          : ""} left`
        : remainingMinutesTotal > 0
          ? `${remainingMinutesTotal} ${remainingMinutesTotal === 1 ? "minute" : "minutes"} left`
          : `${remainingSeconds} ${remainingSeconds === 1 ? "second" : "seconds"} left`;
  const typedAnimationActive = isTypedTextAnimationTime(new Date(clock));
  const topTextAnimation = typedAnimationActive ? 30 : textAnimationIndices.top;
  const bottomTextAnimation = typedAnimationActive ? 30 : textAnimationIndices.bottom;

  return (
    <>
      <div
        className={`explore-upcoming-badge upcoming-animation-${ribbonAnimationIndices.top}`}
        role="status"
        aria-label="Upcoming asset"
      >
        <span className={`upcoming-text-animation-${topTextAnimation}`}>UPCOMING</span>
      </div>
      <div
        className={`explore-upcoming-time upcoming-animation-${ribbonAnimationIndices.bottom}`}
        role="status"
        aria-label={checkingAvailability ? "Checking asset availability" : `${countdownText} remaining`}
      >
        <span className={`upcoming-text-animation-${bottomTextAnimation}`}>{countdownText}</span>
      </div>
    </>
  );
}

export default UpcomingAssetRibbons;
